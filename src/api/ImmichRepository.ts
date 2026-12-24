import {APIError, unexpectedAnswer, type APIClient} from './client';
import type {AuthenticatedUser, ColumnarAssetResponse, ImmichAlbum, ImmichAlbumDetails, ImmichAsset, PeopleResponse, ServerVersion} from './types';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {MAIN_TIMELINE, type Album, type AlbumDetails, type Person, type Place, type RandomScope, type TimelineAsset, type TimelineBucket, type TimelineScope} from '../domain/types';
import {toDurationSeconds} from '../utils/FormattingService';

interface ImmichSearchResponse {
	assets: {items: ImmichAsset[]; nextPage?: string | null};
}

const PEOPLE_PAGE_SIZE = 500;
// Far beyond any library: only there so that a server that always promises more is not asked for ever.
const PEOPLE_MAX_PAGES = 40;
const SEARCH_PAGE_SIZE = 500;
// Pages are fetched sequentially and laid out in one go (neither cities nor videos have a timeline scope): keep it TV-sized.
const METADATA_SEARCH_PAGE_SIZE = 1000;
const METADATA_SEARCH_MAX_PAGES = 3;
/** The most photos or videos a search by city or by type brings back. */
export const METADATA_SEARCH_LIMIT = METADATA_SEARCH_PAGE_SIZE * METADATA_SEARCH_MAX_PAGES;
// How long the albums already received wait for the shared ones.
const SHARED_ALBUMS_WAIT_MS = 10 * 1000;

// Matches the official web client's main timeline: without visibility=timeline the server
// defaults to ('archive','timeline') and archived assets leak in.
const libraryParams = (withPartners: boolean): string => `visibility=timeline${withPartners ? '&withPartners=true' : ''}&withStacked=true`;

function timelineScopeParams(scope: TimelineScope): string {
	switch (scope.kind) {
		case 'main':
			return libraryParams(scope.withPartners);
		case 'album':
			// Unfiltered like the web client: archived assets stay visible inside albums.
			return `albumId=${scope.albumId}&order=${scope.order}`;
		case 'person':
			// From v3 on, the list of people counts the faces on the photos of partners too: without these, the page of
			// someone seen nowhere else would be empty.
			return `personId=${scope.personId}&visibility=timeline&withPartners=true`;
		// These two like the web client, which leaves partners out: the server refuses them here. A favorite
		// that is archived stays a favorite.
		case 'favorites':
			return 'isFavorite=true&withStacked=true';
		case 'archive':
			return 'visibility=archive&withStacked=true';
		case 'recent':
			return `${libraryParams(scope.withPartners)}&orderBy=createdAt`;
	}
}

// Same visibility rules as timelineScopeParams.
function randomScopeFilter(scope: RandomScope): object {
	switch (scope.kind) {
		case 'main':
		case 'recent':
			return {visibility: 'timeline'};
		case 'album':
			return {albumIds: [scope.albumId]};
		case 'person':
			return {visibility: 'timeline', personIds: [scope.personId]};
	}
}

const pad2 = (n: number): string => (n < 10 ? '0' + n : '' + n);
const pad3 = (n: number): string => (n < 10 ? '00' + n : n < 100 ? '0' + n : '' + n);

// ISO-8601 UTC string, byte-identical to Date.toISOString for years 0000–9999. Hand-formatted via
// getUTC* (not toISOString) because this runs per asset on every month load and the timeline only
// reads it back as YYYY-MM / YYYY-MM-DD — skipping sub-second formatting drops ~27%/asset.
function utcMillisToIso(ms: number): string {
	const d = new Date(ms);
	return (
		String(d.getUTCFullYear()).padStart(4, '0') +
		'-' + pad2(d.getUTCMonth() + 1) +
		'-' + pad2(d.getUTCDate()) +
		'T' + pad2(d.getUTCHours()) +
		':' + pad2(d.getUTCMinutes()) +
		':' + pad2(d.getUTCSeconds()) +
		'.' + pad3(d.getUTCMilliseconds()) + 'Z'
	);
}

