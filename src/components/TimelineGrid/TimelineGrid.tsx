import React, {forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import ri from '@enact/ui/resolution';
import {AssetCard} from '../AssetCard';
import {DateScrubber} from '../DateScrubber/DateScrubber';
import {DateHeader} from '../DateHeader';
import {ErrorRetry} from '../ErrorRetry';
import {ErrorBoundary} from '../ErrorBoundary';
import {useIsOnScreen} from '../../hooks/useIsOnScreen';
import {useSpotlightId} from '../../hooks/useSpotlightId';
import {useTimelineLayout} from '../../hooks/useTimelineLayout';
import {focusTimelineViewport, useTimelineViewportFocus} from '../../hooks/useTimelineViewportFocus';
import {useT} from '../../i18n';
import {createSpotlightContainer, isFocusLost} from '../../utils/spotlight';
import {UNDATED} from '../../domain/transforms';
import type {JustifiedLayoutResult} from '../../utils/justifiedLayout';
import {
	DATE_SCRUBBER_WIDTH_PX,
	FAILED_NOTICE_HEIGHT_PX,
	GRID_INSET_LEFT_PX,
	GRID_INSET_RIGHT_PX,
	headerHeightOf,
} from '../../utils/constants';
import type {Timeline} from '../../hooks/useTimeline';
import type {DayGroup, TimelineAsset, TimelineBucket} from '../../domain/types';
import {
	anchoredScrollTop,
	bucketIndexAtOffset,
	buildGeometry,
	closestPhotoLeft,
	failedStretches,
	isNewStart,
	itemsInRange,
	noticeTop,
	type PhotoPlace,
	type TimelineGeometry,
} from './timelineGeometry';
import css from './TimelineGrid.module.less';

interface TimelineGridProps {
	groups?: DayGroup[];
	contentWidth: number;
	timeline?: Timeline;
	/** Mounted after a failure, whose Try again button left with the focus: the first photos take it. */
	takesLostFocus?: boolean;
	/** Something covers the grid: it leaves the keys and the focus alone. */
	isCovered?: boolean;
	/** Of the page's header above the grid, in 4K-space px: the date rail goes up beside it. */
	pageHeaderHeight?: number;
	onSelect?: (asset: TimelineAsset) => void;
}

export interface TimelineGridHandle {
	/**
	 * Gives the focus to the card of a photo, and scrolls to it. To the last one that had it if the photo is not
	 * loaded; null: to the first photo on screen.
	 */
	focusPhoto: (photo: TimelineAsset | null) => void;
}

const EMPTY_GROUPS: DayGroup[] = [];
// Stable empties: the grid re-renders on every scroll event, and a fresh `[]` would rebuild the
// whole layout and geometry each time.
const EMPTY_BUCKETS: TimelineBucket[] = [];
const EMPTY_MONTHS: ReadonlyMap<string, DayGroup[]> = new Map();
// Scroll offsets snap to whole pixels while month offsets are fractional, so a jump or a
// re-anchor can leave the previous month's last few pixels at the very top of the viewport.
const ACTIVE_MONTH_PROBE_PX = 8;

// Spotlight treats the scroller as an overflow container: it focuses cards without native
// scroll-into-view (useTimelineViewportFocus owns scrolling) and only enters on visible cards.
const ScrollContainer = createSpotlightContainer({enterTo: 'last-focused', overflow: true});

interface DayGroupContentProps {
	group: DayGroup;
	layout: JustifiedLayoutResult | undefined;
	// Cards [firstCard, endCard) are mounted: a day can hold hundreds of photos, and mounting them
	// all at once stalls a TV for hundreds of milliseconds.
	firstCard: number;
	endCard: number;
	onSelect?: (asset: TimelineAsset) => void;
}

// Positioned by its parent: a month loading above moves the block without re-rendering its cards.
const DayGroupContent: React.FC<DayGroupContentProps> = React.memo(({group, layout, firstCard, endCard, onSelect}) => {
	// One style object per card for the block's lifetime, so rows scrolling in and out of the
	// mounted range don't re-render the cards that stay.
	const cardStyles = useMemo(
		() => layout?.assetLayouts.map(({top, left, width, height}): React.CSSProperties => ({position: 'absolute', top, left, width, height})),
		[layout]
	);
	return (
		<>
			{group.timeBucket === UNDATED ? <div className={css.undated} /> : <DateHeader timeBucket={group.timeBucket} />}
			<div className={css.assetsGrid} style={layout ? {height: layout.totalHeight} : undefined}>
				{group.assets.slice(firstCard, endCard).map((asset, offset) => (
					<AssetCard key={asset.id} asset={asset} onSelect={onSelect} style={cardStyles?.[firstCard + offset]} />
				))}
			</div>
		</>
	);
});

DayGroupContent.displayName = 'DayGroupContent';

interface FailedNoticeProps {
	top: number;
	height: number;
	takesLostFocus: boolean;
	onFocus: (top: number) => void;
	onRetry: (top: number) => void;
}

// Sits among the cards, so that the D-pad reaches its button the way it reaches a photo.
const FailedNotice: React.FC<FailedNoticeProps> = ({top, height, takesLostFocus, onFocus, onRetry}) => {
	const t = useT();
	const handleFocus = useCallback(() => onFocus(top), [onFocus, top]);
	const handleRetry = useCallback(() => onRetry(top), [onRetry, top]);
	return (
		<div className={css.notice} onFocus={handleFocus} style={{height, transform: `translate3d(0, ${top}px, 0)`}}>
			<ErrorRetry message={t('photosNotLoaded')} onRetry={handleRetry} takesLostFocus={takesLostFocus} />
		</div>
	);
};

FailedNotice.displayName = 'FailedNotice';

type SizedGeometry = TimelineGeometry & {rowHeight: number};

interface ScrollPosition {
	top: number;
	geometry: SizedGeometry;
	// The day of the last photo in focus. Null while the user waits for the month the grid opened on, jumped to or
	// failed to load, and has not gone to a photo since.
	focusedDay: string | null;
	isFocusElsewhere: boolean;
}

/**
 * The day that stays where it is as the layout changes: that of the photo in focus. With the focus elsewhere, none in
 * particular, unless the thumbnails have changed size: that is done from another view, and the focus comes back to its photo.
 */
const dayToKeep = ({focusedDay, isFocusElsewhere}: Pick<ScrollPosition, 'focusedDay' | 'isFocusElsewhere'>, previous: SizedGeometry, next: SizedGeometry): string | null =>
	isFocusElsewhere && previous.rowHeight === next.rowHeight ? '' : focusedDay;

const cardOf = (grid: HTMLElement, id: string | undefined): HTMLElement | null => grid.querySelector(`[data-asset-id="${id}"]`);

function cardRange(layout: JustifiedLayoutResult | undefined, gridTop: number, windowTop: number, windowBottom: number, count: number) {
	if (!layout) return {firstCard: 0, endCard: count};
	const [firstCard, endCard] = itemsInRange(layout.assetLayouts, windowTop - gridTop, windowBottom - gridTop);
	return {firstCard, endCard};
}

export const TimelineGrid = React.memo(forwardRef<TimelineGridHandle, TimelineGridProps>(({groups, contentWidth, timeline, takesLostFocus = false, isCovered = false, pageHeaderHeight = 0, onSelect}, ref) => {
	const t = useT();
	const isOnScreen = useIsOnScreen();
	const dayGroups = useMemo(
		() => (timeline ? timeline.allBuckets.flatMap((bucket) => timeline.loadedMonths.get(bucket.timeBucket) ?? []) : groups ?? EMPTY_GROUPS),
		[groups, timeline]
	);
	const scrollRef = useRef<HTMLDivElement>(null);
	const gridWidth = Math.max(0, contentWidth - (timeline ? ri.scale(DATE_SCRUBBER_WIDTH_PX) : 0));

	const scrubberSpotlightId = useSpotlightId('date-scrubber');
	useTimelineViewportFocus({
		enabled: !isCovered,
		viewportRef: scrollRef,
		rightEdgeSpotlightId: timeline ? scrubberSpotlightId : undefined,
	});

	const {rowHeight, layoutMap, heightMap, bucketHeights, bucketOffsets} = useTimelineLayout({
		allBuckets: timeline?.allBuckets ?? EMPTY_BUCKETS,
		loadedMonths: timeline?.loadedMonths ?? EMPTY_MONTHS,
		loadedGroups: dayGroups,
		viewportWidth: gridWidth,
	});

	// Unloaded months keep their estimated space: the full skeleton exists from the start, so any
	// point of the timeline is scrollable before it loads.
	const geometry = useMemo<SizedGeometry>(() => {
		const measure = ({timeBucket}: DayGroup) => ({height: heightMap.get(timeBucket) ?? 0, layout: layoutMap.get(timeBucket)});
		const source = timeline ? {allBuckets: timeline.allBuckets, loadedMonths: timeline.loadedMonths, bucketOffsets, bucketHeights} : dayGroups;
		return {...buildGeometry(measure, source), rowHeight};
	}, [timeline, dayGroups, rowHeight, heightMap, layoutMap, bucketOffsets, bucketHeights]);

	const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
	useEffect(() => {
		const node = scrollRef.current;
		if (!node || typeof ResizeObserver === 'undefined') return undefined;
		const observer = new ResizeObserver(() => setViewportHeight(node.clientHeight || window.innerHeight));
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	// The geometry the DOM scroll position currently refers to (updated as each new layout commits).
	const committedGeometryRef = useRef(geometry);

	// Last observed scroll position, tagged with the geometry it was measured in. After a month
	// loads it is re-anchored in render, so the render window already follows the on-screen
	// content: rendering the new layout with the stale offset would unmount the focused card and
	// drop focus. Only events write it, never render, so no update can clobber another.
	const [scroll, setScroll] = useState<ScrollPosition>({top: 0, geometry, focusedDay: null, isFocusElsewhere: false});
	const {focusedDay, isFocusElsewhere} = scroll;
	const headerHeight = ri.scale(headerHeightOf(dayGroups[0]?.timeBucket));
	const scrollTop = useMemo(() => {
		if (scroll.geometry === geometry || isNewStart(scroll.geometry, geometry, scroll.top, headerHeight)) return scroll.top;
		const anchored = anchoredScrollTop(scroll.geometry, geometry, scroll.top, viewportHeight, dayToKeep(scroll, scroll.geometry, geometry));
		// No further than the end, where the browser stops: photos may have gone from there.
		return Math.min(anchored, Math.max(0, geometry.totalHeight - viewportHeight));
	}, [scroll, geometry, viewportHeight, headerHeight]);
	const setFocusedDay = useCallback((day: string | null) => {
		const node = scrollRef.current;
		if (node) setScroll({top: node.scrollTop, geometry: committedGeometryRef.current, focusedDay: day, isFocusElsewhere: false});
	}, []);
	// The last photo in focus, and its card for as long as it has it. A card that goes away with its photo
	// sends no blur event: it is still here then.
	const focusRef = useRef<{photo: PhotoPlace | null; card: HTMLElement | null}>({photo: null, card: null});
	const handlePhotoFocus = useCallback(
		(event: React.FocusEvent<HTMLElement>) => {
			const day = event.currentTarget.getAttribute('data-day')!;
			focusRef.current = {photo: {day, id: event.target.getAttribute('data-asset-id') ?? ''}, card: event.target};
			if (day !== focusedDay || isFocusElsewhere) setFocusedDay(day);
		},
		[focusedDay, isFocusElsewhere, setFocusedDay]
	);
	const handlePhotoBlur = useCallback(
		(event: React.FocusEvent<HTMLElement>) => {
			focusRef.current.card = null;
			// What covers the grid gives the focus back to its photo.
			const node = scrollRef.current;
			if (!node || !isOnScreen || isCovered || node.contains(event.relatedTarget)) return;
			setScroll((current) => ({top: node.scrollTop, geometry: committedGeometryRef.current, focusedDay: current.focusedDay ?? '', isFocusElsewhere: true}));
		},
		[isOnScreen, isCovered]
	);

	// One viewport of overscan each way: the row the D-pad moves to is always mounted.
	const windowTop = scrollTop - viewportHeight;
	const windowBottom = scrollTop + 2 * viewportHeight;
	const [firstVisible, endVisible] = itemsInRange(geometry.days, windowTop, windowBottom);
	const visibleDays = geometry.days.slice(firstVisible, endVisible);

	// The same anchoring, applied to the DOM: the scroll position moves with the content in the
	// commit that moved it, so nothing shifts on screen. Except at the very start of the timeline,
	// where the user sees what comes in.
	useLayoutEffect(() => {
		const previous = committedGeometryRef.current;
		committedGeometryRef.current = geometry;
		const node = scrollRef.current;
		if (!node || previous === geometry) return;
		const {photo, card} = focusRef.current;
		const isStart = isNewStart(previous, geometry, node.scrollTop, headerHeight);
		const day = dayToKeep({focusedDay, isFocusElsewhere}, previous, geometry);
		// A shorter content has already made the browser move the position up to the new end: what render worked out
		// from the one before is right then.
		const isCut = node.scrollTop < scroll.top && node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
		const target = isStart ? node.scrollTop : isCut ? scrollTop : anchoredScrollTop(previous, geometry, node.scrollTop, node.clientHeight, day, day ? photo?.id : undefined);
		if (Math.abs(target - node.scrollTop) > 0.5) node.scrollTop = target;

		// The focus stays on its photo, or goes to the closest one if it is gone. At the start, it stays on
		// the first photo, whichever it is, and goes back to it when what comes in pushes its own off the screen.
		if (!photo || !card || (card.isConnected && !isStart)) return;
		let heir = cardOf(node, closestPhotoLeft(previous, geometry, photo)?.id);
		if (isStart) {
			const wasFirst = previous.days[0]?.group.assets[0]?.id === photo.id;
			const isInView = !!heir && heir.getBoundingClientRect().bottom <= node.getBoundingClientRect().bottom;
			if (wasFirst || !isInView) heir = cardOf(node, geometry.days[0]?.group.assets[0]?.id);
		}
		if (heir !== document.activeElement) focusTimelineViewport(node, heir);
	}, [geometry, focusedDay, isFocusElsewhere, headerHeight, scroll.top, scrollTop]);

	// A card scrolled away with the focus is not one whose photo is gone.
	useLayoutEffect(() => {
		if (focusRef.current.card?.isConnected === false) focusRef.current.card = null;
	});

	const monthsBetween = useCallback(
		(top: number, bottom: number, extraEachWay = 0) => {
			if (!timeline || bucketOffsets.length === 0) return [];
			const first = bucketIndexAtOffset(bucketOffsets, bucketHeights, Math.max(0, top));
			const last = bucketIndexAtOffset(bucketOffsets, bucketHeights, bottom);
			return timeline.allBuckets.slice(Math.max(0, first - extraEachWay), last + 1 + extraEachWay).map((bucket) => bucket.timeBucket);
		},
		[timeline, bucketOffsets, bucketHeights]
	);

	// After a scrubber jump the months on screen are fetched before their neighbours: on a
	// connection-limited link, a neighbour arriving first would mount its overscan cards and
	// their thumbnails would take the connections ahead of the visible ones.
	const screenFirstRef = useRef(false);

	useEffect(() => {
		if (!timeline) return;
		if (screenFirstRef.current) {
			const onScreen = monthsBetween(scrollTop, scrollTop + viewportHeight);
			if (onScreen.some((month) => !timeline.loadedMonths.has(month) && !timeline.failedMonths.has(month))) {
				timeline.requestMonths(onScreen);
				return;
			}
			screenFirstRef.current = false;
		}
		// Plus one month each way: a held D-pad key crosses a viewport faster than a month takes
		// to arrive on a TV.
		timeline.requestMonths(monthsBetween(scrollTop - viewportHeight, scrollTop + 2 * viewportHeight, 1));
	}, [timeline, monthsBetween, scrollTop, viewportHeight]);

	const handleScroll = useCallback(() => {
		const node = scrollRef.current;
		if (!node) return;
		const top = node.scrollTop;
		const measuredIn = committedGeometryRef.current;
		// Scroll is a continuous event: React may defer its update by hundreds of milliseconds
		// on a TV, leaving the D-pad facing rows that aren't mounted yet. Rendering in the event
		// keeps the window in step with the scroll position (children are memoized: cheap).
		flushSync(() => setScroll((current) => (current.top === top && current.geometry === measuredIn ? current : {...current, top, geometry: measuredIn})));
	}, []);

	const handleJump = useCallback(
		(timeBucket: string) => {
			if (!timeline) return;
			const index = timeline.allBuckets.findIndex((bucket) => bucket.timeBucket === timeBucket);
			if (index < 0) return;
			const target = bucketOffsets[index] ?? 0;
			const node = scrollRef.current;
			if (node) node.scrollTop = target;
			// Render the destination in this key event rather than after the async scroll event.
			setScroll({top: target, geometry: committedGeometryRef.current, focusedDay: null, isFocusElsewhere: false});
			screenFirstRef.current = true;
			timeline.requestMonths(monthsBetween(target, target + viewportHeight), {retryFailed: true});
		},
		[timeline, bucketOffsets, monthsBetween, viewportHeight]
	);

	// OK on the date rail leads to the photos of the month chosen. The rail keeps the focus until they are there, and for
	// good if the user goes on choosing.
	const chosenMonthRef = useRef<string | null>(null);
	const handleChoose = useCallback(
		(timeBucket: string) => {
			chosenMonthRef.current = timeBucket;
			handleJump(timeBucket);
		},
		[handleJump]
	);
	const handleBrowse = useCallback(() => {
		chosenMonthRef.current = null;
	}, []);
	useEffect(() => {
		const month = chosenMonthRef.current;
		const node = scrollRef.current;
		if (!month || !node || !timeline || !(timeline.loadedMonths.has(month) || timeline.failedMonths.has(month))) return;
		chosenMonthRef.current = null;
		if (document.activeElement?.getAttribute('data-spotlight-id') !== scrubberSpotlightId) return;
		// Not the first photo on screen: the last months of the library never reach its top.
		focusTimelineViewport(node, node.querySelector<HTMLElement>(`[data-asset-id="${timeline.loadedMonths.get(month)?.[0]?.assets[0]?.id}"]`));
	});

	const setMonthsOnScreen = timeline?.setMonthsOnScreen;
	useEffect(() => {
		setMonthsOnScreen?.(isCovered ? null : monthsBetween(scrollTop, scrollTop + viewportHeight));
	}, [setMonthsOnScreen, isCovered, monthsBetween, scrollTop, viewportHeight]);

	// Months that failed to load, on screen or next to it (within D-pad reach of the last photos).
	const noticeHeight = ri.scale(FAILED_NOTICE_HEIGHT_PX);
	const failures = timeline ? failedStretches(timeline.allBuckets, timeline.failedMonths, geometry, windowTop, windowBottom) : [];

	// Where Try again last had the focus: the month there, and how far into it. The network coming back
	// takes the button away as a press does.
	const [retried, setRetried] = useState<{timeBucket: string; offset: number} | null>(() => {
		const first = takesLostFocus ? timeline?.allBuckets[0] : undefined;
		return first ? {timeBucket: first.timeBucket, offset: 0} : null;
	});
	const retriedTop = retried ? (bucketOffsets[geometry.months.indexOf(retried.timeBucket)] ?? 0) + retried.offset : -1;
	const isRetrying = !!retried && !!timeline && !timeline.loadedMonths.has(retried.timeBucket) && !timeline.failedMonths.has(retried.timeBucket);

	const handleNoticeFocus = useCallback(
		(top: number) => {
			const index = bucketIndexAtOffset(bucketOffsets, bucketHeights, top);
			const month = timeline?.allBuckets[index];
			if (month) setRetried({timeBucket: month.timeBucket, offset: top - (bucketOffsets[index] ?? 0)});
			setFocusedDay(null);
		},
		[timeline, bucketOffsets, bucketHeights, setFocusedDay]
	);
	const handleRetry = useCallback(
		(top: number) => {
			handleNoticeFocus(top);
			screenFirstRef.current = true;
			timeline?.requestMonths(monthsBetween(scrollTop, scrollTop + viewportHeight), {retryFailed: true});
		},
		[timeline, handleNoticeFocus, monthsBetween, scrollTop, viewportHeight]
	);

	// The Try again button is gone once its photos are there: they take the focus it had.
	const recoveredRef = useRef<typeof retried>(null);
	useEffect(() => {
		const groupsLoaded = retried && timeline?.loadedMonths.get(retried.timeBucket);
		const node = scrollRef.current;
		if (!groupsLoaded || !node || recoveredRef.current === retried) return;
		recoveredRef.current = retried;
		if (!isFocusLost()) return;
		const firstCard = cardOf(node, groupsLoaded[0]?.assets[0]?.id);
		const isInView = !!firstCard && firstCard.getBoundingClientRect().top >= node.getBoundingClientRect().top;
		focusTimelineViewport(node, isInView ? firstCard : null);
	}, [retried, timeline]);

	const handleExitScrubber = useCallback(() => {
		const viewport = scrollRef.current;
		if (viewport) focusTimelineViewport(viewport);
	}, []);

	const focusPhoto = useCallback(
		(photo: TimelineAsset | null) => {
			const node = scrollRef.current;
			if (!node) return;
			if (photo && !cardOf(node, photo.id)) {
				const isPhoto = ({id}: TimelineAsset) => id === photo.id;
				const day = geometry.days.find(({group}) => group.assets.some(isPhoto));
				if (!day) {
					focusTimelineViewport(node, cardOf(node, focusRef.current.photo?.id));
					return;
				}
				const place = layoutMap.get(day.group.timeBucket)?.assetLayouts[day.group.assets.findIndex(isPhoto)];
				const cardTop = day.top + headerHeight + (place?.top ?? 0);
				node.scrollTop = Math.max(0, cardTop - (node.clientHeight - (place?.height ?? 0)) / 2);
				flushSync(() => setFocusedDay(day.key));
			}
			focusTimelineViewport(node, cardOf(node, photo?.id));
		},
		[geometry, layoutMap, headerHeight, setFocusedDay]
	);
	useImperativeHandle(ref, () => ({focusPhoto}), [focusPhoto]);

	// The inset lives on each block, inside the scroller's clip box, so focus rings and scaled
	// cards at the row edges aren't cropped.
	const insetStyle = useMemo(() => ({paddingLeft: ri.scale(GRID_INSET_LEFT_PX), paddingRight: ri.scale(GRID_INSET_RIGHT_PX)}), []);

	const activeBucketIndex = timeline ? bucketIndexAtOffset(bucketOffsets, bucketHeights, scrollTop + ACTIVE_MONTH_PROBE_PX) : 0;
	const activeBucket = timeline?.allBuckets[activeBucketIndex];
	const isActiveMonthLoading =
		!!timeline && !!activeBucket && !timeline.loadedMonths.has(activeBucket.timeBucket) && !timeline.failedMonths.has(activeBucket.timeBucket);
	const hasActiveMonthError = !!timeline && !!activeBucket && timeline.failedMonths.has(activeBucket.timeBucket);

	return (
		<ErrorBoundary>
			<div className={css.timelineShell}>
				<ScrollContainer className={css.timelineViewport}>
					<div ref={scrollRef} className={timeline ? `${css.scroller} ${css.noScrollbar}` : css.scroller} onScroll={handleScroll}>
						<div className={css.content} style={{height: geometry.totalHeight}}>
							{visibleDays.map((day) => {
								const layout = layoutMap.get(day.group.timeBucket);
								const {firstCard, endCard} = cardRange(layout, day.top + headerHeight, windowTop, windowBottom, day.group.count);
								return (
									<div key={day.key} data-day={day.key} className={css.dateGroup} onFocus={handlePhotoFocus} onBlur={handlePhotoBlur} style={{transform: `translate3d(0, ${day.top}px, 0)`, ...insetStyle}}>
										<DayGroupContent
											group={day.group}
											layout={layout}
											firstCard={firstCard}
											endCard={endCard}
											onSelect={onSelect}
										/>
									</div>
								);
							})}
							{failures.map((stretch) => (
								<FailedNotice
									key={stretch.timeBucket}
									top={noticeTop(stretch, noticeHeight, scrollTop, scrollTop + viewportHeight)}
									height={noticeHeight}
									// Only from the top of the screen, or where Try again had it: lower down, the
									// photos above may still be on their way.
									takesLostFocus={
										!isCovered &&
										(stretch.top <= scrollTop + ACTIVE_MONTH_PROBE_PX || (stretch.top <= retriedTop && retriedTop < stretch.bottom))
									}
									onFocus={handleNoticeFocus}
									onRetry={handleRetry}
								/>
							))}
							{isRetrying && (
								<div className={css.notice} style={{height: noticeHeight, transform: `translate3d(0, ${retriedTop}px, 0)`}}>
									{t('loading')}
								</div>
							)}
						</div>
					</div>
				</ScrollContainer>
				{timeline && timeline.allBuckets.length > 0 && (
					<DateScrubber
						spotlightId={scrubberSpotlightId}
						buckets={timeline.allBuckets}
						bucketHeights={bucketHeights}
						activeIndex={activeBucketIndex}
						isLoading={isActiveMonthLoading}
						hasError={hasActiveMonthError}
						pageHeaderHeight={pageHeaderHeight}
						onJump={handleJump}
						onChoose={handleChoose}
						onBrowse={handleBrowse}
						onExit={handleExitScrubber}
					/>
				)}
			</div>
		</ErrorBoundary>
	);
}));

TimelineGrid.displayName = 'TimelineGrid';
