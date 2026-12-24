import React from 'react';
import {onlineManager, QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, renderHook, waitFor} from '@testing-library/react';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {PhotoSearch, TimelineAsset} from '../domain/types';
import {useSearch, withoutGone} from './useSearch';

const PLACE: PhotoSearch = {city: 'Lisbon'};
const photo = (id: string): TimelineAsset => ({id, type: 'IMAGE', ratio: 1, localDateTime: '2026-07-14T10:00:00.000Z', durationSeconds: null});

function lookFor(search: jest.Mock) {
	const repository = {search} as unknown as PhotoRepository;
	const queryClient = new QueryClient();
	const wrapper = ({children}: {children: React.ReactNode}) => (
		<QueryClientProvider client={queryClient}>
			<RepositoryProvider repository={repository}>{children}</RepositoryProvider>
		</QueryClientProvider>
	);
	const open = () => renderHook(() => useSearch(PLACE), {wrapper});
	return {...open(), reopen: open};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
	act(() => onlineManager.setOnline(true));
	jest.useRealTimers();
});

test('offline, a search ends in an error instead of waiting as an empty list, and runs again once back online', async () => {
	onlineManager.setOnline(false);
	const search = jest.fn().mockRejectedValue(new APIError('Network error'));
	const {result} = lookFor(search);
	expect(result.current.isLoading).toBe(true);

	await act(() => jest.advanceTimersByTimeAsync(5000));
	expect(result.current).toMatchObject({isLoading: false, groups: []});
	expect(result.current.error).toBeInstanceOf(APIError);
	expect(search).toHaveBeenCalledTimes(3);

	// Nothing is asked for while the network stays down.
	await act(() => jest.advanceTimersByTimeAsync(10 * 60 * 1000));
	expect(search).toHaveBeenCalledTimes(3);

	search.mockResolvedValue({assets: [photo('a')], hasMore: false});
	act(() => onlineManager.setOnline(true));
	await waitFor(() => expect(result.current.groups).toHaveLength(1));
});

test('a failed search can be asked for again', async () => {
	const search = jest.fn().mockRejectedValueOnce(new APIError('Unauthorized', 401)).mockResolvedValue({assets: [], hasMore: false});
	const {result} = lookFor(search);
	await waitFor(() => expect(result.current.error).toBeTruthy());
	act(() => void result.current.refetch());
	await waitFor(() => expect(result.current).toMatchObject({error: null, isLoading: false}));
	expect(search).toHaveBeenCalledTimes(2);
});

test('the reading stops when the page is closed, and starts again with the next one: it would tell what the server said before', async () => {
	const signals: AbortSignal[] = [];
	const search = jest.fn((_: PhotoSearch, signal: AbortSignal) => {
		signals.push(signal);
		return new Promise((resolve) => setTimeout(() => resolve({assets: [photo(`${signals.length}`)], hasMore: false}), 1000));
	});
	const {unmount, reopen} = lookFor(search);
	unmount();
	expect(signals[0]!.aborted).toBe(true);

	const {result} = reopen();
	await act(() => jest.advanceTimersByTimeAsync(1500));
	expect(search).toHaveBeenCalledTimes(2);
	expect(result.current.groups).toHaveLength(1);
});

test('withoutGone: what is left keeps its order, whatever that of the server has become', () => {
	const known = {assets: ['a', 'b', 'c'].map(photo), hasMore: true};
	const found = (...ids: string[]) => ({assets: ids.map(photo), hasMore: false});
	expect(withoutGone(known, found('c', 'new', 'a'))).toEqual({assets: [photo('a'), photo('c')], hasMore: true});
	// Nothing to lay out again.
	expect(withoutGone(known, found('c', 'b', 'a', 'new'))).toBe(known);
});

test('withoutGone: new photos push the last ones out of an answer cut short, which does not make them gone', () => {
	const known = {assets: ['a', 'b', 'c', 'd'].map(photo), hasMore: true};
	const found = (...ids: string[]) => ({assets: ids.map(photo), hasMore: true});
	expect(withoutGone(known, found('new', 'newer', 'a', 'b'))).toBe(known);
	expect(withoutGone(known, found('new', 'a', 'c'))).toEqual({assets: [photo('a'), photo('c'), photo('d')], hasMore: true});
	expect(withoutGone(known, found('1', '2', '3', '4'))).toBe(known);
});
