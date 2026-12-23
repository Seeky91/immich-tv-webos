import React, {useMemo} from 'react';
import {useSearch, type SearchQuery} from '../hooks/useSearch';
import {AssetGridView} from '../components/AssetGridView';
import {useT} from '../i18n';

interface PlaceViewProps {
	city: string;
	onBack: () => void;
	contentWidth: number;
}

const PlaceView: React.FC<PlaceViewProps> = ({city, onBack, contentWidth}) => {
	const t = useT();
	const query = useMemo<SearchQuery>(() => ({type: 'city', value: city}), [city]);
	const {groups, isLoading, error, refetch} = useSearch(query);

	const assetCount = useMemo(() => groups.reduce((sum, g) => sum + g.count, 0), [groups]);

	return (
		<AssetGridView
			title={city}
			subtitle={t('itemCount', {count: assetCount})}
			groups={groups}
			isLoading={isLoading}
			error={error}
			onRetry={refetch}
			isEmpty={groups.length === 0}
			emptyText={t('placeEmpty')}
			onBack={onBack}
			contentWidth={contentWidth}
		/>
	);
};

export default PlaceView;
