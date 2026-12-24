import React, {forwardRef, useCallback, useContext, useImperativeHandle, useLayoutEffect, useRef} from 'react';
import {useFullScreen} from '../hooks/useFullScreen';
import type {Timeline} from '../hooks/useTimeline';
import type {DayGroup, TimelineAsset} from '../domain/types';
import {FullScreen} from './FullScreen';
import {KeepContentContext} from './QueryStateView';
import {TimelineGrid, type TimelineGridHandle} from './TimelineGrid/TimelineGrid';

interface PhotoGridProps {
	groups?: DayGroup[];
	timeline?: Timeline;
	contentWidth: number;
	takesLostFocus?: boolean;
	/** Of the page's header above the photos, in 4K-space px: the date rail goes up beside it. */
	headerHeight?: number;
}

export interface PhotoGridHandle {
	startSlideshow: () => void;
}

/** Photos day by day, which open on the whole screen. */
export const PhotoGrid = forwardRef<PhotoGridHandle, PhotoGridProps>(({groups, timeline, contentWidth, takesLostFocus, headerHeight}, ref) => {
	const gridRef = useRef<TimelineGridHandle>(null);
	const focusGrid = useCallback((lastSeen: TimelineAsset | null) => gridRef.current?.focusPhoto(lastSeen), []);
	const fullScreen = useFullScreen({groups, timeline, onClose: focusGrid});
	const {isOpen, openPhoto, startSlideshow} = fullScreen;
	useImperativeHandle(ref, () => ({startSlideshow}), [startSlideshow]);

	const keepContent = useContext(KeepContentContext);
	useLayoutEffect(() => {
		keepContent?.(isOpen);
		return () => keepContent?.(false);
	}, [keepContent, isOpen]);

	return (
		<>
			<TimelineGrid
				ref={gridRef}
				groups={groups}
				timeline={timeline}
				contentWidth={contentWidth}
				takesLostFocus={takesLostFocus}
				pageHeaderHeight={headerHeight}
				isCovered={isOpen}
				onSelect={openPhoto}
			/>
			<FullScreen {...fullScreen} />
		</>
	);
});

PhotoGrid.displayName = 'PhotoGrid';
