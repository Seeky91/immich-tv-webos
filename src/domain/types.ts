export type AssetType = 'IMAGE' | 'VIDEO';

export interface TimelineAsset {
	id: string;
	type: AssetType;
	ratio: number;
	// Local wall-clock time; day grouping must use it to match the server's month buckets,
	// which are cut on localDateTime, not UTC.
	localDateTime: string;
	// When it was sent to the server, for the timeline ordered by that: its days and its months follow it.
	addedAt?: string;
	durationSeconds: number | null;
	city?: string | null;
	country?: string | null;
	// Just sent to the server, which has not made its thumbnail yet.
	isThumbnailPending?: boolean;
	// Of a partner, in the library that takes theirs in.
	isPartners?: boolean;
}

/** What the server knows of a photo or a video beyond what the grids are given. Null when it doesn't. */
export interface AssetDetails {
	description: string | null;
	/** Between the time shown and UTC, in minutes. Null when the file doesn't say. */
	utcOffset: number | null;
	city: string | null;
	state: string | null;
	country: string | null;
	camera: string | null;
	lens: string | null;
	fNumber: number | null;
	/** In seconds, as a fraction for the short ones: "1/320". */
	exposureTime: string | null;
	iso: number | null;
	/** In millimeters. */
	focalLength: number | null;
	fileName: string | null;
	/** As the photo stands. */
	width: number | null;
	height: number | null;
	/** In bytes. */
	fileSize: number | null;
	/** Those with a name. */
	people: Person[];
}

export interface TimelineBucket {
	timeBucket: string;
	count: number;
}

export interface DayGroup {
	timeBucket: string;
	assets: TimelineAsset[];
	count: number;
}

export interface Album {
	id: string;
	albumName: string;
	description: string;
	albumThumbnailAssetId: string | null;
	assetCount: number;
	createdAt: string;
	// Wall-clock dates of the earliest and latest asset, carried in UTC fields; absent on an empty album.
	startDate?: string;
	endDate?: string;
}

export type AssetOrder = 'asc' | 'desc';

export interface AlbumDetails extends Album {
	order: AssetOrder;
	// With other people, who may have added photos.
	isShared: boolean;
}

// What a timeline shows. Everything that depends on it goes through an exhaustive switch on `kind`
// (cache key, request parameters, random draw), with no default case: a kind left out does not compile.
export type TimelineScope =
	// With or without the photos that partners share with the user.
	| {kind: 'main'; withPartners: boolean}
	| {kind: 'album'; albumId: string; order: AssetOrder; isShared: boolean}
	| {kind: 'person'; personId: string}
	| {kind: 'favorites'}
	| {kind: 'archive'}
	| {kind: 'recent'; withPartners: boolean};

// Those the server draws at random among the right photos: its draw among favorites or archived photos brings in
// the partners' own, and that of a person leaves out shared albums.
export type RandomScope = Exclude<TimelineScope, {kind: 'person'} | {kind: 'favorites'} | {kind: 'archive'}>;

export const MAIN_TIMELINE: Extract<TimelineScope, {kind: 'main'}> = {kind: 'main', withPartners: true};

export interface Place {
	city: string;
	country: string | null;
	thumbnailAssetId: string;
	/** When the photo that stands for it was taken. */
	photoDate: string;
}

export interface Person {
	id: string;
	/** Empty until someone names them in Immich. */
	name: string;
}

/** What to look for among the photos: they match every part of it that is given. */
export interface PhotoSearch {
	/** A description, for the server to compare the photos with. The closest come first; without one, the newest do. */
	text?: string;
	personId?: string;
	city?: string;
	/** All the names the server gives to one country: they changed from one version of Immich to the next. */
	countries?: readonly string[];
	/** 'YYYY' or 'YYYY-MM' */
	taken?: string;
	type?: AssetType;
}

export interface SearchResults {
	assets: TimelineAsset[];
	/** The server has more than those. */
	hasMore: boolean;
}
