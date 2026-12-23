import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import ri from '@enact/ui/resolution';
import {useT} from '../../i18n';
import {SpottableDiv} from '../../utils/spotlight';
import {formatBucketMonth} from '../../utils/FormattingService';
import type {TimelineBucket} from '../../domain/types';
import css from './DateScrubber.module.less';

interface DateScrubberProps {
	spotlightId: string;
	buckets: TimelineBucket[];
	bucketHeights: number[];
	activeIndex: number;
	isLoading: boolean;
	hasError: boolean;
	/** Of the page's header above the photos, in 4K-space px: the rail starts at the top of the page. */
	pageHeaderHeight?: number;
	/** A month picked with the pointer. */
	onJump: (timeBucket: string) => void;
	/** A month picked with OK. */
	onChoose: (timeBucket: string) => void;
	/** The arrows move along the months. */
	onBrowse?: () => void;
	onExit: () => void;
}

interface ScrubberMarker {
	index: number;
	topPercent: number;
	year: string;
	showYear: boolean;
}

const MAX_YEAR_LABELS = 14;
// A label's line height plus a little air on a 1080p rail: closer year labels overprint.
const MIN_YEAR_LABEL_GAP_PERCENT = 2.5;
const RAIL_PADDING_PERCENT = 3;
// Half the bubble and half a label, on the same rail.
const BUBBLE_REACH_PERCENT = 3.4;
const RAIL_CONTENT_PERCENT = 100 - RAIL_PADDING_PERCENT * 2;

function clampIndex(index: number, length: number): number {
	return Math.max(0, Math.min(length - 1, index));
}

export function bucketIndexAtPercent(bucketHeights: number[], percent: number): number {
	if (!bucketHeights.length) return 0;
	const totalHeight = bucketHeights.reduce((sum, height) => sum + height, 0);
	if (totalHeight <= 0) return clampIndex(Math.round(percent * (bucketHeights.length - 1)), bucketHeights.length);
	const target = Math.max(0, Math.min(1, percent)) * totalHeight;
	let offset = 0;
	for (let index = 0; index < bucketHeights.length; index++) {
		offset += bucketHeights[index] ?? 0;
		if (target <= offset) return index;
	}
	return bucketHeights.length - 1;
}

export function buildScrubberMarkers(buckets: TimelineBucket[], bucketHeights: number[]): ScrubberMarker[] {
	const totalHeight = bucketHeights.reduce((sum, height) => sum + height, 0);
	const years = Array.from(new Set(buckets.map((bucket) => bucket.timeBucket.slice(0, 4))));
	const labelStride = Math.max(1, Math.ceil(years.length / MAX_YEAR_LABELS));
	let offset = 0;
	let previousYear = '';
	const markers = buckets.map((bucket, index) => {
		const height = bucketHeights[index] ?? 0;
		const year = bucket.timeBucket.slice(0, 4);
		const yearIndex = years.indexOf(year);
		const showYear = year !== previousYear && (yearIndex % labelStride === 0 || yearIndex === years.length - 1);
		previousYear = year;
		const timelinePercent = totalHeight > 0 ? ((offset + height / 2) / totalHeight) * 100 : (index / Math.max(1, buckets.length - 1)) * 100;
		const topPercent = RAIL_PADDING_PERCENT + (timelinePercent / 100) * RAIL_CONTENT_PERCENT;
		offset += height;
		return {index, topPercent, year, showYear};
	});
	// Sparse early years squeeze together at the bottom of the rail. Walk up from the oldest
	// year (always labelled) and drop the labels that would collide with the one below.
	let labelBelow = Infinity;
	for (let index = markers.length - 1; index >= 0; index--) {
		const marker = markers[index]!;
		if (!marker.showYear) continue;
		if (labelBelow - marker.topPercent < MIN_YEAR_LABEL_GAP_PERCENT) marker.showYear = false;
		else labelBelow = marker.topPercent;
	}
	return markers;
}

