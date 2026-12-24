import React, {useCallback, useEffect, useRef, useState} from 'react';
import Spotlight from '@enact/spotlight';
import {useRepository} from '../../domain/RepositoryContext';
import {useAutoHideControls} from '../../hooks/useAutoHideControls';
import {SLIDESHOW_INTERVALS_S, useSlideshowSettings} from '../../hooks/useSlideshowSettings';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useT} from '../../i18n';
import {getRotation} from '../../utils/rotationStore';
import {withDeadline} from '../../utils/deadline';
import {holdScreenSaver} from '../../utils/screenSaver';
import {photoDetails} from '../../utils/settings';
import {useStoreValue} from '../../utils/valueStore';
import {MediaInfo} from '../MediaInfo/MediaInfo';
import {RoundButton} from '../RoundButton';
import {createSpotlightContainer, forceFocus} from '../../utils/spotlight';
import {createSlideshowPlaylist, SLIDESHOW_DEADLINE_MS, type SlideshowOrder, type SlideshowSource} from '../../domain/slideshow';
import type {TimelineAsset} from '../../domain/types';
import chrome from '../MediaChrome.module.less';
import css from './Slideshow.module.less';

interface SlideshowProps {
	start: TimelineAsset | null;
	source: SlideshowSource;
	onExit: (last: TimelineAsset | null) => void;
}

// Two stacked layers crossfade on opacity only (compositor work, cheap on TV GPUs).
interface Stage {
	slots: [TimelineAsset | null, TimelineAsset | null];
	front: 0 | 1;
	// Slot whose image is loading and becomes front once loaded.
	incoming: 0 | 1 | null;
}

const SLIDESHOW_SPOTLIGHT_ID = 'slideshow';
const PLAY_BUTTON_SPOTLIGHT_ID = 'slideshow-play';
const MAX_BROKEN_SKIPS = 5;
const FIRST_RETRY_DELAY_S = 10;
const MAX_RETRY_DELAY_S = 60;
const PLAY_PAUSE_KEYCODES = new Set([415, 19, 179]);

const Container = createSpotlightContainer({enterTo: 'default-element'});
const swallowKey = () => {};

// Chromium 68 (webOS 5) may collect a picture that nothing holds while it is being decoded: the promise never settles, and
// the slideshow stood still.
const underWay = new Set<HTMLImageElement>();

// Decoding ahead of the swap keeps the crossfade from stuttering on the first frame.
const preload = (url: string, isLeft: AbortSignal): Promise<void> =>
	withDeadline(SLIDESHOW_DEADLINE_MS, async (signal) => {
		const img = new Image();
		underWay.add(img);
		try {
			await new Promise<void>((resolve, reject) => {
				img.onload = () => (img.decode ? img.decode().then(resolve, resolve) : resolve());
				img.onerror = reject;
				signal.addEventListener('abort', () => {
					// Dropping src cancels the request.
					img.removeAttribute('src');
					reject(new Error('Let go'));
				});
				img.src = url;
			});
		} finally {
			underWay.delete(img);
		}
	}, isLeft);

interface SlideLayerProps {
	asset: TimelineAsset;
	slot: 0 | 1;
	isFront: boolean;
	onLoad: (slot: 0 | 1) => void;
	onError: (slot: 0 | 1) => void;
}

const SlideLayer: React.FC<SlideLayerProps> = ({asset, slot, isFront, onLoad, onError}) => {
	const repository = useRepository();
	const imgRef = useRef<HTMLImageElement>(null);
	const handleLoad = useCallback(() => onLoad(slot), [onLoad, slot]);
	const handleError = useCallback(() => onError(slot), [onError, slot]);
	useEffect(() => {
		const img = imgRef.current;
		return () => {
			if (img && !img.complete) img.removeAttribute('src');
		};
	}, []);
	const rotation = getRotation(asset.id);
	const className = [css.layer, isFront && css.front, rotation % 180 && css.quarterTurn].filter(Boolean).join(' ');
	return (
		<img
			ref={imgRef}
			src={repository.previewUrl(asset.id)}
			alt=""
			className={className}
			style={rotation ? {transform: `rotate(${rotation}deg)`} : undefined}
			onLoad={handleLoad}
			onError={handleError}
		/>
	);
};

