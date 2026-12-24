import {createSlideshowPlaylist, SlideshowPlaylist, type SlideshowOrder} from './slideshow';
import type {PhotoRepository} from './PhotoRepository';
import {MAIN_TIMELINE, type TimelineAsset, type TimelineScope} from './types';

const image = (id: string, localDateTime = '2026-07-14T10:00:00.000Z'): TimelineAsset => ({id, type: 'IMAGE', ratio: 1, localDateTime, durationSeconds: null});
const video = (id: string): TimelineAsset => ({...image(id), type: 'VIDEO', durationSeconds: 3});

const repository = {searchRandomImages: jest.fn()} as unknown as PhotoRepository;

async function drain(playlist: SlideshowPlaylist, count: number): Promise<(string | undefined)[]> {
	const ids = [];
	for (let i = 0; i < count; i++) ids.push((await playlist.next())?.id);
	return ids;
}

async function waitForCall(mock: jest.Mock, count = 1): Promise<void> {
	for (let i = 0; i < 100 && mock.mock.calls.length < count; i++) await Promise.resolve();
}

describe('SlideshowPlaylist', () => {
	test('skips videos, then walks back and forth through its history', async () => {
		const playlist = new SlideshowPlaylist(jest.fn().mockResolvedValueOnce([image('a'), video('v'), image('b')]).mockResolvedValue(null));
		expect(await drain(playlist, 2)).toEqual(['a', 'b']);
		expect((await playlist.previous())?.id).toBe('a');
		expect(await playlist.previous()).toBeNull();
		expect((await playlist.next())?.id).toBe('b');
		expect(await playlist.next()).toBeNull();
	});

	describe('keys pressed while a photo is on its way', () => {
		const slowPlaylist = async () => {
			let answer: (batch: TimelineAsset[]) => void = () => {};
			const pull = jest.fn().mockResolvedValueOnce([image('a'), image('b')]).mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
			const playlist = new SlideshowPlaylist(pull);
			await drain(playlist, 2);
			const receive = async (...ids: string[]) => {
				await waitForCall(pull, 2);
				answer(ids.map((id) => image(id)));
			};
			return {playlist, receive};
		};

		test('two steps forward go two photos further, and back through both', async () => {
			const {playlist, receive} = await slowPlaylist();
			const steps = [playlist.next(), playlist.next()];
			await receive('c', 'd', 'e');
			expect((await Promise.all(steps)).map((asset) => asset?.id)).toEqual(['c', 'd']);
			expect((await playlist.previous())?.id).toBe('c');
			expect(await drain(playlist, 2)).toEqual(['d', 'e']);
		});

		test('one step forward and one back stay on the same photo', async () => {
			const {playlist, receive} = await slowPlaylist();
			const [forward, back] = [playlist.next(), playlist.previous()];
			expect((await back)?.id).toBe('b');
			await receive('c', 'd');
			await forward;
			expect((await playlist.next())?.id).toBe('c');
		});
	});

	test('skips no photo after an answer that failed', async () => {
		const playlist = new SlideshowPlaylist(jest.fn().mockResolvedValueOnce([image('a')]).mockRejectedValueOnce(new Error('503')).mockResolvedValue([image('b'), image('c')]));
		await playlist.next();
		const results = await Promise.allSettled([playlist.next(), playlist.next()]);
		expect(results.map(({status}) => status)).toEqual(['rejected', 'rejected']);
		expect((await playlist.next())?.id).toBe('b');
		expect((await playlist.previous())?.id).toBe('a');
	});

	test('keeps the last 500 photos to go back to', async () => {
		const playlist = new SlideshowPlaylist(jest.fn().mockResolvedValue(Array.from({length: 700}, (_, i) => image(`p${i}`))));
		await drain(playlist, 700);
		const back = [];
		for (let asset = await playlist.previous(); asset; asset = await playlist.previous()) back.push(asset.id);
		expect(back).toHaveLength(499);
		expect(back[498]).toBe('p200');
		expect((await playlist.next())?.id).toBe('p201');
	});

	test('peek resolves the upcoming asset once without advancing', async () => {
		const pull = jest.fn().mockResolvedValue([image('a'), image('b')]);
		const playlist = new SlideshowPlaylist(pull);
		const [first, second] = await Promise.all([playlist.peek(), playlist.peek()]);
		expect(first?.id).toBe('a');
		expect(second?.id).toBe('a');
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

	test('in-memory list, shuffled: each photo once before any of them again', async () => {
		const assets = Array.from({length: 300}, (_, i) => image(`p${i}`));
		const playlist = createSlideshowPlaylist({order: 'shuffle', start: null, repository, assets});
		for (let lap = 0; lap < 2; lap++) expect(new Set(await drain(playlist, 300)).size).toBe(300);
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
			timeline: {scope: MAIN_TIMELINE, allBuckets, fetchMonth},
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
			timeline: {scope: MAIN_TIMELINE, allBuckets: [{timeBucket: '2026-07-01', count: 1}], fetchMonth},
			assets: [],
		});
		expect(await playlist.next()).toBeNull();
	});

	const ownAlbum = {kind: 'album', albumId: 'al1', order: 'desc', isShared: false} as const;
	test('timeline shuffle draws random images from the server within the scope', async () => {
		const searchRandomImages = jest.fn().mockResolvedValueOnce([image('r1'), image('r2')]).mockResolvedValue([]);
		const playlist = createSlideshowPlaylist({
			order: 'shuffle',
			start: image('viewed'),
			repository: {searchRandomImages} as unknown as PhotoRepository,
			timeline: {scope: ownAlbum, allBuckets: [], fetchMonth: jest.fn()},
			assets: [],
		});
		expect(await drain(playlist, 4)).toEqual(['viewed', 'r1', 'r2', undefined]);
		expect(searchRandomImages).toHaveBeenCalledWith(ownAlbum, 50, expect.anything());
	});

	// Six months of three photos and a video each, as the album's own timeline returns them.
	const months = Array.from({length: 6}, (_, m) => `2026-0${6 - m}-01`);
	const monthImages = (timeBucket: string) => [0, 1, 2].map((i) => image(`${timeBucket}-${i}`, `${timeBucket}T10:00:00.000Z`));
	const sharedAlbum: TimelineScope = {...ownAlbum, isShared: true};
	const albumShuffle = (fetchMonth: jest.Mock, scope: TimelineScope = sharedAlbum, searchRandomImages = jest.fn().mockResolvedValue([])) =>
		createSlideshowPlaylist({
			order: 'shuffle',
			start: null,
			repository: {searchRandomImages} as unknown as PhotoRepository,
			timeline: {scope, allBuckets: months.map((timeBucket) => ({timeBucket, count: 4})), fetchMonth},
			assets: [],
		});

	// The server only draws among the user's own photos for an album, and among the partners' too for the others.
	test.each<TimelineScope>([sharedAlbum, {kind: 'favorites'}, {kind: 'archive'}])('shuffles by itself where the server draws among the wrong photos: %p', async (scope) => {
		const searchRandomImages = jest.fn().mockResolvedValue([image('mine')]);
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: [video(`${timeBucket}-v`), ...monthImages(timeBucket)], count: 4}]));
		const playlist = albumShuffle(fetchMonth, scope, searchRandomImages);
		const lap = await drain(playlist, 18);
		expect([...lap].sort()).toEqual(months.flatMap(monthImages).map((asset) => asset.id).sort());
		// Mixed across months, not one month after the other.
		const monthChanges = lap.filter((id, i) => i > 0 && id?.slice(0, 7) !== lap[i - 1]?.slice(0, 7)).length;
		expect(monthChanges).toBeGreaterThan(months.length - 1);
		expect((await playlist.next())?.type).toBe('IMAGE');
		expect(searchRandomImages).not.toHaveBeenCalled();
	});

	test('a large shared album is not read whole before the first photo', async () => {
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}]));
		const manyMonths = Array.from({length: 120}, (_, m) => ({timeBucket: `${2026 - Math.floor(m / 12)}-${String(12 - (m % 12)).padStart(2, '0')}-01`, count: 3}));
		const playlist = createSlideshowPlaylist({
			order: 'shuffle',
			start: null,
			repository,
			timeline: {scope: sharedAlbum, allBuckets: manyMonths, fetchMonth},
			assets: [],
		});
		expect(await playlist.next()).not.toBeNull();
		expect(fetchMonth.mock.calls.length).toBeLessThanOrEqual(6);
	});

	test('an hour of a large library goes all over it, a few months at a time', async () => {
		const manyMonths = Array.from({length: 120}, (_, m) => ({timeBucket: `${2026 - Math.floor(m / 12)}-${String(12 - (m % 12)).padStart(2, '0')}-01`, count: 300}));
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: Array.from({length: 300}, (_, i) => image(`${timeBucket}#${i}`)), count: 300}]));
		const playlist = createSlideshowPlaylist({
			order: 'shuffle',
			start: null,
			repository,
			timeline: {scope: {kind: 'main', withPartners: false}, allBuckets: manyMonths, fetchMonth},
			assets: [],
		});
		const ids = await drain(playlist, 360);
		expect(new Set(ids).size).toBe(360);
		expect(new Set(ids.map((id) => id?.slice(0, 7))).size).toBeGreaterThan(30);
		expect(fetchMonth.mock.calls.length).toBeLessThanOrEqual(48);
	});

	test('a month that never loads does not hold back the photos of the others', async () => {
		const fetchMonth = jest.fn((timeBucket: string) =>
			timeBucket === months[2] ? Promise.reject(new Error('503')) : Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}])
		);
		const lap = await drain(albumShuffle(fetchMonth), 15);
		const others = months.filter((timeBucket) => timeBucket !== months[2]).flatMap(monthImages);
		expect([...lap].sort()).toEqual(others.map((asset) => asset.id).sort());
	});

	test('no month at all is an error to try again, not the end of the album', async () => {
		let isDown = true;
		const fetchMonth = jest.fn((timeBucket: string) =>
			isDown ? Promise.reject(new Error('Network down')) : Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}])
		);
		const playlist = albumShuffle(fetchMonth);
		await expect(playlist.next()).rejects.toThrow('Network down');
		isDown = false;
		expect(await playlist.next()).not.toBeNull();
	});

	// As after the TV has slept. The slideshow tries again after an error, never after silence.
	test.each<[string, SlideshowOrder, TimelineScope]>([
		['in order', 'sequential', MAIN_TIMELINE],
		['shuffled here', 'shuffle', sharedAlbum],
		['shuffled by the server', 'shuffle', MAIN_TIMELINE],
	])('no answer at all is an error too, %s', async (_, order, scope) => {
		jest.useFakeTimers();
		let answers = false;
		const answer = <T,>(value: T) => (answers ? Promise.resolve(value) : new Promise<T>(() => {}));
		const playlist = createSlideshowPlaylist({
			order,
			start: null,
			repository: {searchRandomImages: jest.fn(() => answer([image('r1')]))} as unknown as PhotoRepository,
			timeline: {
				scope,
				allBuckets: months.map((timeBucket) => ({timeBucket, count: 3})),
				fetchMonth: (timeBucket) => answer([{timeBucket, assets: monthImages(timeBucket), count: 3}]),
			},
			assets: [],
		});
		const failure = playlist.next().then(() => 'a photo', () => 'an error');
		await jest.advanceTimersByTimeAsync(30000);
		expect(await Promise.race([failure, Promise.resolve('nothing yet')])).toBe('an error');
		answers = true;
		expect(await playlist.next()).not.toBeNull();
		jest.useRealTimers();
	});

	describe('with a server that takes its time', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		const after = <T,>(seconds: number, value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), seconds * 1000); });
		const slowPlaylist = (order: SlideshowOrder, scope: TimelineScope, fetchMonth: jest.Mock, searchRandomImages = jest.fn(), start: TimelineAsset | null = null) =>
			createSlideshowPlaylist({
				order,
				start,
				repository: {searchRandomImages} as unknown as PhotoRepository,
				timeline: {scope, allBuckets: months.map((timeBucket) => ({timeBucket, count: 3})), fetchMonth},
				assets: [],
			});
		// As the slideshow does: one more try some time after each failure.
		const show = async (playlist: SlideshowPlaylist, count: number, seconds: number) => {
			const shown: string[] = [];
			let isOver = false;
			void (async () => {
				while (!isOver && shown.length < count) {
					const asset = await playlist.next().catch(() => after(10, undefined));
					if (asset === null) return;
					if (asset) shown.push(asset.id);
				}
			})();
			await jest.advanceTimersByTimeAsync(seconds * 1000);
			isOver = true;
			return shown;
		};
		const ids = (timeBuckets: string[]) => timeBuckets.flatMap(monthImages).map((asset) => asset.id);

		test.each([40, 75])('in order, months that take %s s are all shown, in order', async (seconds) => {
			const fetchMonth = jest.fn((timeBucket: string) => after(seconds, [{timeBucket, assets: monthImages(timeBucket), count: 3}]));
			expect(await show(slowPlaylist('sequential', MAIN_TIMELINE, fetchMonth), 18, 900)).toEqual(ids(months));
			// The next ones are asked for a little ahead by then.
			expect(fetchMonth.mock.calls.length).toBeLessThanOrEqual(2 * months.length);
		});

		test('in order, late months of videos do not put an end to the photos of another one', async () => {
			const manyMonths = Array.from({length: 24}, (_, m) => ({timeBucket: `${2026 - Math.floor(m / 12)}-${String(12 - (m % 12)).padStart(2, '0')}-01`, count: 1}));
			// A month asked for again has the same answer, as in the app.
			const answers = new Map(manyMonths.map(({timeBucket}, i) => [timeBucket, () => after(75, [{timeBucket, assets: i ? [video(timeBucket)] : [image('a'), image('b')], count: 1}])]));
			const fetchMonth = jest.fn((timeBucket: string) => {
				const answer = answers.get(timeBucket)!();
				answers.set(timeBucket, () => answer);
				return answer;
			});
			const playlist = createSlideshowPlaylist({order: 'sequential', start: null, repository, timeline: {scope: MAIN_TIMELINE, allBuckets: manyMonths, fetchMonth}, assets: []});
			expect(await show(playlist, 9, 7200)).toEqual(['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a']);
		});

		test('in order, nothing but videos ends once each month has said so, refused or late', async () => {
			const refusals = new Map([[months[1], 2]]);
			const fetchMonth = jest.fn((timeBucket: string) => {
				const left = refusals.get(timeBucket) ?? 0;
				refusals.set(timeBucket, left - 1);
				return left > 0 ? Promise.reject(new Error('502')) : after(timeBucket === months[3] ? 40 : 1, [{timeBucket, assets: [video(timeBucket)], count: 1}]);
			});
			const playlist = slowPlaylist('sequential', MAIN_TIMELINE, fetchMonth);
			let failures = 0;
			let end: TimelineAsset | null | undefined;
			void (async () => {
				while (end === undefined) end = await playlist.next().catch(() => { failures++; return after(10, undefined); });
			})();
			await jest.advanceTimersByTimeAsync(600 * 1000);
			expect(end).toBeNull();
			expect(failures).toBe(3);
		});

		test('from a photo whose month comes after the next one, only what follows it is shown', async () => {
			const fetchMonth = jest.fn((timeBucket: string) => after(timeBucket === months[0] ? 60 : 1, [{timeBucket, assets: monthImages(timeBucket), count: 3}]));
			const [, start, last] = monthImages(months[0]!);
			const shown = await show(slowPlaylist('sequential', MAIN_TIMELINE, fetchMonth, undefined, start), 17, 300);
			expect(shown[0]).toBe(start!.id);
			expect(shown.slice().sort()).toEqual([start!.id, last!.id, ...ids(months.slice(1))].sort());
		});

		test('shuffled here, their photos are all shown, each one once', async () => {
			const fetchMonth = jest.fn((timeBucket: string) => after(40, [{timeBucket, assets: monthImages(timeBucket), count: 3}]));
			expect((await show(slowPlaylist('shuffle', sharedAlbum, fetchMonth), 18, 60)).sort()).toEqual(ids(months).sort());
		});

		test('shuffled by the server, a draw that comes late is shown', async () => {
			const searchRandomImages = jest.fn(() => after(40, [image('r1'), image('r2')]));
			expect(await show(slowPlaylist('shuffle', MAIN_TIMELINE, jest.fn(), searchRandomImages), 2, 60)).toEqual(['r1', 'r2']);
		});

		test('in order, a month refused or that never comes is passed over', async () => {
			const fetchMonth = jest.fn((timeBucket: string) => {
				if (timeBucket === months[1]) return Promise.reject(new Error('502'));
				return after(timeBucket === months[3] ? 1e6 : 1, [{timeBucket, assets: monthImages(timeBucket), count: 3}]);
			});
			expect(await show(slowPlaylist('sequential', MAIN_TIMELINE, fetchMonth), 12, 100)).toEqual(ids([months[0]!, months[2]!, months[4]!, months[5]!]));
			expect(fetchMonth).toHaveBeenCalledTimes(6);
		});

		test('a server that says nothing is asked for one month at a time, and shown as soon as it answers', async () => {
			let answers = false;
			const fetchMonth = jest.fn((timeBucket: string) => after(answers ? 1 : 1e6, [{timeBucket, assets: monthImages(timeBucket), count: 3}]));
			const playlist = slowPlaylist('sequential', MAIN_TIMELINE, fetchMonth);
			expect(await show(playlist, 1, 600)).toEqual([]);
			expect(fetchMonth.mock.calls.length).toBeLessThanOrEqual(16);
			answers = true;
			expect(await show(playlist, 4, 60)).toHaveLength(4);
		});
	});

	test.each(['main', 'recent'] as const)('%s without the photos of partners is shuffled here: the server would draw among them too', async (kind) => {
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}]));
		const shown = await drain(albumShuffle(fetchMonth, {kind, withPartners: false}), months.length * 3);
		expect([...shown].sort()).toEqual(months.flatMap(monthImages).map((asset) => asset.id).sort());
	});

	test('a person is shuffled here: the server would leave out their photos in shared albums', async () => {
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: monthImages(timeBucket), count: 3}]));
		const shown = await drain(albumShuffle(fetchMonth, {kind: 'person', personId: 'p1'}), months.length * 3);
		expect([...shown].sort()).toEqual(months.flatMap(monthImages).map((asset) => asset.id).sort());
	});

	test('takes a month of 200 000 photos', async () => {
		const assets = Array.from({length: 200000}, (_, i) => image(`p${i}`));
		const fetchMonth = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets, count: assets.length}]));
		expect(await albumShuffle(fetchMonth).next()).not.toBeNull();
	});

	test('asks for nothing more once stopped', async () => {
		const videosOnly = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: [video(`${timeBucket}-v`)], count: 1}]));
		const allBuckets = Array.from({length: 120}, (_, m) => ({timeBucket: `${2026 - Math.floor(m / 12)}-${String(12 - (m % 12)).padStart(2, '0')}-01`, count: 1}));
		for (const order of ['sequential', 'shuffle'] as const) {
			videosOnly.mockClear();
			const playlist = createSlideshowPlaylist({start: null, repository, assets: [], order, timeline: {scope: sharedAlbum, allBuckets, fetchMonth: videosOnly}});
			const next = playlist.next();
			await waitForCall(videosOnly);
			const asked = videosOnly.mock.calls.length;
			playlist.stop();
			expect(await next).toBeNull();
			expect(videosOnly).toHaveBeenCalledTimes(asked);
		}
	});

	test('a shared album of videos ends after one lap, anything else at once on an empty draw', async () => {
		const videosOnly = jest.fn((timeBucket: string) => Promise.resolve([{timeBucket, assets: [video(`${timeBucket}-v`)], count: 1}]));
		expect(await albumShuffle(videosOnly).next()).toBeNull();
		expect(videosOnly).toHaveBeenCalledTimes(months.length);

		const fetchMonth = jest.fn();
		const others: TimelineScope[] = [MAIN_TIMELINE, {kind: 'recent', withPartners: true}, ownAlbum];
		for (const scope of others) expect(await albumShuffle(fetchMonth, scope).next()).toBeNull();
		expect(fetchMonth).not.toHaveBeenCalled();
	});
});
