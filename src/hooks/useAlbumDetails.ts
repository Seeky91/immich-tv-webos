import {REFRESH_ON_RETURN, useLastFailure, useRepositoryQuery} from './queryConfig';

export const useAlbumDetails = (albumId: string) => useLastFailure(useRepositoryQuery(['album', albumId], (r) => r.getAlbum(albumId), REFRESH_ON_RETURN));