export const Slideshow: React.FC<SlideshowProps> = ({start, source, onExit}) => {
	const t = useT();
	const repository = useRepository();
	const [settings, updateSettings] = useSlideshowSettings();
	const showsDetails = useStoreValue(photoDetails);
	const createPlaylist = useCallback(
		(order: SlideshowOrder, from: TimelineAsset | null) => createSlideshowPlaylist({order, start: from, repository, ...source}),
		[repository, source]
	);
	const [playlist, setPlaylist] = useState(() => createPlaylist(settings.order, start));
	const [stage, setStage] = useState<Stage>({slots: [null, null], front: 0, incoming: null});
	const [paused, setPaused] = useState(false);
	const [isEmpty, setIsEmpty] = useState(false);
	// Rounds in a row that found no photo to show: the server is out of reach, most likely.
	const [failures, setFailures] = useState(0);
	const generationRef = useRef(0);
	const [closing] = useState(() => new AbortController());
	// The last request made by the slideshow itself rather than by the user.
	const automaticRef = useRef(0);
	const isUnderWayRef = useRef(false);
	const hasShownRef = useRef(false);
	const current = stage.slots[stage.front];
	const upcoming = stage.incoming === null ? null : stage.slots[stage.incoming];

	const osdRef = useRef<HTMLDivElement>(null);
	const {visible: osdVisible} = useAutoHideControls({enabled: true, controlsRef: osdRef});

	// Latest request wins: a slow load can't overwrite a newer one (e.g. rapid Right presses).
	const advance = useCallback(
		(pick: () => Promise<TimelineAsset | null>, maxSkips = MAX_BROKEN_SKIPS) => {
			const generation = ++generationRef.current;
			isUnderWayRef.current = true;
			const loadNext = async () => {
				for (let skips = 0; skips <= maxSkips; skips++) {
					const asset = await (skips === 0 ? pick() : playlist.next());
					if (generation !== generationRef.current) return undefined;
					if (!asset) return null;
					try {
						await preload(repository.previewUrl(asset.id), closing.signal);
						return asset;
					} catch {
						// Nobody waits for it any more: the playlist must not move.
						if (generation !== generationRef.current) return undefined;
					}
				}
				return undefined;
			};
			// Publish state from the load completion, including synchronous pick failures.
			return loadNext().then(
				(asset) => {
					if (generation !== generationRef.current) return;
					isUnderWayRef.current = false;
					if (asset === undefined) {
						setFailures((count) => count + 1);
						return;
					}
					if (!asset) {
						// Nothing for now after the one on screen: asked again as after a failure, for nothing else would go on.
						if (hasShownRef.current) setFailures((count) => count + 1);
						else setIsEmpty(true);
						return;
					}
					hasShownRef.current = true;
					setFailures(0);
					setStage((prev) => {
						// Already on screen (two shuffled laps can meet on one photo): a new stage re-arms the dwell timer.
						if (prev.slots[prev.front]?.id === asset.id) return {...prev, incoming: null};
						const back = prev.front === 0 ? 1 : 0;
						// Same image already in the back slot: no load event will fire, flip now.
						if (prev.slots[back]?.id === asset.id) return {...prev, front: back, incoming: null};
						const slots: Stage['slots'] = [...prev.slots];
						slots[back] = asset;
						return {slots, front: prev.front, incoming: back};
					});
				},
				() => {
					if (generation !== generationRef.current) return;
					isUnderWayRef.current = false;
					setFailures((count) => count + 1);
				}
			);
		},
		[playlist, repository, closing]
	);

	const goOn = useCallback(
		(maxSkips?: number) => {
			// The one the user asked for is late: it still comes first, and has its own time.
			if (isUnderWayRef.current) return;
			void advance(() => playlist.next(), maxSkips);
			automaticRef.current = generationRef.current;
		},
		[advance, playlist]
	);

	const handleLayerLoad = useCallback((slot: 0 | 1) => {
		setStage((prev) => (prev.incoming === slot ? {...prev, front: slot, incoming: null} : prev));
	}, []);

	// Preloaded, then lost before its turn (network down, image out of the cache).
	const handleLayerError = useCallback((slot: 0 | 1) => {
		setStage((prev) => {
			if (prev.incoming !== slot) return prev;
			const slots: Stage['slots'] = [...prev.slots];
			slots[slot] = null;
			return {...prev, slots, incoming: null};
		});
		setFailures((count) => count + 1);
	}, []);

	useEffect(() => {
		if (stage.incoming === null) return undefined;
		const timer = window.setTimeout(handleLayerError, SLIDESHOW_DEADLINE_MS, stage.incoming);
		return () => window.clearTimeout(timer);
	}, [stage, handleLayerError]);

	useEffect(() => {
		void advance(() => playlist.next());
	}, [playlist, advance]);
	useEffect(() => () => playlist.stop(), [playlist]);
	useEffect(() => () => {
		generationRef.current++;
		closing.abort();
	}, [closing]);

	useEffect(() => {
		if (paused || stage.incoming !== null || (!current && !failures)) return undefined;
		if (failures) {
			// One photo per attempt, less and less often: a server left off for the night isn't hammered.
			const delay = Math.min(FIRST_RETRY_DELAY_S * 2 ** (failures - 1), MAX_RETRY_DELAY_S);
			const retry = window.setTimeout(() => goOn(0), delay * 1000);
			return () => window.clearTimeout(retry);
		}
		playlist
			.peek()
			.then((next) => next && preload(repository.previewUrl(next.id), closing.signal))
			.catch(() => {});
		const timer = window.setTimeout(() => goOn(), settings.intervalSeconds * 1000);
		return () => window.clearTimeout(timer);
	}, [current, paused, stage, settings.intervalSeconds, playlist, repository, goOn, failures, closing]);

	useEffect(() => holdScreenSaver(), []);

	const handleExit = useCallback(() => onExit(current), [onExit, current]);
	const turn = useCallback(
		(way: 'next' | 'previous') => {
			// The one that comes by itself isn't there yet: the user goes from the one on screen.
			const from = isUnderWayRef.current && automaticRef.current === generationRef.current ? current?.id : undefined;
			// What is on its way must not be given up for nothing.
			if (way === 'previous' && !playlist.hasPrevious(from)) return;
			if (from) playlist.returnTo(from);
			void advance(() => playlist[way]());
		},
		[advance, playlist, current]
	);
	const handleNext = useCallback(() => turn('next'), [turn]);
	const handlePrevious = useCallback(() => turn('previous'), [turn]);
	const togglePaused = useCallback(() => {
		const shown = upcoming ?? current;
		// The next photo may be on its way: the one on screen stays, and that one comes once the slideshow goes on.
		if (!paused && shown && automaticRef.current === generationRef.current) {
			generationRef.current++;
			isUnderWayRef.current = false;
			playlist.returnTo(shown.id);
		}
		setPaused(!paused);
	}, [paused, upcoming, current, playlist]);

	const toggleOrder = useCallback(() => {
		const order = settings.order === 'shuffle' ? 'sequential' : 'shuffle';
		updateSettings({order});
		setPlaylist(createPlaylist(order, current));
	}, [settings.order, updateSettings, createPlaylist, current]);

	const cycleInterval = useCallback(() => {
		const index = SLIDESHOW_INTERVALS_S.indexOf(settings.intervalSeconds);
		updateSettings({intervalSeconds: SLIDESHOW_INTERVALS_S[(index + 1) % SLIDESHOW_INTERVALS_S.length]});
	}, [settings.intervalSeconds, updateSettings]);

	useWebOSKeys({
		onBack: handleExit,
		// Hidden OSD: left/right page photos. Visible: Spotlight moves between the OSD buttons.
		onArrowLeft: osdVisible ? undefined : handlePrevious,
		onArrowRight: osdVisible ? undefined : handleNext,
		onArrowUp: osdVisible ? swallowKey : undefined,
		onArrowDown: osdVisible ? swallowKey : undefined,
	});

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (!PLAY_PAUSE_KEYCODES.has(event.keyCode)) return;
			event.preventDefault();
			togglePaused();
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	}, [togglePaused]);

	useEffect(() => {
		if (osdVisible) forceFocus(PLAY_BUTTON_SPOTLIGHT_ID);
	}, [osdVisible]);

	useEffect(() => {
		Spotlight.focus(SLIDESHOW_SPOTLIGHT_ID);
	}, []);

	const {intervalSeconds} = settings;
	const interval = intervalSeconds < 60 ? t('slideshowSeconds', {seconds: intervalSeconds}) : t('slideshowMinutes', {minutes: intervalSeconds / 60});

	return (
		<Container spotlightId={SLIDESHOW_SPOTLIGHT_ID} spotlightRestrict="self-only" className={css.slideshow}>
			{stage.slots.map((asset, slot) =>
				asset ? <SlideLayer key={slot} asset={asset} slot={slot as 0 | 1} isFront={slot === stage.front} onLoad={handleLayerLoad} onError={handleLayerError} /> : null
			)}
			{isEmpty && <div className={css.message}>{t('slideshowEmpty')}</div>}
			{!current && failures > 0 && <div className={css.message}>{t('slideshowNotLoaded')}</div>}
			<div ref={osdRef} className={osdVisible ? chrome.chrome : `${chrome.chrome} ${chrome.hidden}`}>
				{showsDetails && <div className={chrome.topBar}>{current && <MediaInfo asset={current} />}</div>}
				<div className={chrome.bottomBar}>
					<div className={chrome.actionBar}>
						<RoundButton
							icon={paused ? 'play' : 'pause'}
							tooltipText={t(paused ? 'slideshowPlay' : 'slideshowPause')}
							spotlightId={PLAY_BUTTON_SPOTLIGHT_ID}
							data-spotlight-default-element
							onClick={togglePaused}
						/>
						<RoundButton
							icon={settings.order === 'shuffle' ? 'shuffleon' : 'shuffle'}
							tooltipText={t(settings.order === 'shuffle' ? 'slideshowShuffleOn' : 'slideshowShuffleOff')}
							onClick={toggleOrder}
						/>
						<RoundButton tooltipText={t('slideshowInterval')} onClick={cycleInterval}>
							{interval}
						</RoundButton>
						<RoundButton icon="closex" tooltipText={t('slideshowExit')} onClick={handleExit} />
					</div>
				</div>
			</div>
		</Container>
	);
};

Slideshow.displayName = 'Slideshow';
