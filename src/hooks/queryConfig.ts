import {useCallback, useState} from 'react';
import {useQuery, type QueryKey, type UseQueryOptions, type UseQueryResult} from '@tanstack/react-query';
import {APIError} from '../api/client';
import {useRepository} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';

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
		// Don't retry on 401 (auth error)
		if (error instanceof APIError && error.status === 401) return false;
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
 * The failure of a query that has nothing to show yet. When the app tries again by itself, the message and its button
 * stay as they are until something comes in; `retry` is for the user, and brings the loading text back.
 */
export function useLastFailure({data, isLoading, isLoadingError, error, refetch}: UseQueryResult<unknown, unknown>) {
	const [failure, setFailure] = useState<unknown>(null);
	if (isLoadingError && error !== failure) setFailure(error);
	if (data !== undefined && failure) setFailure(null);
	const retry = useCallback(() => {
		void refetch();
		setFailure(null);
	}, [refetch]);
	return {isLoading: isLoading && !failure, error: failure, retry};
}

export function useRepositoryQuery<T>(
	queryKey: QueryKey,
	fetcher: (r: PhotoRepository) => Promise<T>,
	options?: Partial<Omit<UseQueryOptions<T>, 'queryKey' | 'queryFn'>>,
): UseQueryResult<T> {
	const repository = useRepository();
	return useQuery({
		queryKey,
		queryFn: () => fetcher(repository),
		...ASSETS_QUERY_CONFIG,
		...options,
	});
}
