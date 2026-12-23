import React from 'react';
import {onlineManager, QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, renderHook, waitFor} from '@testing-library/react';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {TimelineAsset, TimelineScope} from '../domain/types';
import {useTimeline} from './useTimeline';

const asset = (id: string, localDateTime: string): TimelineAsset => ({id, type: 'IMAGE', ratio: 1, localDateTime, durationSeconds: null});

function makeRepository(overrides: Partial<PhotoRepository> = {}): PhotoRepository {
	return {
		getBuckets: jest.fn().mockResolvedValue([
			{timeBucket: '2026-07-01', count: 2},
			{timeBucket: '2026-06-01', count: 1},
		]),
		getBucketAssets: jest.fn().mockImplementation((timeBucket: string) =>
			Promise.resolve([asset(`${timeBucket}-1`, `${timeBucket.slice(0, 8)}14T10:00:00.000Z`)])
		),
		...overrides,
	} as unknown as PhotoRepository;
}

let queryClient: QueryClient;
function wrapperFor(repository: PhotoRepository) {
	queryClient = new QueryClient({defaultOptions: {queries: {retry: false}}});
	const Wrapper = ({children}: {children: React.ReactNode}) => (
		<QueryClientProvider client={queryClient}>
			<RepositoryProvider repository={repository}>{children}</RepositoryProvider>
		</QueryClientProvider>
	);
	return Wrapper;
}

