import {REFRESH_ON_RETURN, useLastFailure, useRepositoryQuery} from './queryConfig';

export const useAlbumDetails = (albumId: string) => {
	const query = useRepositoryQuery(['album', albumId], (r) => r.getAlbum(albumId), REFRESH_ON_RETURN);
	return {data: query.data, ...useLastFailure(query)};
};
