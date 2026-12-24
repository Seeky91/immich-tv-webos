import {useEffect, useMemo} from 'react';
import {focusManager, useQuery, useQueryClient} from '@tanstack/react-query';
import {ASSETS_QUERY_CONFIG, CHECK_DEADLINE_MS, REFRESH_INTERVAL_MS, REFRESH_ON_RETURN, useLastFailure, useRepositoryQuery} from './queryConfig';
import {useIsOnScreen} from './useIsOnScreen';
import {APIError} from '../api/client';
import {useRepository} from '../domain/RepositoryContext';
import {groupAssetsByDay} from '../domain/transforms';
import type {DayGroup, PhotoSearch, SearchResults} from '../domain/types';
import {withDeadline} from '../utils/deadline';
import {arrowsAtRest} from '../utils/heldKey';

/** The server gives no more at a time: a longer list takes one request after another. */
const LONG_LIST = 1000;

/** The photos of a page that a search stands for, day by day. Their reading stops when the page is closed. */
export const useSearch = (search: PhotoSearch): {
	groups: DayGroup[];
	hasMore: boolean;
	isLoading: boolean;
	error: unknown;
	refetch: () => Promise<unknown>;
} => {
	const repository = useRepository();
	const queryClient = useQueryClient();
	const queryKey = ['search', search];
	const {data, isLoading, error, refetch} = useQuery({
		...ASSETS_QUERY_CONFIG,
		...REFRESH_ON_RETURN,
		queryKey,
		queryFn: ({signal: isLeft}) => {
			const read = (signal: AbortSignal) => repository.search(search, signal);
			return queryClient.getQueryData(queryKey) ? withDeadline(CHECK_DEADLINE_MS, read, isLeft) : read(isLeft);
		},
	});
	const groups = useMemo(() => (data ? groupAssetsByDay(data.assets) : []), [data]);
	return {groups, hasMore: !!data?.hasMore, isLoading, error, refetch};
};

/**
 * Without the photos that the server no longer finds. What is new waits for the next search: nothing moves to make room for
 * it. In an answer cut short, new photos push out the last ones, which are not gone: those after the last one still in it stay.
 */
export function withoutGone(known: SearchResults, found: SearchResults): SearchResults {
	const left = new Set(found.assets.map(({id}) => id));
	let end = known.assets.length;
	if (found.hasMore) while (end > 0 && !left.has(known.assets[end - 1]!.id)) end--;
	const assets = known.assets.filter(({id}, rank) => rank >= end || left.has(id));
	return assets.length === known.assets.length ? known : {...known, assets};
}

/** Why the server could not go by a description, as far as it tells. */
export function textSearchProblem(error: unknown): 'off' | 'down' | null {
	if (!(error instanceof APIError)) return null;
	if (error.status === 400 && /smart search/i.test(error.detail ?? '')) return 'off';
	// All that Immich says when the service that compares photos with a description does not answer it.
	return error.status === 500 ? 'down' : null;
}

/** True until the server says otherwise. */
export const useCanSearchByText = (): boolean =>
	useRepositoryQuery(['can-search-by-text'], (r) => r.canSearchByText(), {refetchOnMount: true, gcTime: Infinity}).data ?? true;

/**
 * What the user looks for. Each search has a number of its own: the same one made again asks the server again, and
 * nothing that comes in late can take the place of another. A long list is not read again at every return, and less often.
 */
export function useSearchResults(search: PhotoSearch | null, number: number) {
	const repository = useRepository();
	const queryClient = useQueryClient();
	const queryKey = useMemo(() => ['search-results', number], [number]);
	const isLong = (queryClient.getQueryData<SearchResults>(queryKey)?.assets.length ?? 0) > LONG_LIST;
	// A check ends as the user leaves the app: the one due on the way back would otherwise join it, and be content with
	// what the server said before.
	useEffect(
		() =>
			focusManager.subscribe((isInForeground) => {
				if (!isInForeground) void queryClient.cancelQueries({queryKey, predicate: ({state}) => state.data !== undefined});
			}),
		[queryClient, queryKey]
	);
	return useLastFailure(
		useQuery({
			queryKey,
			queryFn: async ({signal}) => {
				const known = queryClient.getQueryData<SearchResults>(queryKey);
				if (!known) return repository.search(search!, signal);
				const found = await withDeadline(CHECK_DEADLINE_MS, (deadline) => repository.search(search!, deadline), signal);
				await arrowsAtRest();
				return withoutGone(known, found);
			},
			...ASSETS_QUERY_CONFIG,
			refetchOnMount: true,
			refetchOnWindowFocus: true,
			retry: (failureCount, error) => !(search?.text && textSearchProblem(error)) && ASSETS_QUERY_CONFIG.retry(failureCount, error),
			enabled: useIsOnScreen() && !!search,
			staleTime: isLong ? ASSETS_QUERY_CONFIG.staleTime : 0,
			gcTime: 0,
			refetchInterval: isLong ? ASSETS_QUERY_CONFIG.staleTime : REFRESH_INTERVAL_MS,
		})
	);
}
