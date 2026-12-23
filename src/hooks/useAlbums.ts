import {REFRESH_INTERVAL_MS, REFRESH_ON_RETURN, useRepositoryQuery} from './queryConfig';

export const useAlbums = ({poll}: {poll: boolean}) =>
	useRepositoryQuery(['albums'], (r) => r.getAlbums(), {...REFRESH_ON_RETURN, refetchInterval: poll && REFRESH_INTERVAL_MS});
