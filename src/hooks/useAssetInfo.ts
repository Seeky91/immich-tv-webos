import {useQuery} from '@tanstack/react-query';
import {useRepository} from '../domain/RepositoryContext';
import {ASSETS_QUERY_CONFIG} from './queryConfig';

/**
 * What the server knows of a photo or a video, and the albums it is in. Undefined until each answer, and for good when
 * the server refuses. The answers about one the user has gone past are not waited for.
 */
export function useAssetInfo(assetId: string) {
	const repository = useRepository();
	const {data: details} = useQuery({
		...ASSETS_QUERY_CONFIG,
		queryKey: ['asset', assetId],
		queryFn: ({signal}) => repository.getAssetDetails(assetId, signal),
	});
	const {data: albums} = useQuery({
		...ASSETS_QUERY_CONFIG,
		queryKey: ['asset', assetId, 'albums'],
		queryFn: ({signal}) => repository.getAlbumsOf(assetId, signal),
	});
	return {details, albums};
}
