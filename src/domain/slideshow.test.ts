import {createSlideshowPlaylist, SlideshowPlaylist} from './slideshow';
import type {PhotoRepository} from './PhotoRepository';
import type {TimelineAsset, TimelineScope} from './types';

const image = (id: string, localDateTime = '2026-07-14T10:00:00.000Z'): TimelineAsset => ({id, type: 'IMAGE', ratio: 1, localDateTime, durationSeconds: null});
const video = (id: string): TimelineAsset => ({...image(id), type: 'VIDEO', durationSeconds: 3});

const repository = {searchRandomImages: jest.fn()} as unknown as PhotoRepository;

async function drain(playlist: SlideshowPlaylist, count: number): Promise<(string | undefined)[]> {
	const ids = [];
	for (let i = 0; i < count; i++) ids.push((await playlist.next())?.id);
	return ids;
}

async function waitForCall(mock: jest.Mock): Promise<void> {
	while (!mock.mock.calls.length) await Promise.resolve();
}

describe('SlideshowPlaylist', () => {
	test('skips videos, then walks back and forth through its history', async () => {
		const playlist = new SlideshowPlaylist(jest.fn().mockResolvedValueOnce([image('a'), video('v'), image('b')]).mockResolvedValue(null));
		expect(await drain(playlist, 2)).toEqual(['a', 'b']);
		expect(playlist.previous()?.id).toBe('a');
		expect(playlist.previous()).toBeNull();
		expect((await playlist.next())?.id).toBe('b');
		expect(await playlist.next()).toBeNull();
	});

	test('peek resolves the upcoming asset once without advancing', async () => {
		const pull = jest.fn().mockResolvedValue([image('a'), image('b')]);
		const playlist = new SlideshowPlaylist(pull);
		const [first, second] = await Promise.all([playlist.peek(), playlist.peek()]);
		expect(first?.id).toBe('a');
		expect(second?.id).toBe('a');
		expect(playlist.current()).toBeNull();
		expect((await playlist.next())?.id).toBe('a');
		expect(pull).toHaveBeenCalledTimes(1);
	});
});

