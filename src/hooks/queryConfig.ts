import {useCallback, useState} from 'react';
import {useQuery, useQueryClient, type QueryKey, type UseQueryOptions, type UseQueryResult} from '@tanstack/react-query';
import {useIsOnScreen} from './useIsOnScreen';
import {APIError} from '../api/client';
import {useRepository} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {withDeadline} from '../utils/deadline';

/**
 * Shared TanStack Query configuration for asset-related queries.
 * Provides consistent caching, stale time, and retry behavior.
 */
export const ASSETS_QUERY_CONFIG = {
	staleTime: 5 * 60 * 1000, // 5 minutes
	gcTime: 10 * 60 * 1000, // 10 minutes
	refetchOnWindowFocus: false,
	refetchOnMount: false,
	// A request is always attempted: by default it would wait, without an error to show, for as long
	// as the TV says it is offline. Failures are still asked for again once the network is back.
	networkMode: 'always' as const,
	refetchOnReconnect: true,
	retry: (failureCount: number, error: unknown) => {
		// Signed out, or refused to this key: asking again would only delay what the page does about it.
		if (error instanceof APIError && (error.status === 401 || error.status === 403)) return false;
		return failureCount < 2;
	},
};

// The library changes outside the app, which gets no push updates: a view asks again each time it comes back on
// screen, and at this pace while it stays there.
export const REFRESH_INTERVAL_MS = 2 * 60 * 1000;
export const REFRESH_ON_RETURN = {
	refetchOnMount: 'always' as const,
	refetchOnWindowFocus: 'always' as const,
};

/**
 * How long such a check waits for each answer. One that never came, as when the TV has slept in the meantime, would hold
 * back all the next ones. What the user waits for in front of the screen has no limit.
 */
export const CHECK_DEADLINE_MS = 30 * 1000;

/**
 * What a query has to show: its data, or its failure when it has none yet. When the app tries again by itself, the
 * message and its button stay as they are until the answer comes in, without what stands in for it the first time;
 * `retry` is for the user, and starts all over.
 */
export function useLastFailure<T>({data, isPlaceholderData, isLoading, isLoadingError, error, refetch}: UseQueryResult<T, unknown>) {
	const [failure, setFailure] = useState<unknown>(null);
	if (isLoadingError && error !== failure) setFailure(error);
	if (data !== undefined && !isPlaceholderData && failure) setFailure(null);
	const retry = useCallback(() => {
		void refetch();
		setFailure(null);
	}, [refetch]);
	return {data: failure ? undefined : data, isLoading: isLoading && !failure, error: failure, retry};
}

export function useRepositoryQuery<T>(
	queryKey: QueryKey,
	fetcher: (r: PhotoRepository) => Promise<T>,
	options?: Partial<Omit<UseQueryOptions<T>, 'queryKey' | 'queryFn'>>,
): UseQueryResult<T> {
	const repository = useRepository();
	const queryClient = useQueryClient();
	return useQuery({
		queryKey,
		queryFn: () => (queryClient.getQueryData(queryKey) === undefined ? fetcher(repository) : withDeadline(CHECK_DEADLINE_MS, () => fetcher(repository))),
		...ASSETS_QUERY_CONFIG,
		...options,
	});
}

/**
 * For a list that has to follow the server, in a view or a page that stays mounted behind others. `known` gives what to
 * show until the first answer.
 */
export function useLiveRepositoryQuery<T>(queryKey: QueryKey, fetcher: (r: PhotoRepository) => Promise<T>, known?: () => T | undefined) {
	const query = useRepositoryQuery(queryKey, fetcher, {
		...REFRESH_ON_RETURN,
		placeholderData: known as UseQueryOptions<T>['placeholderData'],
		staleTime: 0,
		enabled: useIsOnScreen(),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
	return useLastFailure(query);
}
