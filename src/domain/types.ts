type AssetType = 'IMAGE' | 'VIDEO';

export interface TimelineAsset {
	id: string;
	type: AssetType;
	ratio: number;
	// Local wall-clock time; day grouping must use it to match the server's month buckets,
	// which are cut on localDateTime, not UTC.
	localDateTime: string;
	durationSeconds: number | null;
	city?: string | null;
	country?: string | null;
	// Just sent to the server, which has not made its thumbnail yet.
	isThumbnailPending?: boolean;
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
	| {kind: 'main'}
	| {kind: 'album'; albumId: string; order: AssetOrder; isShared: boolean}
	| {kind: 'person'; personId: string};

export const MAIN_TIMELINE: TimelineScope = {kind: 'main'};

export interface Place {
	city: string;
	country: string | null;
	thumbnailAssetId: string;
}

export interface Person {
	id: string;
	name: string;
	assetCount: number;
}
