import React, {useMemo} from 'react';
import type {TimelineBucket, TimelineScope} from '../domain/types';
import {useTimeline} from '../hooks/useTimeline';
import {useT, type Translate} from '../i18n';
import {AssetGridView} from './AssetGridView';

interface TimelinePageProps {
	/** Keeps its identity between two renders. */
	scope: TimelineScope;
	title: string;
	portrait?: React.ReactNode;
	hasYears?: boolean;
	empty?: React.ReactNode;
	/** None for a view of the menu. */
	onBack?: () => void;
	contentWidth: number;
}

function describe(t: Translate, buckets: TimelineBucket[], hasYears: boolean): string {
	const count = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
	const to = buckets[0]?.timeBucket.slice(0, 4);
	const from = buckets[buckets.length - 1]?.timeBucket.slice(0, 4);
	if (!hasYears || !from || !to) return t('photoCount', {count});
	return from === to ? t('photoCountIn', {count, year: to}) : t('photoCountBetween', {count, from, to});
}

/** The photos of a scope, month by month, under a title and how many they are. */
export const TimelinePage: React.FC<TimelinePageProps> = ({scope, title, portrait, hasYears = false, empty, onBack, contentWidth}) => {
	const t = useT();
	const {timeline, isLoading, error, refetch} = useTimeline(scope);
	const {allBuckets} = timeline;
	const subtitle = useMemo(() => (allBuckets.length ? describe(t, allBuckets, hasYears) : ''), [t, allBuckets, hasYears]);
	return (
		<AssetGridView
			title={title}
			subtitle={subtitle}
			portrait={portrait}
			timeline={timeline}
			isLoading={isLoading}
			error={error}
			onRetry={refetch}
			isEmpty={allBuckets.length === 0}
			emptyText={empty}
			onBack={onBack}
			contentWidth={contentWidth}
		/>
	);
};

TimelinePage.displayName = 'TimelinePage';
