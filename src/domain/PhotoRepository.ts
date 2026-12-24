import type {Album, AlbumDetails, AssetDetails, Person, PhotoSearch, Place, RandomScope, SearchResults, TimelineAsset, TimelineBucket, TimelineScope} from './types';

export interface PhotoRepository {
	/** The account is left: nothing more is asked in its name. */
	close(): void;

	getBuckets(scope?: TimelineScope, signal?: AbortSignal): Promise<TimelineBucket[]>;
	/** Whether the server can order a timeline by date added (the 'recent' scope). */
	canOrderByDateAdded(): Promise<boolean>;
	getBucketAssets(timeBucket: string, scope?: TimelineScope, signal?: AbortSignal): Promise<TimelineAsset[]>;

	getAssetDetails(assetId: string, signal?: AbortSignal): Promise<AssetDetails>;

	getAlbums(): Promise<Album[]>;
	/** Those a photo or a video is in, shared ones included. */
	getAlbumsOf(assetId: string, signal?: AbortSignal): Promise<Album[]>;
	getAlbum(albumId: string): Promise<AlbumDetails>;

	/** The first ones only, or everyone. Those with a name come before the others. */
	getPeople(options?: {all: boolean; signal?: AbortSignal}): Promise<Person[]>;

	getPlaces(): Promise<Place[]>;

	/** Never archived photos, nor those in the trash. */
	search(search: PhotoSearch, signal?: AbortSignal): Promise<SearchResults>;
	/** Whether the server looks for photos from a description: its owner can turn that off. */
	canSearchByText(): Promise<boolean>;
	searchRandomImages(scope: RandomScope, size: number, signal?: AbortSignal): Promise<TimelineAsset[]>;

	/** "3.4.3" */
	getServerVersion(): Promise<string>;

	thumbnailUrl(assetId: string): string;
	previewUrl(assetId: string): string;
	videoPlaybackUrl(assetId: string): string;
	faceUrl(personId: string): string;
}
