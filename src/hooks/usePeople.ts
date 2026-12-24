import {useMemo} from 'react';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useRepository} from '../domain/RepositoryContext';
import {namedOrAll} from '../domain/people';
import type {Person} from '../domain/types';
import {withDeadline} from '../utils/deadline';
import {ASSETS_QUERY_CONFIG, CHECK_DEADLINE_MS, REFRESH_INTERVAL_MS, useLastFailure, useLiveRepositoryQuery} from './queryConfig';
import {useIsOnScreen} from './useIsOnScreen';

const FIRST_PEOPLE_KEY = ['people'];
const ALL_PEOPLE_KEY = ['people', 'all'];
/** The server gives no more at a time: a longer list takes one request after another. */
const LONG_LIST = 500;

/** The first people of the library, those with a name before the others. */
export const usePeople = () => useLiveRepositoryQuery(FIRST_PEOPLE_KEY, (r) => r.getPeople());

/**
 * Everyone. The first ones show while the others are on their way, and for as long as these don't come: `error` says so.
 * A long list is not read again at every return, and its reading stops when the page is left, or while it is not needed.
 */
export const useAllPeople = (isNeeded = true) => {
	const repository = useRepository();
	const queryClient = useQueryClient();
	const known = queryClient.getQueryData<Person[]>(ALL_PEOPLE_KEY);
	const isLong = !!known && known.length > LONG_LIST;
	const all = useLastFailure(
		useQuery({
			...ASSETS_QUERY_CONFIG,
			queryKey: ALL_PEOPLE_KEY,
			queryFn: ({signal: isLeft}) => {
				const read = (signal: AbortSignal) => repository.getPeople({all: true, signal});
				return known ? withDeadline(CHECK_DEADLINE_MS, read, isLeft) : read(isLeft);
			},
			enabled: useIsOnScreen() && isNeeded,
			refetchOnMount: true,
			refetchOnWindowFocus: true,
			staleTime: isLong ? ASSETS_QUERY_CONFIG.staleTime : 0,
			refetchInterval: isLong ? ASSETS_QUERY_CONFIG.staleTime : REFRESH_INTERVAL_MS,
		})
	);
	const first = queryClient.getQueryData<Person[]>(FIRST_PEOPLE_KEY);
	return {...all, data: all.data ?? first, isLoading: all.isLoading && !first};
};

/**
 * Those of a short list (see namedOrAll). The server gives favorites, then those with a name, then the others: most often,
 * the first people end with one of the last kind, and hold all those of the list.
 */
export const useNamedPeople = () => {
	const first = usePeople();
	const isCutShort = !!first.data?.length && namedOrAll(first.data).includes(first.data[first.data.length - 1]!);
	const all = useAllPeople(isCutShort);
	const {data, ...state} = isCutShort ? all : first;
	return {...state, data: useMemo(() => data && namedOrAll(data), [data])};
};
