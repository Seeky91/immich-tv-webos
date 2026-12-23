import React, {useCallback, useEffect, useRef} from 'react';
import Spotlight from '@enact/spotlight';
import {hasStart, type Timeline} from '../hooks/useTimeline';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {useIsOnScreen} from '../hooks/useIsOnScreen';
import {useSpotlightId} from '../hooks/useSpotlightId';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import {createSpotlightContainer, focusIfLost} from '../utils/spotlight';
import {NAVIGATION_RAIL_ID, PAGE_HEADER_HEIGHT_PX, PORTRAIT_HEADER_HEIGHT_PX} from '../utils/constants';
import {BackButton, SlideshowButton} from './HeaderButton/HeaderButton';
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
	/** A round picture before the title. */
	portrait?: React.ReactNode;
	groups?: DayGroup[];
	timeline?: Timeline;
	hasSlideshow?: boolean;
	isLoading: boolean;
	error: unknown;
	onRetry: () => void;
	isEmpty: boolean;
	emptyText?: React.ReactNode;
	/** None for a view of the menu: it has no arrow, and Back leaves the app. */
	onBack?: () => void;
	contentWidth: number;
}

/** Shared layout for a collection of photos (album, place, person, favorites): header + day-grouped grid. */
export const AssetGridView: React.FC<AssetGridViewProps> = ({
	title,
	subtitle,
	portrait,
	groups,
	timeline,
	hasSlideshow = true,
	isLoading,
	error,
	onRetry,
	isEmpty,
	emptyText = '',
	onBack,
	contentWidth,
}) => {
	useWebOSKeys({onBack});
	const gridSpotlightId = useSpotlightId('grid');
	const backSpotlightId = useSpotlightId('grid-back');
	const slideshowSpotlightId = useSpotlightId('grid-slideshow');
	const isOnScreen = useIsOnScreen();
	const gridRef = useRef<PhotoGridHandle>(null);
	const startSlideshow = useCallback(() => gridRef.current?.startSlideshow(), []);

	const hasContent = timeline ? timeline.loadedMonths.size > 0 : !!groups?.length;
	const canStartSlideshow = hasSlideshow && hasContent;
	const isGridReady = timeline ? hasStart(timeline) : hasContent;
	const hasNothingToShow = !isLoading && isEmpty && !error;

	// The photos first, although the header comes before them.
	useFocusOnVisit(isGridReady, gridSpotlightId);
	// No photo, or no more: the arrow, or the menu for want of an arrow. Not from behind another page.
	useEffect(() => {
		if (isOnScreen && hasNothingToShow) focusIfLost(onBack ? backSpotlightId : `#${NAVIGATION_RAIL_ID} [aria-current="page"]`);
	}, [isOnScreen, hasNothingToShow, onBack, backSpotlightId]);

	// Left to its geometry, Spotlight goes from the first photo up to the arrow.
	useEffect(() => {
		Spotlight.set(gridSpotlightId, {leaveFor: canStartSlideshow ? {up: spotlightSelector(slideshowSpotlightId)} : null});
	}, [gridSpotlightId, slideshowSpotlightId, canStartSlideshow]);

	return (
		<Container className={css.view}>
			{/* The two buttons name each other as neighbours: left to its geometry, Spotlight goes from the
			    arrow down to the photos when the first row does not reach across the page. */}
			<div className={[css.header, portrait && css.headerWithPortrait, timeline && css.headerBesideRail].filter(Boolean).join(' ')}>
				{onBack && (
					<BackButton
						spotlightId={backSpotlightId}
						data-spot-right={canStartSlideshow ? spotlightSelector(slideshowSpotlightId) : undefined}
						onClick={onBack}
					/>
				)}
				{portrait && <div className={css.portrait}>{portrait}</div>}
				<div className={css.heading}>
					<h1 className={css.title}>{title}</h1>
					{subtitle && !isLoading && <div className={css.count}>{subtitle}</div>}
				</div>
				{canStartSlideshow && (
					<SlideshowButton
						spotlightId={slideshowSpotlightId}
						data-spot-left={onBack ? spotlightSelector(backSpotlightId) : `#${NAVIGATION_RAIL_ID}`}
						onClick={startSlideshow}
					/>
				)}
			</div>
			<GridContainer spotlightId={gridSpotlightId} className={css.listContainer}>
				<QueryStateView
					isLoading={isLoading}
					error={error}
					isEmpty={isEmpty}
					onRetry={onRetry}
					contentSpotlightId={isGridReady ? gridSpotlightId : undefined}
					emptyText={emptyText}
				>
					<PhotoGrid
						ref={gridRef}
						groups={groups}
						timeline={timeline}
						contentWidth={contentWidth}
						headerHeight={portrait ? PORTRAIT_HEADER_HEIGHT_PX : PAGE_HEADER_HEIGHT_PX}
					/>
				</QueryStateView>
			</GridContainer>
		</Container>
	);
};

AssetGridView.displayName = 'AssetGridView';
