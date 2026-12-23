import React, {useCallback} from 'react';
import {PlaceCard, placeCardSpotlightId} from '../components/PlaceCard';
import {CollectionGrid} from '../components/CollectionGrid/CollectionGrid';
import {QueryStateView} from '../components/QueryStateView';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {usePlaces} from '../hooks/usePlaces';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import type {DetailView, PageProps} from '../types/navigation';
import {useT} from '../i18n';

/** Every place of the library. */
const PlacesPage: React.FC<PageProps & {onOpenDetail: (detail: DetailView) => void}> = ({onBack, onOpenDetail}) => {
	const t = useT();
	useWebOSKeys({onBack});
	const {data: places, isLoading, error, refetch} = usePlaces();
	const handleSelectPlace = useCallback((city: string) => onOpenDetail({kind: 'place', city}), [onOpenDetail]);
	useFocusOnVisit(!!places?.length);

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
			<CollectionGrid title={t('places')} subtitle={places ? t('placeCount', {count: places.length}) : undefined} onBack={onBack}>
				{places?.map((place, index) => (
					<PlaceCard key={place.city} place={place} onSelect={handleSelectPlace} isEntryPoint={index === 0} />
				))}
			</CollectionGrid>
		</QueryStateView>
	);
};

export default PlacesPage;
