import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import Icon from '@enact/sandstone/Icon';
import ri from '@enact/ui/resolution';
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
import {PillButton} from '../HeaderButton/HeaderButton';
import {InfoPanel} from '../InfoPanel/InfoPanel';
import {MediaControls, ACTION_BAR_SPOTLIGHT_ID, type MediaAction} from './MediaControls';
import {PLAY, PLAY_PAUSE, PLAYER_SPOTLIGHT_ID, VideoPlayer, type VideoPlayerApi} from './VideoPlayer';
import chrome from '../MediaChrome.module.less';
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

const STAGE_SPOTLIGHT_ID = 'media-viewer-stage';
const RETRY_SPOTLIGHT_ID = 'media-viewer-retry';
// Trap Spotlight inside the viewer so D-pad can't reach the underlying rail/grid (which would
// trigger NavigationRail's focus-based expand and other surprises).
const ViewerContainer = createSpotlightContainer({enterTo: 'last-focused'});

// useWebOSKeys preventDefaults + stops propagation before calling the handler, so a no-op
// is enough to fully swallow a key (Spotlight never sees it → focus can't leak).
const swallowKey = () => {};
const focusStage = () => forceFocus(STAGE_SPOTLIGHT_ID);
const focusActionBar = () => forceFocus(ACTION_BAR_SPOTLIGHT_ID);

// What brings the controls back. OK plays the video that waits for it, OK and Down open the bar of the one that plays.
const ALL_BUT_OK: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown']);
const UP_ONLY: ReadonlySet<string> = new Set(['ArrowUp']);

// In 4K-space px, like the LESS: @info-width in _theme.less, and two lines of its text.
const INFO_WIDTH = 960;
const INFO_SCROLL_STEP = 240;

// Immich's default: the shortest side of a preview.
const PREVIEW_SIDE = 1440;

// A photo that takes longer is shown to be on its way. The others need nothing in between.
const LATE_MS = 400;

const turned = (rotation: Rotation) => ({
	className: rotation % 180 ? `${css.photo} ${css.quarterTurn}` : css.photo,
	transform: rotation ? `rotate(${rotation}deg)` : undefined,
});

interface PhotoProps {
	src: string;
	ratio: number;
	rotation: Rotation;
	/** It leaves room for the Infos panel. */
	isBesideInfo: boolean;
	/** Its thumbnail stands in for it. */
	isLate: boolean;
	onLate: () => void;
	onReady: () => void;
	onError: () => void;
}

// Chromium shrinks a picture at least twice as large as its place on screen on the CPU: a 9:16
// portrait stalled the page turn for 0.7 s. On a layer of its own, the GPU does it (measured on
// webOS 11, Chromium 132; Chromium 79 still halves it on the CPU), except at twice exactly, where the
// layer changes nothing: a 2:3 portrait, give or take a rounded pixel. Not for every photo: a layer
// costs the others about one frame. Nor beyond three times, where the GPU skips too many pixels to
// keep fine detail clean.
const needsOwnLayer = (reduction: number) => reduction > 2.01 && reduction <= 3;

const Photo: React.FC<PhotoProps> = ({src, ratio, rotation, isBesideInfo, isLate, onLate, onReady, onError}) => {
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
		const roomWidth = window.innerWidth - (isBesideInfo ? ri.scale(INFO_WIDTH) : 0);
		const [boxWidth, boxHeight] = isSideways ? [window.innerHeight, roomWidth] : [roomWidth, window.innerHeight];
		const reduction = Math.max(width / boxWidth, height / boxHeight) / window.devicePixelRatio;
		const needsLayer = needsOwnLayer(reduction);
		// The previous photo stays on screen until this one is loaded: it keeps the layer it may need.
		if (isLoaded || needsLayer) img.style.willChange = needsLayer ? 'transform' : '';
	}, [ratio, isSideways, isBesideInfo]);

	useLayoutEffect(chooseLayer, [chooseLayer, src]);

	useEffect(() => {
		const timer = window.setTimeout(() => {
			if (!imgRef.current?.complete) onLate();
		}, LATE_MS);
		return () => window.clearTimeout(timer);
	}, [src, onLate]);

	const handleLoad = useCallback(() => {
		chooseLayer();
		const img = imgRef.current;
		// Decoded before it shows, or the screen would be black between the thumbnail and the photo.
		if (!isLate || !img?.decode) {
			onReady();
			return;
		}
		const loaded = img.src;
		const show = () => {
			if (img.src === loaded) onReady();
		};
		img.decode().then(show, show);
	}, [chooseLayer, isLate, onReady]);

	const {className, transform} = turned(rotation);
	return <img ref={imgRef} src={src} alt="" className={className} style={{transform}} onLoad={handleLoad} onError={onError} />;
};

interface PlaceholderProps {
	src: string;
	rotation: Rotation;
	isDim: boolean;
}