// Immich v3 omits the zone on UTC timestamps, which Date would parse as TV-local time.
function parseUtcMillis(iso: string): number {
	const zoned = iso.endsWith('Z') || iso.indexOf('+', 19) >= 0 || iso.indexOf('-', 19) >= 0;
	return new Date(zoned ? iso : iso + 'Z').getTime();
}

// The server buckets months on localDateTime but its columnar payload only carries UTC
// fileCreatedAt (+ localOffsetHours on recent servers, localDateTime array on older ones).
function columnarLocalDateTime(columnar: ColumnarAssetResponse, i: number): string {
	const fileCreatedAt = columnar.fileCreatedAt[i]!;
	const offsetHours = columnar.localOffsetHours?.[i];
	if (typeof offsetHours === 'number') {
		return utcMillisToIso(parseUtcMillis(fileCreatedAt) + offsetHours * 3600 * 1000);
	}
	return columnar.localDateTime?.[i] ?? fileCreatedAt;
}

// Immich's bucket timeline returns assets column-wise (parallel arrays).
function transformColumnarResponse(columnar: ColumnarAssetResponse, scope: TimelineScope, userId?: string): TimelineAsset[] {
	const len = columnar.id.length;
	const ratios = columnar.ratio?.length === len ? columnar.ratio : null;
	const owners = scope.kind === 'main' && scope.withPartners && userId ? columnar.ownerId : null;
	return columnar.id.map((id, i) => ({
		id,
		type: columnar.isImage[i]! ? 'IMAGE' : 'VIDEO',
		ratio: ratios ? ratios[i]! : 1,
		localDateTime: columnarLocalDateTime(columnar, i),
		...(scope.kind === 'recent' && {addedAt: columnar.createdAt?.[i]}),
		durationSeconds: toDurationSeconds(columnar.duration[i]),
		city: columnar.city?.[i],
		country: columnar.country?.[i],
		isThumbnailPending: columnar.thumbhash?.[i] === null,
		isPartners: (!!owners && owners[i] !== userId) || undefined,
	}));
}

export class ImmichRepository implements PhotoRepository {
	private client: APIClient;
	// As last listed by an Immich older than v3.
	private sharedAlbums: ImmichAlbum[] = [];
	// Requests for them: how many were sent, and which one the list comes from.
	private sharedAlbumsSent = 0;
	private sharedAlbumsFrom = 0;

	/** `userId`: tells the photos of the user from those of partners. */
	constructor(client: APIClient, private readonly userId?: string) {
		this.client = client;
	}

	public close(): void {
		this.client.close();
	}

	private mapAlbum(a: ImmichAlbum): Album {
		return {
			id: a.id,
			albumName: a.albumName,
			description: a.description,
			albumThumbnailAssetId: a.albumThumbnailAssetId,
			assetCount: a.assetCount,
			createdAt: a.createdAt,
			startDate: a.startDate,
			endDate: a.endDate,
		};
	}

	public async getBuckets(scope: TimelineScope = MAIN_TIMELINE, signal?: AbortSignal): Promise<TimelineBucket[]> {
		const buckets = await this.client.fetch<TimelineBucket[]>(`/timeline/buckets?${timelineScopeParams(scope)}`, {signal});
		if (!Array.isArray(buckets)) throw unexpectedAnswer('No timeline index in the answer');
		return buckets;
	}

	public async getBucketAssets(timeBucket: string, scope: TimelineScope = MAIN_TIMELINE, signal?: AbortSignal): Promise<TimelineAsset[]> {
		const columnar = await this.client.fetch<ColumnarAssetResponse>(
			`/timeline/bucket?timeBucket=${timeBucket}&${timelineScopeParams(scope)}`,
			{signal}
		);
		if (!Array.isArray(columnar.id)) throw unexpectedAnswer('No photos in the answer');
		return transformColumnarResponse(columnar, scope, this.userId);
	}

