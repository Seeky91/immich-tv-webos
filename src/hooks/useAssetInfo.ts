import {useEffect, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useRepository} from '../domain/RepositoryContext';
import {ASSETS_QUERY_CONFIG} from './queryConfig';

// Longer than a held arrow stays on a photo.
const GLANCE_MS = 300;

/**
 * What the server knows of a photo or a video, and the albums it is in. Undefined until each answer, and for good when
 * the server refuses. Nothing is asked about those the user goes past: a slow server would answer that before it sends
 * the photo they stop on.
 */
export function useAssetInfo(assetId: string) {
	const repository = useRepository();
	const [stoppedOn, setStoppedOn] = useState(assetId);
	useEffect(() => {
		const timer = window.setTimeout(() => setStoppedOn(assetId), GLANCE_MS);
		return () => window.clearTimeout(timer);
	}, [assetId]);
	const enabled = stoppedOn === assetId;
	const {data: details} = useQuery({
		...ASSETS_QUERY_CONFIG,
		queryKey: ['asset', assetId],
		queryFn: ({signal}) => repository.getAssetDetails(assetId, signal),
		enabled,
	});
	const {data: albums} = useQuery({
		...ASSETS_QUERY_CONFIG,
		queryKey: ['asset', assetId, 'albums'],
		queryFn: ({signal}) => repository.getAlbumsOf(assetId, signal),
		enabled,
	});
	return {details, albums};
}