describe('createSlideshowPlaylist', () => {
	test('in-memory list: starts on the viewed photo, continues after it, then loops', async () => {
		const assets = [image('a'), image('b'), image('c')];
		const playlist = createSlideshowPlaylist({order: 'sequential', start: assets[1]!, repository, assets});
		expect(await drain(playlist, 5)).toEqual(['b', 'c', 'a', 'b', 'c']);
	});

	test('in-memory list without images ends immediately', async () => {
		const playlist = createSlideshowPlaylist({order: 'shuffle', start: null, repository, assets: [video('v')]});
		expect(await playlist.next()).toBeNull();
	});

	test('timeline: walks months from the start photo and wraps around', async () => {
		const months: Record<string, TimelineAsset[]> = {
			'2026-07-01': [image('j1', '2026-07-20T10:00:00.000Z'), image('j2', '2026-07-02T10:00:00.000Z')],
			'2026-06-01': [video('clip')],
			'2026-05-01': [image('m1', '2026-05-03T10:00:00.000Z')],
		};
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: months[timeBucket]!, count: 1}]));
		const allBuckets = Object.keys(months).map((timeBucket) => ({timeBucket, count: 1}));
		const playlist = createSlideshowPlaylist({
			order: 'sequential',
			start: months['2026-07-01']![0]!,
			repository,
			timeline: {scope: {}, allBuckets, fetchMonth},
			assets: [],
		});
		expect(await drain(playlist, 4)).toEqual(['j1', 'j2', 'm1', 'j1']);
	});

	test('timeline of videos only ends after one full lap', async () => {
		const fetchMonth = jest.fn(() => Promise.resolve([{timeBucket: '2026-07-01', assets: [video('v')], count: 1}]));
		const playlist = createSlideshowPlaylist({
			order: 'sequential',
			start: null,
			repository,
			timeline: {scope: {}, allBuckets: [{timeBucket: '2026-07-01', count: 1}], fetchMonth},
			assets: [],
		});
		expect(await playlist.next()).toBeNull();
	});

	test('timeline shuffle draws random images from the server within the scope', async () => {
		const searchRandomImages = jest.fn().mockResolvedValueOnce([image('r1'), image('r2')]).mockResolvedValue([]);
		const playlist = createSlideshowPlaylist({
			order: 'shuffle',
			start: image('viewed'),
			repository: {searchRandomImages} as unknown as PhotoRepository,
			timeline: {scope: {albumId: 'al1'}, allBuckets: [], fetchMonth: jest.fn()},
			assets: [],
		});
		expect(await drain(playlist, 4)).toEqual(['viewed', 'r1', 'r2', undefined]);
		expect(searchRandomImages).toHaveBeenCalledWith({albumId: 'al1'}, 50);
	});

	// Six months of three photos and a video each, as the album's own timeline returns them.
	const months = Array.from({length: 6}, (_, m) => `2026-0${6 - m}-01`);
	const monthImages = (timeBucket: string) => [0, 1, 2].map((i) => image(`${timeBucket}-${i}`, `${timeBucket}T10:00:00.000Z`));
	const albumShuffle = (searchRandomImages: jest.Mock, fetchMonth: jest.Mock, scope: TimelineScope = {albumId: 'al1'}) =>
		createSlideshowPlaylist({
			order: 'shuffle',
			start: null,
			repository: {searchRandomImages} as unknown as PhotoRepository,
			timeline: {scope, allBuckets: months.map((timeBucket) => ({timeBucket, count: 4})), fetchMonth},
			assets: [],
		});

	test('shuffles the album itself when the server has no random photo for it (shared by someone else)', async () => {
		const searchRandomImages = jest.fn().mockResolvedValue([]);
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: [video(`${timeBucket}-v`), ...monthImages(timeBucket)], count: 4}]));
		const playlist = albumShuffle(searchRandomImages, fetchMonth);
		const lap = await drain(playlist, 18);
		const inOrder = months.flatMap(monthImages).map((asset) => asset.id);
		expect(lap).not.toEqual(inOrder);
		expect([...lap].sort()).toEqual([...inOrder].sort());
		expect((await playlist.next())?.type).toBe('IMAGE');
		expect(searchRandomImages).toHaveBeenCalledTimes(1);
	});

	test('a large album shared by someone else is not read whole before the first photo', async () => {
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}]));
		const manyMonths = Array.from({length: 120}, (_, m) => ({timeBucket: `${2026 - Math.floor(m / 12)}-${String(12 - (m % 12)).padStart(2, '0')}-01`, count: 3}));
		const playlist = createSlideshowPlaylist({
			order: 'shuffle',
			start: null,
			repository: {searchRandomImages: jest.fn().mockResolvedValue([])} as unknown as PhotoRepository,
			timeline: {scope: {albumId: 'al1'}, allBuckets: manyMonths, fetchMonth},
			assets: [],
		});
		expect(await playlist.next()).not.toBeNull();
		expect(fetchMonth.mock.calls.length).toBeLessThanOrEqual(6);
	});

	test('a month that never loads does not hold back the photos of the others', async () => {
		const fetchMonth = jest.fn((timeBucket: string) =>
			timeBucket === months[2] ? Promise.reject(new Error('503')) : Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}])
		);
		const lap = await drain(albumShuffle(jest.fn().mockResolvedValue([]), fetchMonth), 15);
		const others = months.filter((timeBucket) => timeBucket !== months[2]).flatMap(monthImages);
		expect([...lap].sort()).toEqual(others.map((asset) => asset.id).sort());
	});

	test('no month at all is an error to try again, not the end of the album', async () => {
		let isDown = true;
		const fetchMonth = jest.fn((timeBucket: string) =>
			isDown ? Promise.reject(new Error('Network down')) : Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}])
		);
		const playlist = albumShuffle(jest.fn().mockResolvedValue([]), fetchMonth);
		await expect(playlist.next()).rejects.toThrow('Network down');
		isDown = false;
		expect(await playlist.next()).not.toBeNull();
	});

	test('takes a month of 200 000 photos', async () => {
		const assets = Array.from({length: 200000}, (_, i) => image(`p${i}`));
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets, count: assets.length}]));
		expect(await albumShuffle(jest.fn().mockResolvedValue([]), fetchMonth).next()).not.toBeNull();
	});

	test('asks for nothing more once stopped', async () => {
		const videosOnly = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: [video(`${timeBucket}-v`)], count: 1}]));
		const allBuckets = Array.from({length: 120}, (_, m) => ({timeBucket: `${2026 - Math.floor(m / 12)}-${String(12 - (m % 12)).padStart(2, '0')}-01`, count: 1}));
		const options = {start: null, repository: {searchRandomImages: jest.fn().mockResolvedValue([])} as unknown as PhotoRepository, assets: []};
		for (const order of ['sequential', 'shuffle'] as const) {
			videosOnly.mockClear();
			const playlist = createSlideshowPlaylist({...options, order, timeline: {scope: {albumId: 'al1'}, allBuckets, fetchMonth: videosOnly}});
			const next = playlist.next();
			await waitForCall(videosOnly);
			const asked = videosOnly.mock.calls.length;
			playlist.stop();
			expect(await next).toBeNull();
			expect(videosOnly).toHaveBeenCalledTimes(asked);
		}
	});

	test('an album of videos still ends, and an empty random draw elsewhere reads no month', async () => {
		const videosOnly = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: [video(`${timeBucket}-v`)], count: 1}]));
		expect(await albumShuffle(jest.fn().mockResolvedValue([]), videosOnly).next()).toBeNull();

		const fetchMonth = jest.fn();
		expect(await albumShuffle(jest.fn().mockResolvedValue([]), fetchMonth, {}).next()).toBeNull();
		expect(await albumShuffle(jest.fn().mockResolvedValue([]), fetchMonth, {personId: 'p1'}).next()).toBeNull();
		expect(fetchMonth).not.toHaveBeenCalled();
	});
});
