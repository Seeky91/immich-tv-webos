import React, {useCallback, useEffect, useRef} from 'react';
import Spotlight from '@enact/spotlight';
import Button from '@enact/sandstone/Button';
import ri from '@enact/ui/resolution';
import type {Timeline} from '../hooks/useTimeline';
import {useIsOnScreen} from '../hooks/useIsOnScreen';
import {useSpotlightId} from '../hooks/useSpotlightId';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import {useT} from '../i18n';
import {createSpotlightContainer} from '../utils/spotlight';
import {GRID_INSET_LEFT_PX, NAVIGATION_RAIL_ID} from '../utils/constants';
import {PhotoGrid, type PhotoGridHandle} from './PhotoGrid';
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
	timeline?: Timeline;
	isLoading: boolean;
	error: unknown;
	onRetry: () => void;
	isEmpty: boolean;
	emptyText?: string;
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
	onBack,
	contentWidth,
}) => {
	const t = useT();
	useWebOSKeys({onBack});
	const gridSpotlightId = useSpotlightId('grid');
	const backSpotlightId = useSpotlightId('grid-back');
	const slideshowSpotlightId = useSpotlightId('grid-slideshow');
	const isOnScreen = useIsOnScreen();
	const gridRef = useRef<PhotoGridHandle>(null);
	const startSlideshow = useCallback(() => gridRef.current?.startSlideshow(), []);

	const hasContent = timeline ? timeline.loadedMonths.size > 0 : !!groups?.length;
	// Months load in any order: until the first one has answered, with photos or with its Try again
	// button, the grid may hold no card yet and focus would land on the date scrubber instead.
	const firstMonth = timeline?.allBuckets[0]?.timeBucket ?? '';
	const isGridReady = timeline ? timeline.loadedMonths.has(firstMonth) || timeline.failedMonths.has(firstMonth) : hasContent;
	const hasFailed = !isLoading && isEmpty && !!error;
	const hasNothingToShow = !isLoading && isEmpty && !error;

	// Nothing has focus while the view loads, and Spotlight then sends the first key to the
	// navigation rail: until focus has been in the view, finding it there is not the user's choice.
	const hasHeldFocusRef = useRef(false);
	const handleFocus = useCallback(() => {
		hasHeldFocusRef.current = true;
	}, []);

	// When assets finish loading, move focus into the photo grid so the user can start
	// navigating photos right away (its cards mount in the same commit as the data), or to the Try
	// again button that stands in for it. The back button remains reachable via remote Back (above)
	// and via D-pad up from the top row. Only once, since retrying a failed first month makes it
	// pending again, and never from where the user has moved in the meantime, be it another page over
	// this one.
	const hasEnteredGridRef = useRef(false);
	useEffect(() => {
		if (!isOnScreen || hasEnteredGridRef.current || !(isGridReady || hasFailed)) return;
		hasEnteredGridRef.current = isGridReady;
		const isInRail = !!document.activeElement?.closest(`#${NAVIGATION_RAIL_ID}`);
		if (!Spotlight.getCurrent() || (isInRail && !hasHeldFocusRef.current)) Spotlight.focus(gridSpotlightId);
	}, [isOnScreen, isGridReady, hasFailed, gridSpotlightId]);

	// Empty collections have no grid to land on: rest focus on the back button.
	useEffect(() => {
		if (!isOnScreen || !hasNothingToShow) return;
		const raf = requestAnimationFrame(() => Spotlight.focus(backSpotlightId));
		return () => cancelAnimationFrame(raf);
	}, [isOnScreen, hasNothingToShow, backSpotlightId]);

	return (
		<Container className={css.view} onFocus={handleFocus}>
			{/* The two buttons name each other as neighbours: left to its geometry, Spotlight goes from the
			    arrow down to the photos when the first row does not reach across the page. */}
			<div className={css.header} style={{paddingLeft: ri.scale(GRID_INSET_LEFT_PX)}}>
				<div className={css.back}>
					<Button
						icon="arrowlargeleft"
						aria-label={t('back')}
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
						{t('slideshow')}
					</Button>
				)}
			</div>
			<GridContainer spotlightId={gridSpotlightId} className={css.listContainer}>
				<QueryStateView isLoading={isLoading} error={error} isEmpty={isEmpty} onRetry={onRetry} emptyText={emptyText}>
					<PhotoGrid ref={gridRef} groups={groups} timeline={timeline} contentWidth={contentWidth} />
				</QueryStateView>
			</GridContainer>
		</Container>
	);
};

AssetGridView.displayName = 'AssetGridView';
