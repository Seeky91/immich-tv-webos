import React, {useState} from 'react';
import {QueryStateView} from '../components/QueryStateView';
import {TimelineGrid} from '../components/TimelineGrid/TimelineGrid';
import {useTimeline} from '../hooks/useTimeline';
import type {RoutePanelProps} from '../types/navigation';

const MainPanel: React.FC<RoutePanelProps> = ({contentWidth}) => {
	const {timeline, isLoading, isError, error, refetch} = useTimeline();
	const [hasFailed, setHasFailed] = useState(false);
	if (isError && !hasFailed) setHasFailed(true);

	return (
		<QueryStateView isLoading={isLoading} error={isError ? error : null} isEmpty={timeline.allBuckets.length === 0} onRetry={refetch}>
			<TimelineGrid contentWidth={contentWidth} timeline={timeline} takesLostFocus={hasFailed} />
		</QueryStateView>
	);
};

export default MainPanel;
