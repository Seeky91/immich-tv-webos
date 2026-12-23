import {useQuery} from '@tanstack/react-query';
import {useMemo} from 'react';
import {ASSETS_QUERY_CONFIG, REFRESH_ON_RETURN} from './queryConfig';
import {useRepository} from '../domain/RepositoryContext';
import {groupAssetsByDay} from '../domain/transforms';
import type {DayGroup} from '../domain/types';

export type SearchQuery = {type: 'smart' | 'city'; value: string} | {type: 'videos'};

export const useSearch = (query: SearchQuery | null): {
	groups: DayGroup[];
	isLoading: boolean;
	error: unknown;
	refetch: () => Promise<unknown>;
} => {
	const repository = useRepository();
	const result = useQuery({
		queryKey: ['search', query],
		queryFn: () => {
			switch (query!.type) {
				case 'smart':
					return repository.searchSmart(query!.value);
				case 'city':
					return repository.searchByCity(query!.value);
				case 'videos':
					return repository.getVideos();
			}
		},
		enabled: !!query,
		...ASSETS_QUERY_CONFIG,
		// Asking the same words again would make the server search again, for the same photos.
		...(query?.type !== 'smart' && REFRESH_ON_RETURN),
	});

	const groups = useMemo(() => (result.data ? groupAssetsByDay(result.data) : []), [result.data]);

	return {groups, isLoading: result.isLoading, error: result.error, refetch: result.refetch};
};
