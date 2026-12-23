import {REFRESH_INTERVAL_MS, REFRESH_ON_RETURN, useLastFailure, useRepositoryQuery} from './queryConfig';

export const useAlbums = ({poll}: {poll: boolean}) => {
	const query = useRepositoryQuery(['albums'], (r) => r.getAlbums(), {...REFRESH_ON_RETURN, refetchInterval: poll && REFRESH_INTERVAL_MS});
	return {data: query.data, refetch: query.refetch, ...useLastFailure(query)};
};
