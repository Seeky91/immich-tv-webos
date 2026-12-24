import {APIError, unexpectedAnswer, type APIClient} from './client';
import type {AuthenticatedUser, ColumnarAssetResponse, ImmichAlbum, ImmichAlbumDetails, ImmichAsset, PeopleResponse, ServerVersion} from './types';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {newestFirst} from '../domain/transforms';
import {MAIN_TIMELINE, type Album, type AlbumDetails, type AssetDetails, type Person, type PhotoSearch, type Place, type RandomScope, type SearchResults, type TimelineAsset, type TimelineBucket, type TimelineScope} from '../domain/types';
import {toDurationSeconds} from '../utils/FormattingService';

interface ImmichSearchResponse {
	assets: {items: ImmichAsset[]; nextPage?: string | null};
}

const PEOPLE_PAGE_SIZE = 500;
// Far beyond any library: only there so that a server that always promises more is not asked for ever.
const PEOPLE_MAX_PAGES = 40;
// The server puts all the photos in order, down to those that have nothing to do with the description.
const SMART_SEARCH_SIZE = 500;
// Pages are fetched sequentially and laid out in one go (neither cities nor videos have a timeline scope): keep it TV-sized.
const METADATA_SEARCH_PAGE_SIZE = 1000;
const METADATA_SEARCH_MAX_PAGES = 3;
const HOUR_MS = 60 * 60 * 1000;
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
	}
}

type OneCountrySearch = Omit<PhotoSearch, 'countries'> & {country?: string};

// Archived photos stay out, as in the web client: Immich v3 and later return them unless a visibility is given.
function searchFilter({personId, city, country, taken, type}: OneCountrySearch): object {
	return {visibility: 'timeline', city, country, type, personIds: personId && [personId], ...(taken && takenBetween(taken))};
}

// The server compares the time in UTC, and months go by the time where the photo was taken: up to 14 hours ahead, or 12
// behind. What comes in on top of the month or the year is left out on arrival.
function takenBetween(taken: string): {takenAfter: string; takenBefore: string} {
	const [year, month] = taken.split('-').map(Number) as [number, number?];
	const start = Date.UTC(year, month ? month - 1 : 0);
	const end = month ? Date.UTC(year, month) : Date.UTC(year + 1, 0);
	return {takenAfter: utcMillisToIso(start - 14 * HOUR_MS), takenBefore: utcMillisToIso(end + 12 * HOUR_MS)};
}

// Each answer goes from the closest photo to the furthest, without saying how close they are.
function inTurns(answers: SearchResults[]): TimelineAsset[] {
	if (answers.length === 1) return answers[0]!.assets;
	const longest = Math.max(...answers.map(({assets}) => assets.length));
	return Array.from({length: longest}, (_, rank) => answers.flatMap(({assets}) => assets[rank] ?? [])).flat();
}

function inOrderOfDate(answers: SearchResults[]): TimelineAsset[] {
	if (answers.length === 1) return answers[0]!.assets;
	return answers.flatMap(({assets}) => assets).sort(newestFirst);
}

