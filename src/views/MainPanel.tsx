import React, {useState} from 'react';
import {PhotoGrid} from '../components/PhotoGrid';
import {QueryStateView} from '../components/QueryStateView';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {hasStart, useTimeline} from '../hooks/useTimeline';
import type {RoutePanelProps} from '../types/navigation';

const MainPanel: React.FC<RoutePanelProps> = ({contentWidth}) => {
	const {timeline, isLoading, isError, error, refetch} = useTimeline();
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
