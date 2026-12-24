import {APIClient} from './client';
import {ImmichRepository} from './ImmichRepository';
import {AuthMethod, type ApiKeyConfig, type UserCredentialsConfig} from './types';
import {groupAssetsByDay} from '../domain/transforms';
import {MAIN_TIMELINE, type RandomScope, type TimelineScope} from '../domain/types';

const apiKeyConfig: ApiKeyConfig = {
	method: AuthMethod.API_KEY,
	baseUrl: 'https://immich.example.com',
	apiKey: 'test-api-key',
};

const userCredentialsConfig: UserCredentialsConfig = {
	method: AuthMethod.USER_CREDENTIALS,
	baseUrl: 'https://immich.example.com',
	email: 'u@example.com',
	accessToken: 'test-session-token',
};

const repoWithFetch = (fetch: jest.Mock) => new ImmichRepository({fetch} as unknown as APIClient);
const album = (id: string, extra = {}) => ({id, albumName: id, description: '', albumThumbnailAssetId: null, assetCount: 1, createdAt: '2026-03-01T00:00:00.000Z', ...extra});

describe('ImmichRepository people', () => {
	test('keeps the order of the server (named first, then by number of photos)', async () => {
		const people = Array.from({length: 60}, (_, i) => ({id: `p${i}`, name: i < 3 ? `Name ${i}` : '', isHidden: i === 7}));
		const fetch = jest.fn().mockResolvedValue({people, hasNextPage: true});
		const result = await repoWithFetch(fetch).getPeople();
		expect(result).toEqual(people.filter(({isHidden}) => !isHidden).map(({id, name}) => ({id, name})));
		expect(fetch.mock.calls).toEqual([['/people?page=1&size=500', {signal: undefined}]]);
	});

	test('reads every page when asked for everyone, and shows once someone who moved between two', async () => {
		const pages = [[{id: 'a', name: 'Alice', isHidden: false}, {id: 'b', name: '', isHidden: false}], [{id: 'b', name: ' ', isHidden: false}, {id: 'c', name: '', isHidden: false}]];
		const fetch = jest.fn(async (path: string) => {
			const page = Number(/page=(\d+)/.exec(path)![1]);
			return {people: pages[page - 1], hasNextPage: page < pages.length};
		});
		expect(await repoWithFetch(fetch).getPeople({all: true})).toEqual([{id: 'a', name: 'Alice'}, {id: 'b', name: ''}, {id: 'c', name: ''}]);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	// Chromium 53 cannot interrupt a request: nothing more is asked once it is answered.
	test('stops between two pages when nobody waits for the others any more', async () => {
		const reading = new AbortController();
		const fetch = jest.fn(async () => {
			reading.abort();
			return {people: [], hasNextPage: true};
		});
		await expect(repoWithFetch(fetch).getPeople({all: true, signal: reading.signal})).rejects.toThrow();
		expect(fetch.mock.calls).toEqual([['/people?page=1&size=500', {signal: reading.signal}]]);
	});
});

describe('ImmichRepository timeline endpoints', () => {
	test('getBuckets requests the main timeline with explicit visibility filters', async () => {
		const fetch = jest.fn().mockResolvedValue([{timeBucket: '2026-03-01', count: 2}]);
		const buckets = await repoWithFetch(fetch).getBuckets();
		// Without visibility=timeline the server defaults to ('archive','timeline') and
		// archived assets leak into the TV timeline.
		expect(fetch).toHaveBeenCalledWith('/timeline/buckets?visibility=timeline&withPartners=true&withStacked=true', {signal: undefined});
		expect(buckets).toEqual([{timeBucket: '2026-03-01', count: 2}]);
	});

	test('getBucketAssets fetches one month with the same filters and forwards the abort signal', async () => {
		const fetch = jest.fn().mockResolvedValue({
			id: ['march'],
			isImage: [true],
			ratio: [1.5],
			fileCreatedAt: ['2026-03-14T10:00:00.000Z'],
			duration: [null],
		});
		const controller = new AbortController();

		const assets = await repoWithFetch(fetch).getBucketAssets('2026-03-01', undefined, controller.signal);

		expect(fetch).toHaveBeenCalledWith('/timeline/bucket?timeBucket=2026-03-01&visibility=timeline&withPartners=true&withStacked=true', {
			signal: controller.signal,
		});
		expect(assets).toEqual([
			{id: 'march', type: 'IMAGE', ratio: 1.5, localDateTime: '2026-03-14T10:00:00.000Z', durationSeconds: null, isThumbnailPending: false},
		]);
	});

	test('getBucketAssets tells the photos whose thumbnail the server has not made yet', async () => {
		const fetch = jest.fn().mockResolvedValue({
			id: ['received', 'ready'],
			isImage: [true, true],
			ratio: [1, 1],
			fileCreatedAt: ['2026-03-14T10:00:00.000Z', '2026-03-14T09:00:00.000Z'],
			duration: [null, null],
			thumbhash: [null, 'abc'],
		});
		const assets = await repoWithFetch(fetch).getBucketAssets('2026-03-01');
		expect(assets.map((a) => a.isThumbnailPending)).toEqual([true, false]);
	});

	test('getBucketAssets tells the photos of partners, in the library that takes them in', async () => {
		const fetch = jest.fn().mockResolvedValue({
			id: ['mine', 'theirs'],
			ownerId: ['me', 'someone'],
			isImage: [true, true],
			ratio: [1, 1],
			fileCreatedAt: ['2026-03-14T10:00:00.000Z', '2026-03-14T09:00:00.000Z'],
			duration: [null, null],
		});
		const tell = async (userId: string | undefined, scope: TimelineScope) =>
			(await new ImmichRepository({fetch} as unknown as APIClient, userId).getBucketAssets('2026-03-01', scope)).map((a) => a.isPartners);
		expect(await tell('me', MAIN_TIMELINE)).toEqual([undefined, true]);
		// Without the id of the user, and in an album, where anyone's photos are in their place.
		expect(await tell(undefined, MAIN_TIMELINE)).toEqual([undefined, undefined]);
		expect(await tell('me', {kind: 'album', albumId: 'a', order: 'desc', isShared: true})).toEqual([undefined, undefined]);
	});

	test('the version of the server, and an answer that is not one', async () => {
		const fetch = jest.fn().mockResolvedValueOnce({major: 3, minor: 4, patch: 3}).mockResolvedValue({});
		const repo = repoWithFetch(fetch);
		expect(await repo.getServerVersion()).toBe('3.4.3');
		expect(fetch).toHaveBeenCalledWith('/server/version');
		await expect(repo.getServerVersion()).rejects.toMatchObject({isUnexpectedAnswer: true});
	});

	// A proxy or a captive portal answers 200 with a page of its own: photos must not vanish for that.
	test.each([undefined, '<html>', {}])('an answer that is not a timeline is a failure, not an empty library: %p', async (answer) => {
		const repo = repoWithFetch(jest.fn().mockResolvedValue(answer));
		await expect(repo.getBuckets()).rejects.toThrow();
		await expect(repo.getBucketAssets('2026-03-01')).rejects.toThrow();
	});

	// Same filters as the web client on each page. Albums stay unfiltered (archived assets show inside
	// albums) and honor the album order. The random draw follows the same visibility rules.
	test.each<[string, TimelineScope, string, object | null]>([
		['the library', {kind: 'main', withPartners: true}, 'visibility=timeline&withPartners=true&withStacked=true', {visibility: 'timeline'}],
		['the library without the photos of partners', {kind: 'main', withPartners: false}, 'visibility=timeline&withStacked=true', {visibility: 'timeline'}],
		['an album, oldest first', {kind: 'album', albumId: 'al1', order: 'asc', isShared: false}, 'albumId=al1&order=asc', {albumIds: ['al1']}],
		['a shared album, latest first', {kind: 'album', albumId: 'al1', order: 'desc', isShared: true}, 'albumId=al1&order=desc', {albumIds: ['al1']}],
		['a person', {kind: 'person', personId: 'p1'}, 'personId=p1&visibility=timeline&withPartners=true', {visibility: 'timeline', personIds: ['p1']}],
		// The server refuses the partners here, and draws among their photos all the same.
		['the favorites', {kind: 'favorites'}, 'isFavorite=true&withStacked=true', null],
		['the archive', {kind: 'archive'}, 'visibility=archive&withStacked=true', null],
		['the latest added', {kind: 'recent', withPartners: true}, 'visibility=timeline&withPartners=true&withStacked=true&orderBy=createdAt', {visibility: 'timeline'}],
		['the latest added without the photos of partners', {kind: 'recent', withPartners: false}, 'visibility=timeline&withStacked=true&orderBy=createdAt', null],
	])('%s: what the server is asked for', async (_, scope, params, draw) => {
		const fetch = jest.fn(async (path: string) => (path.startsWith('/timeline/bucket?') ? {id: [], isImage: [], ratio: [], fileCreatedAt: [], duration: []} : []));
		const repo = repoWithFetch(fetch);
		await repo.getBuckets(scope);
		await repo.getBucketAssets('2026-03-01', scope);
		if (draw) await repo.searchRandomImages(scope as RandomScope, 50);
		expect(fetch.mock.calls).toEqual([
			[`/timeline/buckets?${params}`, {signal: undefined}],
			[`/timeline/bucket?timeBucket=2026-03-01&${params}`, {signal: undefined}],
			...(draw ? [['/search/random', {method: 'POST', body: JSON.stringify({...draw, type: 'IMAGE', size: 50})}]] : []),
		]);
	});

	test('the latest added keep the date they were added, which their days and months follow', async () => {
		const taken = '2014-08-02T10:00:00.000Z';
		const added = '2026-12-23T21:17:55.524Z';
		const columnar = {id: ['old'], isImage: [true], ratio: [1], fileCreatedAt: [taken], createdAt: [added], duration: [null]};
		const drawn = [{id: 'old', type: 'IMAGE', fileCreatedAt: taken, createdAt: added, duration: null}];
		const repo = repoWithFetch(jest.fn(async (path: string) => (path === '/search/random' ? drawn : columnar)));
		const recent: RandomScope = {kind: 'recent', withPartners: true};
		for (const photos of [await repo.getBucketAssets('2026-12-01', recent), await repo.searchRandomImages(recent, 50)]) {
			expect(photos).toMatchObject([{localDateTime: taken, addedAt: added}]);
			expect(groupAssetsByDay(photos)[0]!.timeBucket).toBe('2026-12-23');
		}
		expect((await repo.getBucketAssets('2014-08-01'))[0]!.addedAt).toBeUndefined();
	});

	test.each([[2, false], [3, true], [4, true]])('Immich v%i: can order by date added: %p', async (major, canOrder) => {
		const fetch = jest.fn().mockResolvedValue({major, minor: 7, patch: 5});
		expect(await repoWithFetch(fetch).canOrderByDateAdded()).toBe(canOrder);
		expect(fetch).toHaveBeenCalledWith('/server/version');
	});

	test('getBucketAssets reconstructs localDateTime from localOffsetHours', async () => {
		const fetch = jest.fn().mockResolvedValue({
			id: ['night-shot'],
			isImage: [true],
			ratio: [1],
			// Taken 2026-03-01 00:30 local (UTC+1) = 2026-02-28 23:30 UTC: the server puts it in
			// the March bucket, so day grouping must land on March 1st too.
			fileCreatedAt: ['2026-02-28T23:30:00.000Z'],
			localOffsetHours: [1],
			duration: [null],
		});

		const assets = await repoWithFetch(fetch).getBucketAssets('2026-03-01');

		expect(assets[0]?.localDateTime).toBe('2026-03-01T00:30:00.000Z');
	});

	test('treats zone-less v3 timestamps as UTC whatever the TV timezone', async () => {
		const fetch = jest.fn().mockResolvedValue({
			id: ['late', 'zoned'],
			isImage: [true, true],
			ratio: [1, 1],
			fileCreatedAt: ['2026-08-21T00:14:11', '2026-08-21T00:14:11.000+00:00'],
			localOffsetHours: [0, 0],
			duration: [null, null],
		});
		const assets = await repoWithFetch(fetch).getBucketAssets('2026-08-01');
		expect(assets.map((a) => a.localDateTime)).toEqual(['2026-08-21T00:14:11.000Z', '2026-08-21T00:14:11.000Z']);
	});

	test('getBucketAssets falls back to a localDateTime column on older servers', async () => {
		const fetch = jest.fn().mockResolvedValue({
			id: ['legacy'],
			isImage: [false],
			ratio: [1.78],
			fileCreatedAt: ['2026-02-28T23:30:00.000Z'],
			localDateTime: ['2026-03-01T00:30:00.000Z'],
			duration: [4000],
		});

		const assets = await repoWithFetch(fetch).getBucketAssets('2026-03-01');

		expect(assets[0]).toEqual({id: 'legacy', type: 'VIDEO', ratio: 1.78, localDateTime: '2026-03-01T00:30:00.000Z', durationSeconds: 4, isThumbnailPending: false});
	});

	test('reconstructs localDateTime byte-identically to toISOString across offset kinds', async () => {
		// The hand-rolled getUTC* formatter must stay byte-identical to the native toISOString it
		// replaced across whole, fractional, negative, and boundary-crossing offsets.
		const fileCreatedAt = [
			'2026-03-15T12:00:00.123Z',
			'2026-03-01T02:00:00.000Z',
			'2026-03-01T03:30:45.007Z', // -8h crosses back to Feb 28
			'2026-12-31T23:30:00.999Z', // +2h crosses the year boundary
		];
		const localOffsetHours = [2, 5.5, -8, 2];
		const fetch = jest.fn().mockResolvedValue({
			id: ['a', 'b', 'c', 'd'],
			isImage: [true, true, true, true],
			ratio: [1, 1, 1, 1],
			fileCreatedAt,
			localOffsetHours,
			duration: [null, null, null, null],
		});

		const assets = await repoWithFetch(fetch).getBucketAssets('2026-03-01');

		assets.forEach((asset, i) => {
			const reference = new Date(new Date(fileCreatedAt[i]!).getTime() + localOffsetHours[i]! * 3600 * 1000).toISOString();
			expect(asset.localDateTime).toBe(reference);
		});
		expect(assets[2]?.localDateTime).toBe('2026-02-28T19:30:45.007Z');
		expect(assets[3]?.localDateTime).toBe('2027-01-01T01:30:00.999Z');
	});
});

describe('ImmichRepository.getAlbums', () => {
	const byUrl = (own: unknown[], shared: () => Promise<unknown>) =>
		jest.fn((url: string) => (url === '/albums' ? Promise.resolve(own) : shared()));
	const v2 = (id: string) => album(id, {ownerId: 'u1'});

	test('adds the albums shared with the user, which Immich v1 and v2 list apart', async () => {
		const fetch = byUrl([v2('mine'), v2('mine-shared-out')], async () => [v2('mine-shared-out'), v2('from-bob')]);
		const albums = await repoWithFetch(fetch as jest.Mock).getAlbums();
		expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/albums', '/albums?shared=true']);
		expect(albums.map((a) => a.id)).toEqual(['mine', 'mine-shared-out', 'from-bob']);
	});

	test('keeps the first list when the shared albums cannot be read', async () => {
		const fetch = byUrl([v2('mine')], () => Promise.reject(new Error('HTTP 500')));
		expect((await repoWithFetch(fetch as jest.Mock).getAlbums()).map((a) => a.id)).toEqual(['mine']);
	});

	test('keeps the shared albums already known when a refresh cannot read them', async () => {
		const shared = jest.fn().mockResolvedValueOnce([v2('from-bob')]).mockRejectedValueOnce(new Error('HTTP 500')).mockResolvedValueOnce([]);
		const repo = repoWithFetch(byUrl([v2('mine')], shared) as jest.Mock);
		const refresh = async () => (await repo.getAlbums()).map((a) => a.id);
		expect(await refresh()).toEqual(['mine', 'from-bob']);
		expect(await refresh()).toEqual(['mine', 'from-bob']);
		expect(await refresh()).toEqual(['mine']);
	});

	test('does not wait for the shared albums for ever, and shows them once they are known', async () => {
		jest.useFakeTimers();
		let answer: (albums: unknown[]) => void = () => {};
		const shared = jest.fn(() => new Promise<unknown>((resolve) => (answer = resolve)));
		const repo = repoWithFetch(byUrl([v2('mine')], shared) as jest.Mock);
		const refresh = async () => {
			const albums = repo.getAlbums();
			await jest.advanceTimersByTimeAsync(10 * 1000);
			return (await albums).map((a) => a.id);
		};
		expect(await refresh()).toEqual(['mine']);
		answer([v2('from-bob')]);
		expect(await refresh()).toEqual(['mine', 'from-bob']);
		jest.useRealTimers();
	});

	test('an answer that comes after a later one does not bring back an old list', async () => {
		jest.useFakeTimers();
		const answers: ((albums: unknown[]) => void)[] = [];
		const repo = repoWithFetch(byUrl([v2('mine')], () => new Promise((resolve) => answers.push(resolve))) as jest.Mock);
		const refresh = async (answer?: string[]) => {
			const albums = repo.getAlbums();
			await jest.advanceTimersByTimeAsync(0);
			if (answer) answers[answers.length - 1]!(answer.map(v2));
			await jest.advanceTimersByTimeAsync(10 * 1000);
			return (await albums).map((a) => a.id);
		};
		expect(await refresh()).toEqual(['mine']);
		expect(await refresh(['new'])).toEqual(['mine', 'new']);
		answers[0]!([v2('old')]);
		expect(await refresh()).toEqual(['mine', 'new']);
		jest.useRealTimers();
	});

	test('asks once from Immich v3 on, where the first list has every album', async () => {
		const fetch = byUrl([album('mine'), album('from-bob')], async () => []);
		expect((await repoWithFetch(fetch as jest.Mock).getAlbums()).map((a) => a.id)).toEqual(['mine', 'from-bob']);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	test('a user who owns no album still gets the shared ones', async () => {
		const fetch = byUrl([], async () => [v2('from-bob')]);
		expect((await repoWithFetch(fetch as jest.Mock).getAlbums()).map((a) => a.id)).toEqual(['from-bob']);
	});
});

describe('ImmichRepository.getAlbum', () => {
	const isShared = async (extra: object) => (await repoWithFetch(jest.fn().mockResolvedValue(album('al', extra))).getAlbum('al')).isShared;
	const user = (id: string, role: string) => ({user: {id}, role});

	test('an album is shared once someone other than its owner is in it, a public link does not count', async () => {
		// Immich v1 and v2 leave the owner out of the list.
		expect(await isShared({ownerId: 'u1', albumUsers: [], shared: true, hasSharedLink: true})).toBe(false);
		expect(await isShared({ownerId: 'u1', albumUsers: [user('u2', 'viewer')], shared: true})).toBe(true);
		// Immich v3 and later start with the owner.
		expect(await isShared({albumUsers: [user('u1', 'owner')], shared: true, hasSharedLink: true})).toBe(false);
		expect(await isShared({albumUsers: [user('u1', 'owner'), user('u2', 'editor')], shared: true})).toBe(true);
		expect(await isShared({})).toBe(false);
	});
});

describe('ImmichRepository.getPlaces', () => {
	test('maps /search/cities assets to places sorted by city name', async () => {
		const fetch = jest.fn().mockResolvedValue([
			{id: 'asset-paris', fileCreatedAt: '2026-01-02T00:00:00.000Z', exifInfo: {city: 'Paris', country: 'France'}},
			{id: 'asset-aegina', fileCreatedAt: '2025-01-02T23:00:00.000Z', localDateTime: '2025-01-03T01:00:00.000Z', exifInfo: {city: 'Aegina', country: 'Greece'}},
			{id: 'asset-no-city', exifInfo: {}},
		]);
		const places = await repoWithFetch(fetch).getPlaces();
		expect(fetch).toHaveBeenCalledWith('/search/cities');
		expect(places).toEqual([
			{city: 'Aegina', country: 'Greece', thumbnailAssetId: 'asset-aegina', photoDate: '2025-01-03T01:00:00.000Z'},
			{city: 'Paris', country: 'France', thumbnailAssetId: 'asset-paris', photoDate: '2026-01-02T00:00:00.000Z'},
		]);
	});

	test('returns empty list on non-array response', async () => {
		const fetch = jest.fn().mockResolvedValue({error: 'unexpected'});
		await expect(repoWithFetch(fetch).getPlaces()).resolves.toEqual([]);
	});
});

describe('ImmichRepository.searchByCity', () => {
	test('walks metadata search pages until nextPage is null', async () => {
		const item = (id: string) => ({id, type: 'IMAGE', fileCreatedAt: '2026-03-01T00:00:00.000Z', duration: null, width: 2, height: 1});
		const fetch = jest
			.fn()
			.mockResolvedValueOnce({assets: {items: [item('a')], nextPage: '2'}})
			.mockResolvedValueOnce({assets: {items: [item('b')], nextPage: null}});
		const assets = await repoWithFetch(fetch).searchByCity('Paris');
		expect(assets.map((a) => a.id)).toEqual(['a', 'b']);
		expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({city: 'Paris', page: 2, size: 1000, visibility: 'timeline'});
	});

	test('POSTs a city metadata search and maps items to timeline assets', async () => {
		const fetch = jest.fn().mockResolvedValue({
			assets: {
				items: [
					{id: 'a1', type: 'IMAGE', fileCreatedAt: '2025-09-19T11:18:30.838Z', duration: null, width: 200, height: 100},
					{id: 'a2', type: 'VIDEO', fileCreatedAt: '2025-09-19T11:20:00.000Z', duration: 4000, exifInfo: {exifImageWidth: 100, exifImageHeight: 200}},
					{id: 'a3', type: 'VIDEO', fileCreatedAt: '2025-09-19T11:21:00.000Z', duration: 2000, visibility: 'hidden'},
				],
			},
		});
		const assets = await repoWithFetch(fetch).searchByCity('Paris');
		expect(fetch).toHaveBeenCalledWith('/search/metadata', {
			method: 'POST',
			body: JSON.stringify({city: 'Paris', page: 1, size: 1000, visibility: 'timeline'}),
		});
		expect(assets).toEqual([
			{id: 'a1', type: 'IMAGE', ratio: 2, localDateTime: '2025-09-19T11:18:30.838Z', durationSeconds: null},
			{id: 'a2', type: 'VIDEO', ratio: 0.5, localDateTime: '2025-09-19T11:20:00.000Z', durationSeconds: 4},
		]);
	});
});

describe('ImmichRepository.getVideos', () => {
	test('asks for the videos of the library, archived ones left out', async () => {
		const fetch = jest.fn().mockResolvedValue({assets: {items: [{id: 'v', type: 'VIDEO', fileCreatedAt: '2026-03-01T00:00:00.000Z', duration: 4000}], nextPage: null}});
		expect(await repoWithFetch(fetch).getVideos()).toMatchObject([{id: 'v', type: 'VIDEO', durationSeconds: 4}]);
		expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({type: 'VIDEO', page: 1, size: 1000, visibility: 'timeline'});
	});
});

describe('ImmichRepository.searchSmart', () => {
	test('leaves archived photos out, which Immich v3 and later return by default', async () => {
		const fetch = jest.fn().mockResolvedValue({assets: {items: []}});
		await repoWithFetch(fetch).searchSmart('beach');
		expect(fetch.mock.calls[0][0]).toBe('/search/smart');
		expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({query: 'beach', size: 500, visibility: 'timeline'});
	});
});

describe('ImmichRepository.searchRandomImages', () => {
	test('turns the images drawn into timeline assets', async () => {
		const fetch = jest.fn().mockResolvedValue([{id: 'r1', type: 'IMAGE', fileCreatedAt: '2026-03-01T00:00:00.000Z', duration: null, width: 3, height: 2}]);
		expect(await repoWithFetch(fetch).searchRandomImages(MAIN_TIMELINE, 50)).toEqual([
			{id: 'r1', type: 'IMAGE', ratio: 1.5, localDateTime: '2026-03-01T00:00:00.000Z', durationSeconds: null},
		]);
	});
});

describe('ImmichRepository image URLs', () => {
	test('request the edited rendition so Immich v3 crops/rotations show on the TV', () => {
		const repo = new ImmichRepository(new APIClient(apiKeyConfig));
		expect(repo.thumbnailUrl('a1')).toBe(
			'https://immich.example.com/api/assets/a1/thumbnail?size=thumbnail&edited=true&apiKey=test-api-key',
		);
		expect(repo.previewUrl('a1')).toBe(
			'https://immich.example.com/api/assets/a1/thumbnail?size=preview&edited=true&apiKey=test-api-key',
		);
	});
});

describe('ImmichRepository.videoPlaybackUrl', () => {
	test('returns Immich /video/playback URL with apiKey query param (API_KEY auth)', () => {
		const repo = new ImmichRepository(new APIClient(apiKeyConfig));
		expect(repo.videoPlaybackUrl('asset-id-42')).toBe(
			'https://immich.example.com/api/assets/asset-id-42/video/playback?apiKey=test-api-key',
		);
	});

	test('returns Immich /video/playback URL with sessionKey query param (USER_CREDENTIALS auth)', () => {
		const repo = new ImmichRepository(new APIClient(userCredentialsConfig));
		expect(repo.videoPlaybackUrl('asset-id-42')).toBe(
			'https://immich.example.com/api/assets/asset-id-42/video/playback?sessionKey=test-session-token',
		);
	});
});
