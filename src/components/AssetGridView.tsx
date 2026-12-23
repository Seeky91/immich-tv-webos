import React, {useCallback, useEffect, useRef} from 'react';
import Spotlight from '@enact/spotlight';
import Button from '@enact/sandstone/Button';
import ri from '@enact/ui/resolution';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import {createSpotlightContainer} from '../utils/spotlight';
import {GRID_INSET_LEFT_PX} from '../utils/constants';
import {TimelineGrid, type TimelineGridHandle, type TimelineGridTimeline} from './TimelineGrid/TimelineGrid';
import {QueryStateView} from './QueryStateView';
import type {DayGroup} from '../domain/types';
import css from './AssetGridView.module.less';

const Container = createSpotlightContainer({enterTo: 'last-focused'});
const GridContainer = createSpotlightContainer({enterTo: 'last-focused'});

const spotlightSelector = (spotlightId: string): string => `[data-spotlight-id="${spotlightId}"]`;

interface AssetGridViewProps {
	title: string;
	subtitle: string;
	groups?: DayGroup[];
	timeline?: TimelineGridTimeline;
	isLoading: boolean;
	error: unknown;
	onRetry: () => void;
	isEmpty: boolean;
	emptyText?: string;
	spotlightId: string;
	onBack: () => void;
	contentWidth: number;
}

/** Shared detail layout for asset collections (album, place): back header + day-grouped grid. */
export const AssetGridView: React.FC<AssetGridViewProps> = ({
	title,
	subtitle,
	groups,
	timeline,
	isLoading,
	error,
	onRetry,
	isEmpty,
	emptyText = '',
	spotlightId,
	onBack,
	contentWidth,
}) => {
	useWebOSKeys({onBack});
	const gridRef = useRef<TimelineGridHandle>(null);
	const startSlideshow = useCallback(() => gridRef.current?.startSlideshow(), []);

	const hasContent = timeline ? timeline.loadedMonths.size > 0 : !!groups?.length;
	// Months load in any order: until the first one has answered the grid may hold no card yet, and
	// focus would land on the date scrubber instead.
	const firstMonth = timeline?.allBuckets[0]?.timeBucket;
	const isFirstMonthPending = !!timeline && !!firstMonth && !timeline.loadedMonths.has(firstMonth) && !timeline.failedMonths.has(firstMonth);
	const isGridReady = hasContent && !isFirstMonthPending;

	// When assets finish loading, move focus into the photo grid so the user can start
	// navigating photos right away (its cards mount in the same commit as the data). The back
	// button remains reachable via remote Back (above) and via D-pad up from the top row. Only once,
	// since retrying a failed first month makes it pending again, and never from where the user has
	// moved in the meantime.
	const hasEnteredGridRef = useRef(false);
	useEffect(() => {
		if (!isGridReady || hasEnteredGridRef.current) return;
		hasEnteredGridRef.current = true;
		if (!Spotlight.getCurrent()) Spotlight.focus(spotlightId);
	}, [isGridReady, spotlightId]);

	// Empty collections have no grid to land on: rest focus on the back button (failed ones have Try again).
	const backSpotlightId = `${spotlightId}-back`;
	const slideshowSpotlightId = `${spotlightId}-slideshow`;
	const hasNothingToShow = !isLoading && isEmpty && !error;
	useEffect(() => {
		if (!hasNothingToShow) return;
		const raf = requestAnimationFrame(() => Spotlight.focus(backSpotlightId));
		return () => cancelAnimationFrame(raf);
	}, [hasNothingToShow, backSpotlightId]);

	return (
		<Container className={css.view}>
			{/* The two buttons name each other as neighbours: left to its geometry, Spotlight goes from the
			    arrow down to the photos when the first row does not reach across the page. */}
			<div className={css.header} style={{paddingLeft: ri.scale(GRID_INSET_LEFT_PX)}}>
				<div className={css.back}>
					<Button
						icon="arrowlargeleft"
						size="small"
						backgroundOpacity="transparent"
						spotlightId={backSpotlightId}
						data-spot-right={hasContent ? spotlightSelector(slideshowSpotlightId) : undefined}
						onClick={onBack}
					/>
				</div>
				<div className={css.heading}>
					<span className={css.title}>{title}</span>
					{subtitle && !isLoading && <span className={css.count}>{subtitle}</span>}
				</div>
				{hasContent && (
					<Button
						icon="play"
						size="small"
						backgroundOpacity="transparent"
						spotlightId={slideshowSpotlightId}
						data-spot-left={spotlightSelector(backSpotlightId)}
						onClick={startSlideshow}
					>
						Slideshow
					</Button>
				)}
			</div>
			<GridContainer spotlightId={spotlightId} className={css.listContainer}>
				<QueryStateView isLoading={isLoading} error={error} isEmpty={isEmpty} onRetry={onRetry} loadingText="Loading…" emptyText={emptyText}>
					<TimelineGrid ref={gridRef} groups={groups} timeline={timeline} contentWidth={contentWidth} />
				</QueryStateView>
			</GridContainer>
		</Container>
	);
};

AssetGridView.displayName = 'AssetGridView';