	// An older server ignores the order asked for, without a word. Its version is public: no key is refused.
	public async canOrderByDateAdded(): Promise<boolean> {
		const {major} = await this.client.fetch<ServerVersion>('/server/version');
		return major >= 3;
	}

	public async getAlbums(): Promise<Album[]> {
		const albums = await this.client.fetch<ImmichAlbum[]>('/albums');
		return [...albums, ...(await this.sharedAlbumsMissingFrom(albums))].map((a) => this.mapAlbum(a));
	}

	// Before Immich v3, /albums only lists the albums the user owns, each with an ownerId. From v3 on
	// it lists them all, without that field. An empty list says nothing of the version: ask anyway
	// (newer servers ignore the parameter). A failed or late answer leaves the shared albums as they
	// were known: a late one still counts for the next refresh.
	private async sharedAlbumsMissingFrom(albums: ImmichAlbum[]): Promise<ImmichAlbum[]> {
		if (albums[0] && albums[0].ownerId === undefined) return [];
		const request = ++this.sharedAlbumsSent;
		const answer = this.client
			.fetch<ImmichAlbum[]>('/albums?shared=true')
			.then((shared) => {
				if (!Array.isArray(shared) || request < this.sharedAlbumsFrom) return;
				this.sharedAlbums = shared;
				this.sharedAlbumsFrom = request;
			})
			.catch(() => {});
		await Promise.race([answer, new Promise((resolve) => setTimeout(resolve, SHARED_ALBUMS_WAIT_MS))]);
		const listed = new Set(albums.map((a) => a.id));
		return this.sharedAlbums.filter((a) => !listed.has(a.id));
	}

	// Assets load through the album-scoped timeline; withoutAssets stops pre-v3 servers embedding them.
	public async getAlbum(albumId: string): Promise<AlbumDetails> {
		const details = await this.client.fetch<ImmichAlbumDetails>(`/albums/${albumId}?withoutAssets=true`);
		return {
			...this.mapAlbum(details),
			order: details.order ?? 'desc',
			isShared: (details.albumUsers?.length ?? 0) > (details.ownerId === undefined ? 1 : 0),
		};
	}

	private assetFromImmichAsset(a: ImmichAsset): TimelineAsset {
		const w = a.exifInfo?.exifImageWidth ?? a.width;
		const h = a.exifInfo?.exifImageHeight ?? a.height;
		return {
			id: a.id,
			type: a.type === 'VIDEO' ? 'VIDEO' : 'IMAGE',
			ratio: w && h ? w / h : 1,
			localDateTime: a.localDateTime ?? a.fileCreatedAt,
			durationSeconds: toDurationSeconds(a.duration),
			city: a.exifInfo?.city,
			country: a.exifInfo?.country,
		};
	}

	public async getPeople({all, signal}: {all: boolean; signal?: AbortSignal} = {all: false}): Promise<Person[]> {
		const people = new Map<string, Person>();
		for (let page = 1; page <= (all ? PEOPLE_MAX_PAGES : 1); page++) {
			const response = await this.client.fetch<PeopleResponse>(`/people?page=${page}&size=${PEOPLE_PAGE_SIZE}`, {signal});
			// Someone named between two pages can be on both.
			for (const {id, name, isHidden} of response.people) {
				if (!isHidden) people.set(id, {id, name: name.trim()});
			}
			if (!response.hasNextPage) break;
			// Chromium 53 cannot interrupt a request, but the next one would start.
			if (signal?.aborted) throw new APIError('Nobody waits for this list any more');
		}
		return Array.from(people.values());
	}

	public async getPlaces(): Promise<Place[]> {
		// One representative asset per city, exifInfo populated on every server version
		const assets = await this.client.fetch<ImmichAsset[]>('/search/cities');
		if (!Array.isArray(assets)) return [];
		return assets
			.flatMap((a) => {
				const city = a.exifInfo?.city;
				if (!city) return [];
				return [{city, country: a.exifInfo?.country ?? null, thumbnailAssetId: a.id, photoDate: a.localDateTime ?? a.fileCreatedAt}];
			})
			.sort((a, b) => a.city.localeCompare(b.city));
	}

