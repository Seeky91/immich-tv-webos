type AssetType = 'IMAGE' | 'VIDEO';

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
// the partners' own.
export type RandomScope = Exclude<TimelineScope, {kind: 'favorites'} | {kind: 'archive'}>;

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
