import {useRepositoryQuery} from './queryConfig';

/** False until the server has said so. */
export const useCanOrderByDateAdded = (): boolean =>
	useRepositoryQuery(['can-order-by-date-added'], (r) => r.canOrderByDateAdded(), {staleTime: Infinity, refetchOnMount: true}).data ?? false;