// A photo added between two pages pushes the last one of the first into the second.
function withoutTwins(assets: TimelineAsset[]): TimelineAsset[] {
	const seen = new Set<string>();
	return assets.filter(({id}) => !seen.has(id) && seen.add(id));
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

const known = (text: string | null | undefined): string | null => text?.trim() || null;

// The model often repeats the make: "SONY" and "SONY ILCE-7M3", "NIKON CORPORATION" and "NIKON D750".
function cameraName(make: string | null, model: string | null): string | null {
	if (!make || !model) return model ?? make;
	const [brand] = make.split(' ');
	return model.toLowerCase().startsWith(brand!.toLowerCase()) ? model : `${make} ${model}`;
}

// A quarter turn, one way or the other, mirrored or not. By their number in Exif, or by the angle.
const QUARTER_TURNS = new Set(['5', '6', '7', '8', '90', '-90', '270']);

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

	public async getAssetDetails(assetId: string, signal?: AbortSignal): Promise<AssetDetails> {
		const asset = await this.client.fetch<ImmichAsset>(`/assets/${assetId}`, {signal});
		const [exif, people] = [asset.exifInfo ?? {}, asset.people ?? []];
		const isTurned = QUARTER_TURNS.has(exif.orientation ?? '');
		const [fileWidth, fileHeight] = [exif.exifImageWidth ?? null, exif.exifImageHeight ?? null];
		return {
			description: known(exif.description),
			utcOffset: exif.timeZone && asset.localDateTime ? Math.round((parseUtcMillis(asset.localDateTime) - parseUtcMillis(asset.fileCreatedAt)) / 60000) : null,
			city: known(exif.city),
			state: known(exif.state),
			country: known(exif.country),
			camera: cameraName(known(exif.make), known(exif.model)),
			lens: known(exif.lensModel),
			fNumber: exif.fNumber ?? null,
			exposureTime: known(exif.exposureTime),
			iso: exif.iso ?? null,
			focalLength: exif.focalLength ?? null,
			fileName: known(asset.originalFileName),
			width: isTurned ? fileHeight : fileWidth,
			height: isTurned ? fileWidth : fileHeight,
			fileSize: exif.fileSizeInByte ?? null,
			people: people.filter(({name, isHidden}) => name.trim() && !isHidden).map(({id, name}) => ({id, name: name.trim()})),
		};
	}

	public async getAlbumsOf(assetId: string, signal?: AbortSignal): Promise<Album[]> {
		const albums = await this.client.fetch<ImmichAlbum[]>(`/albums?assetId=${assetId}`, {signal});
		return Array.isArray(albums) ? albums.map((a) => this.mapAlbum(a)) : [];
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

	public async search({countries, ...search}: PhotoSearch, signal?: AbortSignal): Promise<SearchResults> {
		// The server takes one name at a time, up to v3.2.
		const answers = await Promise.all(
			(countries ?? [undefined]).map((country) => (search.text ? this.searchSmart({...search, country}, signal) : this.searchMetadata({...search, country}, signal)))
		);
		return {assets: withoutTwins(search.text ? inTurns(answers) : inOrderOfDate(answers)), hasMore: answers.some(({hasMore}) => hasMore)};
	}

	private async searchSmart({text, ...search}: OneCountrySearch, signal?: AbortSignal): Promise<SearchResults> {
		const {assets} = await this.client.fetch<ImmichSearchResponse>('/search/smart', {
			method: 'POST',
			body: JSON.stringify({query: text, ...searchFilter(search), size: SMART_SEARCH_SIZE}),
			signal,
		});
		return {assets: this.foundAssets(assets?.items, search), hasMore: !!assets?.nextPage};
	}

	private async searchMetadata(search: OneCountrySearch, signal?: AbortSignal): Promise<SearchResults> {
		const found: TimelineAsset[] = [];
		let page: string | null | undefined = '1';
		for (let i = 0; page && i < METADATA_SEARCH_MAX_PAGES; i++) {
			const {assets}: ImmichSearchResponse = await this.client.fetch<ImmichSearchResponse>('/search/metadata', {
				method: 'POST',
				body: JSON.stringify({...searchFilter(search), page: Number(page), size: METADATA_SEARCH_PAGE_SIZE}),
				signal,
			});
			found.push(...this.foundAssets(assets?.items, search));
			page = assets?.nextPage;
		}
		return {assets: found, hasMore: !!page};
	}

	private foundAssets(items: ImmichAsset[] | undefined, {taken = ''}: OneCountrySearch): TimelineAsset[] {
		return this.visibleAssets(items).filter(({localDateTime}) => localDateTime.startsWith(taken));
	}

	// Open to everyone, like the version. An answer without it is one that says nothing against it.
	public async canSearchByText(): Promise<boolean> {
		const {smartSearch} = await this.client.fetch<{smartSearch?: boolean}>('/server/features');
		return smartSearch !== false;
	}

	public async searchRandomImages(scope: RandomScope, size: number): Promise<TimelineAsset[]> {
		const items = await this.client.fetch<ImmichAsset[]>('/search/random', {
			method: 'POST',
			body: JSON.stringify({...randomScopeFilter(scope), type: 'IMAGE', size}),
		});
		return this.visibleAssets(items, scope.kind === 'recent');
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