export const DateScrubber: React.FC<DateScrubberProps> = React.memo(
	({spotlightId, buckets, bucketHeights, activeIndex, isLoading, hasError, pageHeaderHeight = 0, onJump, onChoose, onBrowse, onExit}) => {
		const t = useT();
		const railRef = useRef<HTMLDivElement>(null);
		const [selectedIndex, setSelectedIndex] = useState(activeIndex);
		const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
		const [isFocused, setIsFocused] = useState(false);
		const [isDragging, setIsDragging] = useState(false);
		// Months come in and go: the one selected stays selected.
		const [knownBuckets, setKnownBuckets] = useState(buckets);
		if (buckets !== knownBuckets) {
			setKnownBuckets(buckets);
			const index = buckets.findIndex(({timeBucket}) => timeBucket === knownBuckets[selectedIndex]?.timeBucket);
			setSelectedIndex(index < 0 ? clampIndex(selectedIndex, buckets.length) : index);
		}
		const markers = useMemo(() => buildScrubberMarkers(buckets, bucketHeights), [buckets, bucketHeights]);

		const indexFromClientY = useCallback(
			(clientY: number) => {
				const rect = railRef.current?.getBoundingClientRect();
				if (!rect || rect.height <= 0) return activeIndex;
				const railPercent = ((clientY - rect.top) / rect.height) * 100;
				const timelinePercent = (railPercent - RAIL_PADDING_PERCENT) / RAIL_CONTENT_PERCENT;
				return bucketIndexAtPercent(bucketHeights, timelinePercent);
			},
			[activeIndex, bucketHeights]
		);

		const commitIndex = useCallback(
			(index: number) => {
				const bucket = buckets[clampIndex(index, buckets.length)];
				if (bucket) onJump(bucket.timeBucket);
			},
			[buckets, onJump]
		);

		const handleFocus = useCallback(() => {
			setIsFocused(true);
			setSelectedIndex(activeIndex);
		}, [activeIndex]);

		const handleBlur = useCallback(() => setIsFocused(false), []);

		const handleKeyDown = useCallback(
			(event: React.KeyboardEvent<HTMLDivElement>) => {
				const key = event.key;
				if (key === 'ArrowUp' || key === 'ArrowDown') {
					onBrowse?.();
					setSelectedIndex((current) => clampIndex(current + (key === 'ArrowUp' ? -1 : 1), buckets.length));
				} else if (key === 'Enter') {
					const bucket = buckets[selectedIndex];
					if (bucket) onChoose(bucket.timeBucket);
				} else if (key === 'ArrowLeft') {
					onExit();
				} else if (key !== 'ArrowRight') {
					return;
				}
				event.preventDefault();
				event.stopPropagation();
			},
			[buckets, onBrowse, onChoose, onExit, selectedIndex]
		);

		const handleMouseDown = useCallback(
			(event: React.MouseEvent<HTMLDivElement>) => {
				if (!Number.isFinite(event.clientY)) return;
				const index = indexFromClientY(event.clientY);
				setSelectedIndex(index);
				setHoveredIndex(index);
				setIsDragging(true);
				event.preventDefault();
			},
			[indexFromClientY]
		);

		const handleMouseMove = useCallback(
			(event: React.MouseEvent<HTMLDivElement>) => {
				if (!isDragging) setHoveredIndex(indexFromClientY(event.clientY));
			},
			[indexFromClientY, isDragging]
		);

		const handleMouseLeave = useCallback(() => {
			if (!isDragging) setHoveredIndex(null);
		}, [isDragging]);

		useEffect(() => {
			if (!isDragging) return undefined;
			const handleWindowMouseMove = (event: MouseEvent) => {
				const index = indexFromClientY(event.clientY);
				setSelectedIndex(index);
				setHoveredIndex(index);
			};
			const handleWindowMouseUp = (event: MouseEvent) => {
				const index = indexFromClientY(event.clientY);
				setSelectedIndex(index);
				setHoveredIndex(null);
				setIsDragging(false);
				commitIndex(index);
			};
			window.addEventListener('mousemove', handleWindowMouseMove);
			window.addEventListener('mouseup', handleWindowMouseUp);
			return () => {
				window.removeEventListener('mousemove', handleWindowMouseMove);
				window.removeEventListener('mouseup', handleWindowMouseUp);
			};
		}, [commitIndex, indexFromClientY, isDragging]);

		const displayIndex = hoveredIndex ?? (isFocused || isDragging ? selectedIndex : activeIndex);
		const displayMarker = markers[clampIndex(displayIndex, markers.length)];
		const displayBucket = buckets[clampIndex(displayIndex, buckets.length)];
		const indicatorTop = displayMarker?.topPercent ?? 0;
		const bubbleTop = Math.max(4, Math.min(96, indicatorTop));
		// The bubble covers the label of its own year, which it says itself, and stands aside from the others.
		const coversLabel = (marker: ScrubberMarker) => marker.showYear && Math.abs(marker.topPercent - bubbleTop) < BUBBLE_REACH_PERCENT;
		const standsAside = markers.some((marker) => coversLabel(marker) && marker.year !== displayMarker?.year);
		const pageHeader = ri.scale(pageHeaderHeight);

		return (
			<div ref={railRef} className={css.scrubberHost} style={pageHeader ? {marginTop: -pageHeader, height: `calc(100% + ${pageHeader}px)`} : undefined}>
				<SpottableDiv
					className={css.scrubber}
					spotlightId={spotlightId}
					role="scrollbar"
					aria-orientation="vertical"
					aria-valuemin={1}
					aria-valuemax={buckets.length}
					aria-valuenow={displayIndex + 1}
					aria-valuetext={displayBucket ? formatBucketMonth(displayBucket.timeBucket) : undefined}
					aria-busy={isLoading}
					onFocus={handleFocus}
					onBlur={handleBlur}
					onKeyDown={handleKeyDown}
					onMouseDown={handleMouseDown}
					onMouseMove={handleMouseMove}
					onMouseLeave={handleMouseLeave}
				>
					<div className={css.track} aria-hidden="true" />
					{markers.map((marker) => (
						<div
							key={buckets[marker.index]?.timeBucket}
							className={[css.marker, marker.index === displayIndex ? css.markerSelected : ''].filter(Boolean).join(' ')}
							style={{top: `${marker.topPercent}%`}}
							aria-hidden="true"
						>
							{marker.showYear && (standsAside || !coversLabel(marker)) && <span className={css.year}>{marker.year}</span>}
							{(marker.showYear || marker.index === displayIndex) && <span className={css.dot} />}
						</div>
					))}
					<div className={standsAside ? `${css.dateBubble} ${css.aside}` : css.dateBubble} style={{top: `${bubbleTop}%`}}>
						{displayBucket ? formatBucketMonth(displayBucket.timeBucket) : ''}
						{isLoading && <span className={css.status}>{t('loading')}</span>}
						{hasError && !isLoading && <span className={css.error}>{t('monthNotLoaded')}</span>}
					</div>
				</SpottableDiv>
			</div>
		);
	}
);

DateScrubber.displayName = 'DateScrubber';
