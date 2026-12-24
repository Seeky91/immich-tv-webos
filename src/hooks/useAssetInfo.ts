import {useEffect, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useRepository} from '../domain/RepositoryContext';
import {ASSETS_QUERY_CONFIG} from './queryConfig';

// Longer than a held arrow stays on a photo.
const GLANCE_MS = 300;

// Nothing is asked about the photos the user goes past: a slow server would answer that before it sends the one they stop on.
function useIsStoppedOn(assetId: string, isAlreadyThere: boolean): boolean {
	const [stoppedOn, setStoppedOn] = useState(isAlreadyThere ? assetId : null);
	useEffect(() => {
		const timer = window.setTimeout(() => setStoppedOn(assetId), GLANCE_MS);
		return () => window.clearTimeout(timer);
	}, [assetId]);
	return stoppedOn === assetId;
}

function useDetailsQuery(assetId: string, enabled: boolean) {
	const repository = useRepository();
	return useQuery({
		...ASSETS_QUERY_CONFIG,
		queryKey: ['asset', assetId],
		queryFn: ({signal}) => repository.getAssetDetails(assetId, signal),
		enabled,
	}).data;
}

/** What the server knows of a photo or a video that has just come on screen. Undefined until its answer, and for good when it refuses. */
export const useAssetDetails = (assetId: string, isOfUse: boolean) => useDetailsQuery(assetId, useIsStoppedOn(assetId, false) && isOfUse);

/** The same for one already on screen, then for those that follow it, with the albums it is in. */
export function useAssetInfo(assetId: string) {
	const repository = useRepository();
	const enabled = useIsStoppedOn(assetId, true);
	const details = useDetailsQuery(assetId, enabled);
	const {data: albums} = useQuery({
		...ASSETS_QUERY_CONFIG,
		queryKey: ['asset', assetId, 'albums'],
		queryFn: ({signal}) => repository.getAlbumsOf(assetId, signal),
		enabled,
	});
	return {details, albums};
}
