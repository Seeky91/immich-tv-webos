import React, {useCallback} from 'react';
import {PlaceCard, placeCardSpotlightId} from '../components/PlaceCard';
import {CollectionGrid} from '../components/CollectionGrid/CollectionGrid';
import {QueryStateView} from '../components/QueryStateView';
import {usePlaces} from '../hooks/usePlaces';
import {useFocusOnReturn} from '../hooks/useFocusOnReturn';
import type {RoutePanelProps} from '../types/navigation';
import {useT} from '../i18n';

const PlacesPanel: React.FC<RoutePanelProps> = ({openedDetail, onOpenDetail}) => {
	const t = useT();
	const {data: places, isLoading, error, refetch} = usePlaces();

	const handleSelectPlace = useCallback((city: string) => onOpenDetail({kind: 'place', city}), [onOpenDetail]);
	useFocusOnReturn(openedDetail?.kind === 'place' ? openedDetail.city : null, placeCardSpotlightId);

	if (openedDetail) return null;

	return (
		<QueryStateView
			isLoading={isLoading}
			error={error}
			isEmpty={!places?.length}
			onRetry={refetch}
			contentSpotlightId={places?.[0] && placeCardSpotlightId(places[0].city)}
			loadingText={t('placesLoading')}
			emptyText={t('placesNone')}
		>
			<CollectionGrid title={t('menuPlaces')} subtitle={places ? t('placeCount', {count: places.length}) : undefined}>
				{places?.map((place) => (
					<PlaceCard key={place.city} place={place} onSelect={handleSelectPlace} />
				))}
			</CollectionGrid>
		</QueryStateView>
	);
};

export default PlacesPanel;
