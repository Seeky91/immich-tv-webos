import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import Icon from '@enact/sandstone/Icon';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useAutoHideControls} from '../../hooks/useAutoHideControls';
import {useAssetRotation} from '../../hooks/useAssetRotation';
import {useRepository} from '../../domain/RepositoryContext';
import {useT} from '../../i18n';
import {createSpotlightContainer, forceFocus, SpottableDiv} from '../../utils/spotlight';
import type {Rotation} from '../../utils/rotationStore';
import {videoAutoplay} from '../../utils/settings';
import {useStoreValue} from '../../utils/valueStore';
import type {TimelineAsset} from '../../domain/types';
import {MediaControls, ACTION_BAR_SPOTLIGHT_ID, type MediaAction} from './MediaControls';
import {VideoPlayer, type VideoPlayerApi} from './VideoPlayer';
import css from './MediaViewer.module.less';

interface MediaViewerProps {
	getAssetAt: (index: number) => TimelineAsset | null;
	totalCount: number;
	currentIndex: number;
	position: string;
	onClose: () => void;
	onNavigate: (direction: 'prev' | 'next') => void;
	onStartSlideshow: () => void;
}

const VIEWER_SPOTLIGHT_ID = 'media-viewer';
const STAGE_SPOTLIGHT_ID = 'media-viewer-stage';
// Trap Spotlight inside the viewer so D-pad can't reach the underlying rail/grid (which would
// trigger NavigationRail's focus-based expand and other surprises).
const ViewerContainer = createSpotlightContainer({enterTo: 'last-focused'});

// useWebOSKeys preventDefaults + stops propagation before calling the handler, so a no-op
// is enough to fully swallow a key (Spotlight never sees it → focus can't leak).
const swallowKey = () => {};
const focusStage = () => forceFocus(STAGE_SPOTLIGHT_ID);
const focusActionBar = () => forceFocus(ACTION_BAR_SPOTLIGHT_ID);

// Immich's default: the shortest side of a preview.
const PREVIEW_SIDE = 1440;

interface PhotoProps {
	src: string;
	ratio: number;
	rotation: Rotation;
	onError?: () => void;
}

// Chromium shrinks a picture at least twice as large as its place on screen on the CPU: a 9:16
// portrait stalled the page turn for 0.7 s. On a layer of its own, the GPU does it (measured on
// webOS 11, Chromium 132; Chromium 79 still halves it on the CPU), except at twice exactly, where the
// layer changes nothing: a 2:3 portrait, give or take a rounded pixel. Not for every photo: a layer
// costs the others about one frame. Nor beyond three times, where the GPU skips too many pixels to
// keep fine detail clean.
const needsOwnLayer = (reduction: number) => reduction > 2.01 && reduction <= 3;

const Photo: React.FC<PhotoProps> = ({src, ratio, rotation, onError}) => {
	const imgRef = useRef<HTMLImageElement>(null);
	const isSideways = rotation % 180 !== 0;

	const chooseLayer = useCallback(() => {
		const img = imgRef.current;
		if (!img) return;
		// A preloaded preview gives its size before it is painted. The others are painted while they
		// load: until then, the ratio tells.
		const isLoaded = img.complete && img.naturalWidth > 0;
		const width = isLoaded ? img.naturalWidth : PREVIEW_SIDE * Math.max(ratio, 1);
		const height = isLoaded ? img.naturalHeight : PREVIEW_SIDE / Math.min(ratio, 1);
		const [boxWidth, boxHeight] = isSideways ? [window.innerHeight, window.innerWidth] : [window.innerWidth, window.innerHeight];
		const reduction = Math.max(width / boxWidth, height / boxHeight) / window.devicePixelRatio;
		const needsLayer = needsOwnLayer(reduction);
		// The previous photo stays on screen until this one is loaded: it keeps the layer it may need.
		if (isLoaded || needsLayer) img.style.willChange = needsLayer ? 'transform' : '';
	}, [ratio, isSideways]);

	useLayoutEffect(chooseLayer, [chooseLayer, src]);

	return (
		<img
			ref={imgRef}
			src={src}
			alt=""
			className={isSideways ? `${css.photo} ${css.quarterTurn}` : css.photo}
			style={rotation ? {transform: `rotate(${rotation}deg)`} : undefined}
			onLoad={chooseLayer}
			onError={onError}
		/>
	);
};

