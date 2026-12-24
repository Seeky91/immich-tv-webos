import type {Album, AlbumDetails, Person, Place, RandomScope, TimelineAsset, TimelineBucket, TimelineScope} from './types';

export interface PhotoRepository {
	/** The account is left: nothing more is asked in its name. */
	close(): void;

	getBuckets(scope?: TimelineScope, signal?: AbortSignal): Promise<TimelineBucket[]>;
	/** Whether the server can order a timeline by date added (the 'recent' scope). */
	canOrderByDateAdded(): Promise<boolean>;
	getBucketAssets(timeBucket: string, scope?: TimelineScope, signal?: AbortSignal): Promise<TimelineAsset[]>;

	getAlbums(): Promise<Album[]>;
	getAlbum(albumId: string): Promise<AlbumDetails>;

	/** The first ones only, or everyone. Those with a name come before the others. */
	getPeople(options?: {all: boolean; signal?: AbortSignal}): Promise<Person[]>;

	getPlaces(): Promise<Place[]>;

	searchSmart(query: string): Promise<TimelineAsset[]>;
	searchByCity(city: string): Promise<TimelineAsset[]>;
	getVideos(): Promise<TimelineAsset[]>;
	searchRandomImages(scope: RandomScope, size: number): Promise<TimelineAsset[]>;

	/** "3.4.3" */
	getServerVersion(): Promise<string>;

	thumbnailUrl(assetId: string): string;
	previewUrl(assetId: string): string;
	videoPlaybackUrl(assetId: string): string;
	faceUrl(personId: string): string;
}