/** Covers what is on screen with a thumbnail, once there is one, or with black if there is none. */
const Placeholder: React.FC<PlaceholderProps> = ({src, rotation, isDim}) => {
	const [isReady, setIsReady] = useState(false);
	const handleReady = useCallback(() => setIsReady(true), []);
	const {className, transform} = turned(rotation);
	return (
		<div className={isReady ? css.placeholder : `${css.placeholder} ${css.invisible}`}>
			<img src={src} alt="" className={isDim ? `${className} ${css.dim}` : className} style={{transform}} onLoad={handleReady} onError={handleReady} />
		</div>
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
	const [actionBarFocused, setActionBarFocused] = useState(false);
	const [videoControlsVisible, setVideoControlsVisible] = useState(false);
	const handleMediaError = useCallback(() => {
		setFailedAssetId(asset?.id ?? null);
		// Its bar, or that of its player, goes away without a word.
		setActionBarFocused(false);
		setVideoControlsVisible(false);
	}, [asset?.id]);
	const autoPlays = useStoreValue(videoAutoplay);
	const [startedAssetId, setStartedAssetId] = useState<string | null>(null);
	const play = useCallback(() => setStartedAssetId(asset?.id ?? null), [asset?.id]);
	const waitsForOk = isVideo && !hasFailed && !autoPlays && startedAssetId !== asset.id;
	// A video that has not started has no player: it is handled like a photo.
	const hasPlayer = isVideo && !hasFailed && !waitsForOk;
	const hasActionBar = !hasPlayer && !hasFailed;

	// Goes on from one photo to the next as long as none has come: the thumbnails follow one another.
	const [isLate, setIsLate] = useState(false);
	const handleLate = useCallback(() => setIsLate(true), []);
	const handleReady = useCallback(() => setIsLate(false), []);
	if (isLate && hasPlayer) setIsLate(false);
	const retry = useCallback(() => {
		setFailedAssetId(null);
		setIsLate(true);
	}, []);

	const [isInfoOpen, setIsInfoOpen] = useState(false);
	const infoRef = useRef<HTMLDivElement>(null);

	const [rotation, rotate] = useAssetRotation(isVideo ? undefined : asset?.id);

	// Sandstone transport-bar visibility (video) drives arrow-key semantics: hidden →
	// left/right page between media; visible → Sandstone seeks.
	const playerApiRef = useRef<VideoPlayerApi | null>(null);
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

	// They stay with the bar of a video, which hides by itself, and with a failure.
	const controlsRef = useRef<HTMLDivElement>(null);
	const {visible, show: showControls, hide: hideControls} = useAutoHideControls({
		enabled: !videoControlsOpen && !hasFailed && !isInfoOpen,
		controlsRef,
		revealKeys: hasPlayer ? UP_ONLY : waitsForOk ? ALL_BUT_OK : undefined,
	});
	// The panel says all of it, and more.
	const controlsVisible = visible && !isInfoOpen;
	const inActionBar = hasActionBar && controlsVisible && actionBarFocused;

	// The bar faded out under an idle focus: hand it back to the stage rather than leave it on
	// a hidden button.
	useEffect(() => {
		if (!controlsVisible && actionBarFocused) focusStage();
	}, [controlsVisible, actionBarFocused]);

	const openInfo = useCallback(() => {
		setIsInfoOpen(true);
		if (hasPlayer) playerApiRef.current?.hideControls();
		else focusStage();
	}, [hasPlayer]);
	const closeInfo = useCallback(() => setIsInfoOpen(false), []);
	const scrollInfo = useCallback((direction: 1 | -1) => {
		if (infoRef.current) infoRef.current.scrollTop += direction * ri.scale(INFO_SCROLL_STEP);
	}, []);
	const scrollInfoUp = useCallback(() => scrollInfo(-1), [scrollInfo]);
	const scrollInfoDown = useCallback(() => scrollInfo(1), [scrollInfo]);

	// Back closes the Infos panel, then the transport bar, then the viewer. Our Back bridge
	// (capture + stopImmediatePropagation) preempts Sandstone's Cancelable, so closing the bar
	// has to be done here. Only the player knows for sure whether it is open: Back must always do something.
	const handleBack = useCallback(() => {
		if (isInfoOpen) closeInfo();
		else if (playerApiRef.current?.areControlsVisible()) playerApiRef.current.hideControls();
		else onClose();
	}, [isInfoOpen, closeInfo, onClose]);

	useWebOSKeys({
		onBack: handleBack,
		// Left/right page between media, except inside the action bar (Spotlight moves between
		// its buttons) and while the video transport bar is open (Sandstone seeks).
		onArrowLeft: videoControlsOpen || inActionBar ? undefined : handlePrev,
		onArrowRight: videoControlsOpen || inActionBar ? undefined : handleNext,
		// Up/down must never reach Spotlight unhandled, or it leaks focus to the grid behind the
		// overlay. Unassigned here, they are reveal keys (useAutoHideControls) or belong to the
		// Sandstone video bar.
		onArrowUp: isInfoOpen ? scrollInfoUp : videoControlsOpen ? undefined : inActionBar ? focusStage : controlsVisible ? swallowKey : undefined,
		onArrowDown: isInfoOpen ? scrollInfoDown : hasPlayer ? undefined : inActionBar || hasFailed ? swallowKey : controlsVisible ? focusActionBar : undefined,
	});

	// Forcing the focus also pulls it off the grid card behind the overlay when the viewer was
	// opened with the pointer.
	// Under the Infos panel, a video leaves its keys to the stage too.
	const hasStage = !hasFailed && (!hasPlayer || isInfoOpen);
	const restingPlace = hasFailed ? RETRY_SPOTLIGHT_ID : hasStage ? STAGE_SPOTLIGHT_ID : PLAYER_SPOTLIGHT_ID;
	useEffect(() => forceFocus(restingPlace), [restingPlace]);

	const actions = useMemo<MediaAction[]>(
		() => [
			{icon: 'info', label: t('viewerInfo'), onClick: openInfo},
			{icon: 'play', label: t('slideshow'), onClick: onStartSlideshow},
			...(isVideo ? [] : [{icon: 'rotate', label: t('viewerRotate'), onClick: rotate}]),
			{icon: 'closex', label: t('viewerClose'), onClick: onClose},
		],
		[t, isVideo, openInfo, rotate, onStartSlideshow, onClose]
	);

	// The Play key does as OK.
	useEffect(() => {
		if (!waitsForOk) return;
		const handleKeyDown = ({keyCode}: KeyboardEvent) => {
			if (keyCode === PLAY || keyCode === PLAY_PAUSE) play();
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	}, [waitsForOk, play]);

	const handleStageClick = waitsForOk ? play : isInfoOpen ? closeInfo : controlsVisible ? hideControls : showControls;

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

	// Resizing a video while it plays may make the TV blink: the panel goes over it.
	const isBesideInfo = isInfoOpen && !hasPlayer;
	const mediaUrl = hasPlayer ? repository.videoPlaybackUrl(asset.id) : repository.previewUrl(asset.id);

	return (
		<ViewerContainer spotlightId="media-viewer" spotlightRestrict="self-only" className={css.viewerOverlay}>
			<div className={isBesideInfo ? `${css.viewerContent} ${css.besideInfo}` : css.viewerContent}>
				{hasPlayer && (
					<VideoPlayer
						src={mediaUrl}
						isCovered={isInfoOpen}
						onControlsAvailable={handleVideoControlsAvailable}
						onError={handleMediaError}
						onInfo={openInfo}
						apiRef={playerApiRef}
					/>
				)}
				{hasActionBar && (
					<Photo
						src={mediaUrl}
						ratio={asset.ratio}
						rotation={rotation}
						isBesideInfo={isBesideInfo}
						isLate={isLate}
						onLate={handleLate}
						onReady={handleReady}
						onError={waitsForOk ? handleReady : handleMediaError}
					/>
				)}
				{(isLate || hasFailed) && <Placeholder src={repository.thumbnailUrl(asset.id)} rotation={rotation} isDim={hasFailed} />}
				{isLate && !hasFailed && (
					<div className={`${chrome.pill} ${css.loading}`}>
						<div className={css.ring} />
						{t('viewerLoading')}
					</div>
				)}
				{waitsForOk && <Icon className={css.playIcon}>play</Icon>}
				{hasFailed && (
					<div className={css.failure}>
						<div className={css.failureTitle}>{t(isVideo ? 'videoNotPlayed' : 'photoNotDisplayed')}</div>
						<div className={css.failureHint}>{t('mediaFailureHint')}</div>
						<PillButton icon="refresh" label={t('tryAgain')} spotlightId={RETRY_SPOTLIGHT_ID} onClick={retry} />
					</div>
				)}
			</div>
			{hasStage && <SpottableDiv spotlightId={STAGE_SPOTLIGHT_ID} className={css.stage} onClick={handleStageClick} {...(waitsForOk && {role: 'button', 'aria-label': t('videoPlay')})} />}
			<MediaControls
				rootRef={controlsRef}
				asset={asset}
				position={isLate && !hasFailed ? '' : position}
				controlsVisible={controlsVisible}
				canGoPrev={!hasPlayer && currentIndex > 0}
				canGoNext={!hasPlayer && currentIndex < totalCount - 1}
				onPrev={handlePrev}
				onNext={handleNext}
				actions={hasActionBar ? actions : undefined}
				onActionBarFocusChange={setActionBarFocused}
			/>
			{isInfoOpen && <InfoPanel asset={asset} contentRef={infoRef} />}
		</ViewerContainer>
	);
});

MediaViewer.displayName = 'MediaViewer';
