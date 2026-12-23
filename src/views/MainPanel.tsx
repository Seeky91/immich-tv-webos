import React, {useState} from 'react';
import {PhotoGrid} from '../components/PhotoGrid';
import {QueryStateView} from '../components/QueryStateView';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {hasStart, useTimeline} from '../hooks/useTimeline';
import type {RoutePanelProps} from '../types/navigation';
import {partnerPhotos} from '../utils/settings';
import {useStoreValue} from '../utils/valueStore';

const MainPanel: React.FC<RoutePanelProps> = ({contentWidth}) => {
	const withPartners = useStoreValue(partnerPhotos);
	const {timeline, isLoading, isError, error, refetch} = useTimeline({kind: 'main', withPartners});
	const [hasFailed, setHasFailed] = useState(false);
	if (isError && !hasFailed) setHasFailed(true);
	useFocusOnVisit(hasStart(timeline));

	return (
		<QueryStateView isLoading={isLoading} error={isError ? error : null} isEmpty={timeline.allBuckets.length === 0} onRetry={refetch}>
			<PhotoGrid contentWidth={contentWidth} timeline={timeline} takesLostFocus={hasFailed} />
		</QueryStateView>
	);
};

// It stays mounted behind the other views: what opens or closes there must not render it again.
export default React.memo(MainPanel);