	// Archived photos stay out of both searches, as in the web client: Immich v3 and later return them
	// unless a visibility is given.
	public async searchSmart(query: string): Promise<TimelineAsset[]> {
		const response = await this.client.fetch<ImmichSearchResponse>('/search/smart', {
			method: 'POST',
			body: JSON.stringify({query, size: SEARCH_PAGE_SIZE, visibility: 'timeline'}),
		});
		return this.searchItemsToAssets(response);
	}

	public searchByCity(city: string): Promise<TimelineAsset[]> {
		return this.searchMetadata({city});
	}

	public getVideos(): Promise<TimelineAsset[]> {
		return this.searchMetadata({type: 'VIDEO'});
	}

	private async searchMetadata(filter: {city: string} | {type: 'VIDEO'}): Promise<TimelineAsset[]> {
		const assets: TimelineAsset[] = [];
		let page: string | null | undefined = '1';
		for (let i = 0; page && i < METADATA_SEARCH_MAX_PAGES; i++) {
			const response: ImmichSearchResponse = await this.client.fetch<ImmichSearchResponse>('/search/metadata', {
				method: 'POST',
				body: JSON.stringify({...filter, page: Number(page), size: METADATA_SEARCH_PAGE_SIZE, visibility: 'timeline'}),
			});
			assets.push(...this.searchItemsToAssets(response));
			page = response.assets?.nextPage;
		}
		return assets;
	}

	public async searchRandomImages(scope: RandomScope, size: number): Promise<TimelineAsset[]> {
		const items = await this.client.fetch<ImmichAsset[]>('/search/random', {
			method: 'POST',
			body: JSON.stringify({...randomScopeFilter(scope), type: 'IMAGE', size}),
		});
		return this.visibleAssets(items, scope.kind === 'recent');
	}

	private searchItemsToAssets(response: ImmichSearchResponse): TimelineAsset[] {
		return this.visibleAssets(response.assets?.items);
	}

	private visibleAssets(items: ImmichAsset[] | undefined, isOrderedByDateAdded = false): TimelineAsset[] {
		if (!Array.isArray(items)) return [];
		return items
			// Search returns hidden assets (live-photo companion videos) whose thumbnails 404
			.filter((a) => a.visibility !== 'hidden' && a.visibility !== 'locked')
			.map((a) => ({...this.assetFromImmichAsset(a), ...(isOrderedByDateAdded && {addedAt: a.createdAt})}));
	}

	// Open to everyone: an API key needs no permission for it.
	public async getServerVersion(): Promise<string> {
		const {major, minor, patch} = await this.client.fetch<{major?: number; minor?: number; patch?: number}>('/server/version');
		if (typeof major !== 'number') throw unexpectedAnswer('No version in the answer');
		return `${major}.${minor}.${patch}`;
	}

	public thumbnailUrl(assetId: string): string {
		return this.client.getThumbnailUrl(assetId, 'thumbnail');
	}

	public previewUrl(assetId: string): string {
		return this.client.getThumbnailUrl(assetId, 'preview');
	}

	public videoPlaybackUrl(assetId: string): string {
		return this.client.getVideoPlaybackUrl(assetId);
	}

	public faceUrl(personId: string): string {
		return this.client.getFaceThumbnailUrl(personId);
	}
}

// The user a session or a key belongs to; null when the server refuses it.
export async function validateAuth(client: APIClient): Promise<AuthenticatedUser | null> {
	try {
		return await fetchCurrentUser(client);
	} catch (error) {
		if (error instanceof APIError && error.status === 401) return null;
		throw error;
	}
}

export async function fetchCurrentUser(client: APIClient): Promise<AuthenticatedUser> {
	const user = await client.fetch<AuthenticatedUser | null>('/users/me');
	return {id: user?.id, email: user?.email};
}
