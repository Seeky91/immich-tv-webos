import {useRepositoryQuery} from './queryConfig';

const POLL_INTERVAL_MS = 2 * 60 * 1000;

// Albums change outside the app, which gets no push updates: refetch each time the list comes
// back on screen, and poll while it stays there.
export const useAlbums = ({poll}: {poll: boolean}) =>
	useRepositoryQuery(['albums'], (r) => r.getAlbums(), {
		refetchOnMount: 'always',
		refetchOnWindowFocus: 'always',
		refetchInterval: poll && POLL_INTERVAL_MS,
	});
