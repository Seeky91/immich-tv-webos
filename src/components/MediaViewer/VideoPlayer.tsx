import React, {useCallback, useEffect, useRef} from 'react';
import Icon from '@enact/sandstone/Icon';
import {MediaControls} from '@enact/sandstone/MediaPlayer';
import {VideoPlayer as SandstoneVideoPlayer} from '@enact/sandstone/VideoPlayer';
import {useT} from '../../i18n';
import {isArrowHeld} from '../../utils/heldKey';
import css from './MediaViewer.module.less';

// Subset of the imperative API exposed by Sandstone's ApiDecorator (available on a ref
// to the decorated component).
export interface VideoPlayerApi {
	areControlsVisible: () => boolean;
	showControls: () => void;
	hideControls: () => void;
	/** False when it does nothing, as while the video loads. */
	play: () => boolean;
	pause: () => boolean;
	jump: (seconds: number) => void;
	getMediaState: () => {paused: boolean};
}

interface VideoPlayerProps {
	src: string;
	// Fired by Sandstone when its media controls show/hide. Documented as ({available}),
	// but forwardCustom drops the payload — read `areControlsVisible()` instead.
	onControlsAvailable?: (ev: {available?: boolean}) => void;
	// The source can't be loaded, or playback breaks down.
	onError?: () => void;
	// Down, from the buttons of the bar.
	onInfo: () => void;
	// Something else has the keys: the bar stays closed.
	isCovered: boolean;
	// Not Sandstone's `playerRef` prop (that one exposes the DOM node, not the API).
	apiRef: React.RefObject<VideoPlayerApi | null>;
}

// Sandstone exposes VideoPlayer with a Slottable-only typing — `autoCloseTimeout`,
// `jumpBy`, `noAutoPlay`, `spotlightDisabled` and friends live on VideoPlayerBaseProps
// and are forwarded at runtime through Sandstone's HOC chain. Spread with an `as any`
// cast is the established pattern in this project (see SearchPanel onComplete).
//
// HIDDEN_BACK_LABEL acts as a stable CSS hook: Sandstone renders its own back button
// at top-left when controls are visible, where the date is; the remote has one.
// We set a sentinel aria-label and hide via [aria-label="..."] in the LESS module —
// targeting the CSS-Modules hash directly would break on every Sandstone rebuild.
const HIDDEN_BACK_LABEL = 'immich-tv-internal-back-hidden';

// Sandstone's own.
export const PLAYER_SPOTLIGHT_ID = 'videoPlayer';

const JUMP_SECONDS = 10;
// Between two jumps while the key is held: a remote repeats it some ten times a second.
const HELD_JUMP_MS = 300;

const PLAYER_PROPS = {
	autoCloseTimeout: 5000,
	jumpBy: JUMP_SECONDS,
	noAutoPlay: false,
	// Keep the transport bar closed on arrival: while hidden, left/right page between media
	// (intercepted by MediaViewer); OK/down opens it and left/right become seek again.
	noAutoShowMediaControls: true,
	// Shown for some presses of Play and not for others, in the corner of the position.
	noMiniFeedback: true,
	spotlightDisabled: false,
	backButtonAriaLabel: HIDDEN_BACK_LABEL,
};

export const [PLAY, PLAY_PAUSE] = [415, 179];
const [PAUSE, REWIND, FAST_FORWARD] = [19, 412, 417];

interface TransportBarProps {
	onInfo: () => void;
	/** From the player: once opened, the bar stays in the page. */
	visible?: boolean;
}

/** Sandstone's bar, with what Down leads to written below. What it takes from the player is in the other props. */
const TransportBar: React.FC<TransportBarProps> = ({onInfo, visible, ...props}) => {
	const t = useT();
	const handleKeyDown = useCallback((event: React.KeyboardEvent) => {
		if (event.key !== 'ArrowDown') return;
		// Spotlight listens on window.
		event.nativeEvent.stopImmediatePropagation();
		// Held, it has only just opened the bar.
		if (!isArrowHeld()) onInfo();
	}, [onInfo]);
	const barProps = {
		...props,
		visible,
		// The keys that change the speed are ours: see below.
		rateChangeDisabled: true,
		jumpBackwardIcon: 'jumpbackward10',
		jumpForwardIcon: 'jumpforward10',
		jumpBackwardAriaLabel: t('videoBackward'),
		jumpForwardAriaLabel: t('videoForward'),
		onKeyDownFromMediaButtons: handleKeyDown,
	};
	return (
		<>
			<MediaControls {...(barProps as any)} />
			<div className={visible ? css.infoHint : `${css.infoHint} ${css.invisible}`} onClick={onInfo}>
				{t('viewerInfo')}
				<Icon size="tiny">arrowsmalldown</Icon>
			</div>
		</>
	);
};
TransportBar.displayName = 'TransportBar';

export const VideoPlayer: React.FC<VideoPlayerProps> = ({src, onControlsAvailable, onError, onInfo, isCovered, apiRef}) => {
	const sourceRef = useRef<HTMLSourceElement>(null);
	// Reached through its source: Sandstone's getVideoNode() returns its Media component, not the node.
	const getVideo = () => sourceRef.current?.parentElement as HTMLVideoElement | null | undefined;

	// Neither React nor Sandstone unloads the element on unmount: a video left while it is still
	// loading would stay alive, player included. Without a source, load() drops everything and
	// reports no error.
	useEffect(() => {
		const video = getVideo();
		return () => {
			if (!video) return;
			video.textContent = '';
			video.load();
		};
	}, []);

	// The element is the same for the videos that follow one another.
	useEffect(() => {
		const video = getVideo();
		if (video) video.autoplay = true;
	}, [src]);

	// Sandstone only hears the media keys of the remote once its bar has been opened. And it winds a video by changing its
	// speed: webOS then starts again from an earlier picture, 3 to 6 s back, as it does when the speed is back to normal.
	useEffect(() => {
		let jumpedAt = -Infinity;
		const handleKeyDown = ({keyCode, repeat}: KeyboardEvent) => {
			const [player, video] = [apiRef.current, getVideo()];
			if (!player || !video) return;
			if (keyCode === REWIND || keyCode === FAST_FORWARD) {
				// Goes on as long as the key is held.
				if (repeat && performance.now() - jumpedAt < HELD_JUMP_MS) return;
				jumpedAt = performance.now();
				player.jump(keyCode === REWIND ? -JUMP_SECONDS : JUMP_SECONDS);
				player.showControls();
				return;
			}
			if (repeat || (keyCode !== PLAY && keyCode !== PAUSE && keyCode !== PLAY_PAUSE)) return;
			let plays = keyCode === PLAY || (keyCode === PLAY_PAUSE && player.getMediaState().paused);
			if (!(plays ? player.play() : player.pause())) {
				// The video loads: it starts by itself once it is ready, unless it is told not to.
				plays = keyCode === PLAY || (keyCode === PLAY_PAUSE && !video.autoplay);
				video.autoplay = plays;
			}
			if (!plays) player.showControls();
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	}, [apiRef]);

	const playerProps = {...PLAYER_PROPS, disabled: isCovered, mediaControlsComponent: <TransportBar onInfo={onInfo} />, onControlsAvailable, onError, ref: apiRef};
	return (
		<SandstoneVideoPlayer {...(playerProps as any)} className={css.viewerMedia}>
			{/* Keyed: an error still on its way for the previous video leaves with its element. */}
			<source key={src} ref={sourceRef} src={src} type="video/mp4" />
		</SandstoneVideoPlayer>
	);
};

VideoPlayer.displayName = 'VideoPlayer';
