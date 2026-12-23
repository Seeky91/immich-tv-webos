import React, {useCallback, useMemo} from 'react';
import type {SlideshowSource} from '../domain/slideshow';
import type {useFullScreen} from '../hooks/useFullScreen';
import {useViewerPosition} from '../hooks/useViewerPosition';
import {ErrorBoundary} from './ErrorBoundary';
import {MediaViewer} from './MediaViewer/MediaViewer';
import {Slideshow} from './Slideshow/Slideshow';

/** What useFullScreen has opened, if anything. */
export const FullScreen: React.FC<ReturnType<typeof useFullScreen>> = ({assets, timeline, index, slideshow, navigate, startSlideshow, closePhoto, exitSlideshow}) => {
	const position = useViewerPosition(timeline, assets, index);
	const getAssetAt = useCallback((i: number) => assets[i] ?? null, [assets]);
	const source = useMemo<SlideshowSource>(() => ({timeline, assets}), [timeline, assets]);
	return (
		<>
			{index >= 0 && (
				<ErrorBoundary>
					<MediaViewer
						getAssetAt={getAssetAt}
						totalCount={assets.length}
						currentIndex={index}
						position={position}
						onClose={closePhoto}
						onNavigate={navigate}
						onStartSlideshow={startSlideshow}
					/>
				</ErrorBoundary>
			)}
			{slideshow && (
				<ErrorBoundary>
					<Slideshow start={slideshow.start} source={source} onExit={exitSlideshow} />
				</ErrorBoundary>
			)}
		</>
	);
};

FullScreen.displayName = 'FullScreen';