describe('useTimeline', () => {
	test('loads the bucket index, then months on demand, grouped by day', async () => {
		const repository = makeRepository();
		const {result} = renderHook(() => useTimeline(), {wrapper: wrapperFor(repository)});

		await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));
		expect(result.current.loadedMonths.size).toBe(0);

		act(() => result.current.requestMonths(['2026-07-01']));
		await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));

		expect(repository.getBucketAssets).toHaveBeenCalledTimes(1);
		expect(result.current.loadedMonths.get('2026-07-01')?.[0]?.timeBucket).toBe('2026-07-14');
	});

	test('never refetches a loaded or in-flight month', async () => {
		const repository = makeRepository();
		const {result} = renderHook(() => useTimeline(), {wrapper: wrapperFor(repository)});
		await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));

		act(() => {
			result.current.requestMonths(['2026-07-01']);
			result.current.requestMonths(['2026-07-01']);
		});
		await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));
		act(() => result.current.requestMonths(['2026-07-01']));

		expect(repository.getBucketAssets).toHaveBeenCalledTimes(1);
	});

	test('marks failed months, skips them on passive requests, retries on retryFailed', async () => {
		// 401 so the shared retry config fails immediately instead of retrying twice
		const getBucketAssets = jest
			.fn()
			.mockRejectedValueOnce(new APIError('Unauthorized', 401))
			.mockResolvedValue([asset('ok', '2026-07-14T10:00:00.000Z')]);
		const repository = makeRepository({getBucketAssets});
		const {result} = renderHook(() => useTimeline(), {wrapper: wrapperFor(repository)});
		await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));

		act(() => result.current.requestMonths(['2026-07-01']));
		await waitFor(() => expect(result.current.failedMonths.has('2026-07-01')).toBe(true));

		act(() => result.current.requestMonths(['2026-07-01']));
		expect(getBucketAssets).toHaveBeenCalledTimes(1);

		act(() => result.current.requestMonths(['2026-07-01'], {retryFailed: true}));
		await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));
		expect(result.current.failedMonths.size).toBe(0);
	});

	test('months asked for offline fail like the others, and are free to load again once back online', async () => {
		const getBucketAssets = jest.fn().mockRejectedValueOnce(new APIError('Unauthorized', 401)).mockResolvedValue([]);
		const repository = makeRepository({getBucketAssets});
		const {result} = renderHook(() => useTimeline(), {wrapper: wrapperFor(repository)});
		await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));

		act(() => onlineManager.setOnline(false));
		act(() => result.current.requestMonths(['2026-07-01']));
		await waitFor(() => expect(result.current.failedMonths.has('2026-07-01')).toBe(true));

		act(() => onlineManager.setOnline(true));
		expect(result.current.failedMonths.size).toBe(0);
		await waitFor(() => expect(queryClient.isFetching()).toBe(0));
		act(() => result.current.requestMonths(['2026-07-01']));
		await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));
	});

	test('scopes buckets and months per album/person, never leaking one scope into another', async () => {
		const repository = makeRepository();
		const {result, rerender} = renderHook(({personId}) => useTimeline({kind: 'person', personId}), {
			wrapper: wrapperFor(repository),
			initialProps: {personId: 'p1'},
		});
		await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));
		expect(repository.getBuckets).toHaveBeenCalledWith({kind: 'person', personId: 'p1'});

		act(() => result.current.requestMonths(['2026-07-01']));
		await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));
		expect(repository.getBucketAssets).toHaveBeenCalledWith('2026-07-01', {kind: 'person', personId: 'p1'}, expect.anything());

		rerender({personId: 'p2'});
		expect(result.current.loadedMonths.size).toBe(0);
		await waitFor(() => expect(repository.getBuckets).toHaveBeenCalledWith({kind: 'person', personId: 'p2'}));
	});

	test('caches each scope apart: the library, an album in either order, a person', async () => {
		const repository = makeRepository();
		const wrapper = wrapperFor(repository);
		const scopes: TimelineScope[] = [
			{kind: 'main'},
			{kind: 'album', albumId: 'same-id', order: 'asc', isShared: false},
			{kind: 'album', albumId: 'same-id', order: 'desc', isShared: false},
			{kind: 'album', albumId: 'other-id', order: 'desc', isShared: false},
			{kind: 'person', personId: 'same-id'},
			{kind: 'person', personId: 'other-id'},
		];
		for (const scope of [...scopes, ...scopes]) {
			const {result, unmount} = renderHook(() => useTimeline(scope), {wrapper});
			await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));
			act(() => result.current.requestMonths(['2026-07-01']));
			await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));
			await waitFor(() => expect(queryClient.isFetching()).toBe(0));
			unmount();
		}
		// The second round only asks whether anything has changed: the months come from the cache.
		expect((repository.getBuckets as jest.Mock).mock.calls).toEqual([...scopes, ...scopes].map((scope) => [scope]));
		expect((repository.getBucketAssets as jest.Mock).mock.calls.map(([, scope]) => scope)).toEqual(scopes);
	});

	test('orders the days like the album, latest first everywhere else', async () => {
		const getBucketAssets = jest.fn().mockResolvedValue([asset('a', '2026-07-14T10:00:00.000Z'), asset('b', '2026-07-20T10:00:00.000Z')]);
		const wrapper = wrapperFor(makeRepository({getBucketAssets}));
		const daysOf = async (scope: TimelineScope) => {
			const {result} = renderHook(() => useTimeline(scope), {wrapper});
			await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));
			act(() => result.current.requestMonths(['2026-07-01']));
			await waitFor(() => expect(result.current.loadedMonths.has('2026-07-01')).toBe(true));
			return result.current.loadedMonths.get('2026-07-01')!.map((day) => day.timeBucket);
		};
		expect(await daysOf({kind: 'album', albumId: 'al1', order: 'asc', isShared: false})).toEqual(['2026-07-14', '2026-07-20']);
		const others: TimelineScope[] = [{kind: 'main'}, {kind: 'album', albumId: 'al1', order: 'desc', isShared: false}, {kind: 'person', personId: 'p1'}];
		for (const scope of others) expect(await daysOf(scope)).toEqual(['2026-07-20', '2026-07-14']);
	});

	test('sees that an album is now shared, which changes its slideshow, without loading it again', async () => {
		const repository = makeRepository();
		const {result, rerender} = renderHook(({isShared}) => useTimeline({kind: 'album', albumId: 'al1', order: 'desc', isShared}), {wrapper: wrapperFor(repository), initialProps: {isShared: false}});
		await waitFor(() => expect(result.current.allBuckets).toHaveLength(2));
		act(() => result.current.requestMonths(['2026-07-01']));
		await waitFor(() => expect(result.current.loadedMonths.size).toBe(1));
		rerender({isShared: true});
		expect(result.current.timeline.scope).toEqual({kind: 'album', albumId: 'al1', order: 'desc', isShared: true});
		expect(result.current.loadedMonths.size).toBe(1);
		expect(repository.getBucketAssets).toHaveBeenCalledTimes(1);
	});

	test('stays idle until a scope is known', () => {
		const repository = makeRepository();
		const {result} = renderHook(() => useTimeline(null), {wrapper: wrapperFor(repository)});
		act(() => result.current.requestMonths(['2026-07-01']));
		expect(repository.getBuckets).not.toHaveBeenCalled();
		expect(repository.getBucketAssets).not.toHaveBeenCalled();
	});
});

