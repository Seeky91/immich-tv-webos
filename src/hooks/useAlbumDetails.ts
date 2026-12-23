import {REFRESH_ON_RETURN, useRepositoryQuery} from './queryConfig';

export const useAlbumDetails = (albumId: string) =>
	useRepositoryQuery(['album', albumId], (r) => r.getAlbum(albumId), REFRESH_ON_RETURN);