export const MediaViewer: React.FC<MediaViewerProps> = React.memo(({getAssetAt, totalCount, currentIndex, position, onClose, onNavigate, onStartSlideshow}) => {
	const t = useT();
	const repository = useRepository();
	const asset = getAssetAt(currentIndex);

	const handlePrev = useCallback(() => {
		if (currentIndex > 0) onNavigate('prev');
	}, [onNavigate, currentIndex]);

	const handleNext = useCallback(() => {
		if (currentIndex < totalCount - 1) onNavigate('next');
	}, [onNavigate, currentIndex, totalCount]);

	const isVideo = asset?.type === 'VIDEO';
	// The app can't tell why: file missing, no permission, format the TV doesn't read, network down.
	const [failedAssetId, setFailedAssetId] = useState<string | null>(null);
	const hasFailed = !!asset && failedAssetId === asset.id;
	const handleMediaError = useCallback(() => setFailedAssetId(asset?.id ?? null), [asset?.id]);
	const autoPlays = useStoreValue(videoAutoplay);
	const [startedAssetId, setStartedAssetId] = useState<string | null>(null);
	const play = useCallback(() => setStartedAssetId(asset?.id ?? null), [asset?.id]);
	const waitsForOk = isVideo && !hasFailed && !autoPlays && startedAssetId !== asset.id;
	// A video that has failed or not started has no player: it is handled like a photo.
	const hasPlayer = isVideo && !hasFailed && !waitsForOk;

	const [actionBarFocused, setActionBarFocused] = useState(false);
	const [rotation, rotate] = useAssetRotation(isVideo ? undefined : asset?.id);
	const controlsRef = useRef<HTMLDivElement>(null);

	// Auto-hide is for still images only. Video keeps its always-visible MediaControls and
	// relies on Sandstone VideoPlayer's own auto-hide (OK/Select is play/pause there).
	const {visible: controlsVisible, show: showControls, hide: hideControls} = useAutoHideControls({enabled: !hasPlayer, controlsRef, okReveals: !waitsForOk});
	const inActionBar = !hasPlayer && controlsVisible && actionBarFocused;

	// The bar faded out under an idle focus: hand it back to the stage rather than leave it on
	// a hidden button.
	useEffect(() => {
		if (!controlsVisible && actionBarFocused) focusStage();
	}, [controlsVisible, actionBarFocused]);

	// Sandstone transport-bar visibility (video) drives arrow-key semantics: hidden →
	// left/right page between media; visible → Sandstone seeks.
	const playerApiRef = useRef<VideoPlayerApi | null>(null);
	const [videoControlsVisible, setVideoControlsVisible] = useState(false);
	// Sandstone bug: forwardCustom drops the documented {available} payload, so read the
	// current state through the imperative API instead (fires post-update, value is fresh).
	const handleVideoControlsAvailable = useCallback(({available}: {available?: boolean}) => {
		setVideoControlsVisible(available ?? playerApiRef.current?.areControlsVisible() ?? false);
	}, []);

	// Reset on media change: Sandstone doesn't notify when the player unmounts (video →
	// photo), which would leave the state stuck on "visible". State adjustment during
	// render, not in an effect (`react-hooks/set-state-in-effect`, Enact CI strict).
	const [prevAssetId, setPrevAssetId] = useState(asset?.id);
	if (asset?.id !== prevAssetId) {
		setPrevAssetId(asset?.id);
		// Coming back to a media is a new attempt.
		setFailedAssetId(null);
		setStartedAssetId(null);
		setVideoControlsVisible(false);
		// The bar may unmount (photo → video) without a blur reaching us.
		setActionBarFocused(false);
	}
	const videoControlsOpen = hasPlayer && videoControlsVisible;

	// Back closes the transport bar if open, the viewer otherwise. Our Back bridge
	// (capture + stopImmediatePropagation) preempts Sandstone's Cancelable, so the
	// two-step behavior has to be restored here.
	const handleBack = useCallback(() => {
		if (videoControlsOpen && playerApiRef.current) {
			playerApiRef.current.hideControls();
			return;
		}
		onClose();
	}, [videoControlsOpen, onClose]);

	useWebOSKeys({
		onBack: handleBack,
		// Left/right page between media, except inside the action bar (Spotlight moves between
		// its buttons) and while the video transport bar is open (Sandstone seeks).
		onArrowLeft: videoControlsOpen || inActionBar ? undefined : handlePrev,
		onArrowRight: videoControlsOpen || inActionBar ? undefined : handleNext,
		// Up/down must never reach Spotlight unhandled, or it leaks focus to the grid behind the
		// overlay. Unassigned here, they are reveal keys (useAutoHideControls) or belong to the
		// Sandstone video bar.
		onArrowUp: hasPlayer ? (videoControlsOpen ? undefined : swallowKey) : inActionBar ? focusStage : controlsVisible ? swallowKey : undefined,
		onArrowDown: hasPlayer ? undefined : inActionBar ? swallowKey : controlsVisible ? focusActionBar : undefined,
	});

	// Photos rest focus on the stage; forcing it also pulls focus off the grid card behind the
	// overlay when the viewer was opened with the pointer.
	useEffect(() => {
		forceFocus(hasPlayer ? VIEWER_SPOTLIGHT_ID : STAGE_SPOTLIGHT_ID);
	}, [hasPlayer]);

	const actions = useMemo<MediaAction[]>(
		() => [
			...(isVideo ? [] : [{icon: 'rotate', label: t('viewerRotate'), onClick: rotate}]),
			{icon: 'play', label: t('slideshow'), onClick: onStartSlideshow},
			{icon: 'closex', label: t('viewerClose'), onClick: onClose},
		],
		[t, isVideo, rotate, onStartSlideshow, onClose]
	);

	const handleStageClick = waitsForOk ? play : controlsVisible ? hideControls : showControls;

	useEffect(() => {
		const prefetch = (index: number) => {
			const neighbor = getAssetAt(index);
			if (!neighbor || (neighbor.type === 'VIDEO' && autoPlays)) return;
			const img = new Image();
			img.src = repository.previewUrl(neighbor.id);
		};
		prefetch(currentIndex - 1);
		prefetch(currentIndex + 1);
	}, [currentIndex, getAssetAt, repository, autoPlays]);

	if (!asset) return null;

	const mediaUrl = hasPlayer ? repository.videoPlaybackUrl(asset.id) : repository.previewUrl(asset.id);

	return (
		<ViewerContainer spotlightId={VIEWER_SPOTLIGHT_ID} spotlightRestrict="self-only" className={css.viewerOverlay}>
			<div className={css.viewerContent}>
				{hasFailed ? (
					<div className={css.message}>{t(isVideo ? 'videoNotPlayed' : 'photoNotDisplayed')}</div>
				) : hasPlayer ? (
					<VideoPlayer src={mediaUrl} onControlsAvailable={handleVideoControlsAvailable} onError={handleMediaError} apiRef={playerApiRef} />
				) : (
					<Photo src={mediaUrl} ratio={asset.ratio} rotation={rotation} onError={waitsForOk ? undefined : handleMediaError} />
				)}
				{waitsForOk && <Icon className={css.playIcon}>play</Icon>}
			</div>
			{!hasPlayer && <SpottableDiv spotlightId={STAGE_SPOTLIGHT_ID} className={css.stage} onClick={handleStageClick} {...(waitsForOk && {role: 'button', 'aria-label': t('videoPlay')})} />}
			<MediaControls
				rootRef={controlsRef}
				asset={asset}
				position={position}
				isVideo={hasPlayer}
				controlsVisible={controlsVisible}
				canGoPrev={currentIndex > 0}
				canGoNext={currentIndex < totalCount - 1}
				onPrev={handlePrev}
				onNext={handleNext}
				onClose={onClose}
				actions={actions}
				onActionBarFocusChange={setActionBarFocused}
			/>
		</ViewerContainer>
	);
});

MediaViewer.displayName = 'MediaViewer';