describe('useTimeline, when the library changes', () => {
	const JULY = '2026-07-01';
	const JUNE = '2026-06-01';
	const MAY = '2026-05-01';
	const photosOf = (timeBucket: string, count: number) => Array.from({length: count}, (_, i) => asset(`${timeBucket}#${i}`, `${timeBucket.slice(0, 8)}${28 - i}T10:00:00.000Z`));

	/** `counts`: the photos of each month, on the server. */
	const open = async (counts: Record<string, number>, months = Object.keys(counts)) => {
		const answers: Record<string, Promise<void>> = {};
		const getBuckets = jest.fn(async () => Object.entries(counts).map(([timeBucket, count]) => ({timeBucket, count})));
		const getBucketAssets = jest.fn(async (timeBucket: string) => {
			const photos = photosOf(timeBucket, counts[timeBucket] ?? 0);
			await answers[timeBucket];
			return photos;
		});
		const {result} = renderHook(() => useTimeline(), {wrapper: wrapperFor(makeRepository({getBuckets, getBucketAssets}))});
		await waitFor(() => expect(result.current.allBuckets).toHaveLength(Object.keys(counts).length));
		act(() => result.current.requestMonths(months));
		await waitFor(() => expect(result.current.loadedMonths.size).toBe(months.length));
		getBucketAssets.mockClear();
		return {
			result,
			getBucketAssets,
			/** The answer to a month waits for the function returned. */
			delay: (timeBucket: string) => {
				let arrive = () => {};
				answers[timeBucket] = new Promise((resolve) => { arrive = resolve; });
				return arrive;
			},
			check: async () => {
				const sent = getBuckets.mock.calls.length;
				act(() => window.dispatchEvent(new Event('visibilitychange')));
				await waitFor(() => expect(getBuckets.mock.calls.length).toBeGreaterThan(sent));
				await waitFor(() => expect(queryClient.isFetching({queryKey: ['timeline']})).toBe(0));
			},
		};
	};

	test('reads again the months on screen, lets go of the others whose count has changed, and keeps the rest as they were', async () => {
		const counts = {[JULY]: 3, [JUNE]: 3, [MAY]: 3};
		const {result, getBucketAssets, check} = await open(counts);
		act(() => result.current.timeline.setMonthsOnScreen([JUNE]));
		const before = result.current.loadedMonths;
		Object.assign(counts, {[JULY]: 4, [JUNE]: 4});
		await check();
		expect(getBucketAssets.mock.calls.map(([timeBucket]) => timeBucket)).toEqual([JUNE]);
		expect(Array.from(result.current.loadedMonths.keys())).toEqual([JUNE, MAY]);
		expect(result.current.loadedMonths.get(MAY)).toBe(before.get(MAY));
		expect(result.current.allBuckets.map(({count}) => count)).toEqual([4, 4, 3]);
		// Only the new day is new.
		const days = result.current.loadedMonths.get(JUNE)!;
		expect(days).toHaveLength(4);
		before.get(JUNE)!.forEach((day, i) => expect(days[i]).toBe(day));
	});

	test('nothing has changed: the timeline is the same object', async () => {
		const {result, check} = await open({[JULY]: 3, [JUNE]: 3});
		act(() => result.current.timeline.setMonthsOnScreen([JULY, JUNE]));
		const before = result.current.timeline;
		await check();
		expect(result.current.timeline).toBe(before);
	});

	test('a month that fails leaves everything as it was, the index too, until it can all be shown', async () => {
		const counts: Record<string, number> = {[JULY]: 3, [JUNE]: 3};
		const {result, getBucketAssets, check} = await open(counts);
		act(() => result.current.timeline.setMonthsOnScreen([JULY]));
		const before = result.current.timeline;
		counts[JULY] = 4;
		getBucketAssets.mockRejectedValueOnce(new APIError('Unauthorized', 401));
		await check();
		expect(result.current.timeline).toBe(before);
		expect(result.current.isError).toBe(false);
		await check();
		expect(result.current.loadedMonths.get(JULY)).toHaveLength(4);
	});

	test('at the start, a new month comes in with its photos', async () => {
		const counts: Record<string, number> = {[JULY]: 3, [JUNE]: 3};
		const {result, check} = await open(counts);
		act(() => result.current.timeline.setMonthsOnScreen([JULY]));
		const seen: string[] = [];
		const august = {'2026-08-01': 2, ...counts};
		Object.keys(counts).forEach((month) => delete counts[month]);
		Object.assign(counts, august);
		await check();
		seen.push(...result.current.allBuckets.map(({timeBucket}) => timeBucket));
		expect(seen).toEqual(['2026-08-01', JULY, JUNE]);
		expect(result.current.loadedMonths.has('2026-08-01')).toBe(true);
	});

	test('a month that loads during a check stays, and one read before it changed is read again at the next', async () => {
		const counts = {[JULY]: 3, [JUNE]: 3, [MAY]: 3};
		const {result, delay, check} = await open(counts, [JULY]);
		act(() => result.current.timeline.setMonthsOnScreen([JULY]));
		const arrive = [delay(JUNE), delay(MAY)];
		act(() => result.current.requestMonths([JUNE, MAY]));
		counts[MAY] = 5;
		await check();
		await act(async () => arrive.forEach((answer) => answer()));
		await waitFor(() => expect(result.current.loadedMonths.size).toBe(3));
		expect(result.current.loadedMonths.get(MAY)).toHaveLength(3);
		await check();
		expect(Array.from(result.current.loadedMonths.keys())).toEqual([JULY, JUNE]);
		act(() => result.current.requestMonths([MAY]));
		await waitFor(() => expect(result.current.loadedMonths.get(MAY)).toHaveLength(5));
	});

	test('a slideshow reads the months on the page from it, and the others only once between two checks', async () => {
		const {result, getBucketAssets, check} = await open({[JULY]: 3, [JUNE]: 3}, [JULY]);
		const {fetchMonth} = result.current.timeline;
		expect(await fetchMonth(JULY)).toBe(result.current.loadedMonths.get(JULY));
		await fetchMonth(JUNE);
		await fetchMonth(JUNE);
		expect(getBucketAssets).toHaveBeenCalledTimes(1);
		await check();
		await fetchMonth(JUNE);
		expect(getBucketAssets).toHaveBeenCalledTimes(2);
	});
});
