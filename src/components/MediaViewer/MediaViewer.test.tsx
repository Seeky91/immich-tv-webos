import React from 'react';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {FloatingLayerDecorator} from '@enact/ui/FloatingLayer';
import {spottableClass} from '@enact/spotlight/Spottable';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {TimelineAsset} from '../../domain/types';
import {photoDetails, videoAutoplay} from '../../utils/settings';
import {MediaViewer} from './MediaViewer';

const asset = (id: string, type: TimelineAsset['type']): TimelineAsset => ({id, type, ratio: 1.5, localDateTime: '2026-09-19T10:00:00.000Z', durationSeconds: null, city: null});
const repository = {previewUrl: (id: string) => `/preview/${id}`, thumbnailUrl: (id: string) => `/thumbnail/${id}`, videoPlaybackUrl: (id: string) => `/video/${id}`} as PhotoRepository;
const assets = [asset('a', 'IMAGE'), asset('b', 'IMAGE'), asset('v', 'VIDEO'), asset('w', 'VIDEO')];
const getAssetAt = (index: number) => assets[index] ?? null;
const onNavigate = jest.fn();
const onClose = jest.fn();
const onStartSlideshow = jest.fn();
let load: jest.SpyInstance;
let play: jest.SpyInstance;
let pause: jest.SpyInstance;

const video = () => document.querySelector('video');

// Tooltips open in a layer the app's theme provides.
const Layer = FloatingLayerDecorator('div') as React.ComponentType<{children: React.ReactNode}>;
const viewer = (index: number, position = '') => (
	<RepositoryProvider repository={repository}>
		<Layer>
			<MediaViewer
				getAssetAt={getAssetAt}
				totalCount={assets.length}
				currentIndex={index}
				position={position}
				onClose={onClose}
				onNavigate={onNavigate}
				onStartSlideshow={onStartSlideshow}
			/>
		</Layer>
	</RepositoryProvider>
);
const picture = (size: string) => screen.queryAllByAltText('').find((img) => img.getAttribute('src')!.startsWith(`/${size}/`)) ?? null;
const photo = () => picture('preview');
const thumbnail = () => picture('thumbnail');
const source = () => document.querySelector('source');
const PHOTO_MESSAGE = 'This photo can’t be displayed';
const VIDEO_MESSAGE = 'This video can’t be played';
const stage = () => document.querySelector('[data-spotlight-id="media-viewer-stage"]');
const retry = () => screen.queryByRole('button', {name: 'Try again'});

beforeAll(() => {
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	load = jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
	play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterAll(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
});
beforeEach(() => jest.clearAllMocks());

describe('keys', () => {
	const press = (key: string) => fireEvent.keyDown(document.activeElement!, {key, keyCode: {ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, GoBack: 461, Enter: 13}[key]});
	const actions = () => within(document.querySelector<HTMLElement>('[data-spotlight-id="media-viewer-actions"]')!).getAllByRole('button');
	const isBarHidden = () => !!document.querySelector('.chrome.hidden');
	const goIdle = () => act(() => { jest.advanceTimersByTime(4000); });

	beforeEach(() => {
		jest.useFakeTimers();
		Spotlight.setPointerMode(false);
	});
	afterEach(() => jest.useRealTimers());

	test('left and right turn the pages, and stop at both ends', () => {
		const {rerender} = render(viewer(1));
		expect(document.activeElement).toBe(stage());
		press('ArrowLeft');
		press('ArrowRight');
		expect(onNavigate.mock.calls).toEqual([['prev'], ['next']]);

		onNavigate.mockClear();
		rerender(viewer(0));
		press('ArrowLeft');
		rerender(viewer(assets.length - 1));
		press('ArrowRight');
		expect(onNavigate).not.toHaveBeenCalled();
	});

	test('down goes to the action bar, where left and right move between its buttons, and up leaves it', () => {
		render(viewer(1));
		// Side by side, for Spotlight's geometry: jsdom has none.
		actions().forEach((button, i) => { button.getBoundingClientRect = () => ({left: 100 * i, right: 100 * i + 80, top: 0, bottom: 80, width: 80, height: 80} as DOMRect); });
		press('ArrowDown');
		expect(document.activeElement).toBe(actions()[0]);
		press('ArrowRight');
		expect(document.activeElement).toBe(actions()[1]);
		press('ArrowDown');
		expect(document.activeElement).toBe(actions()[1]);
		press('ArrowLeft');
		press('ArrowLeft');
		expect(document.activeElement).toBe(actions()[0]);
		expect(onNavigate).not.toHaveBeenCalled();

		press('ArrowUp');
		expect(document.activeElement).toBe(stage());
		press('ArrowRight');
		expect(onNavigate.mock.calls).toEqual([['next']]);
	});

	test('the bar gives the infos, starts the slideshow, turns the photo and closes the viewer, in this order', () => {
		render(viewer(1));
		expect(actions().map((button) => button.getAttribute('aria-label'))).toEqual(['Info', 'Slideshow', 'Rotate', 'Close']);
		const [, slideshow, rotate, close] = actions();
		const turns = [1, 2, 3, 4].map(() => {
			fireEvent.click(rotate!);
			return photo()!.style.transform;
		});
		expect(turns).toEqual(['rotate(90deg)', 'rotate(180deg)', 'rotate(270deg)', '']);
		expect(onStartSlideshow).not.toHaveBeenCalled();
		fireEvent.click(slideshow!);
		expect(onStartSlideshow).toHaveBeenCalledTimes(1);
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(close!);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	test('the bar fades out and gives the focus back; the key that brings it back does nothing else', () => {
		render(viewer(1));
		press('ArrowDown');
		goIdle();
		expect(isBarHidden()).toBe(true);
		expect(document.activeElement).toBe(stage());

		// Turning the pages leaves it hidden.
		press('ArrowRight');
		expect(isBarHidden()).toBe(true);
		press('ArrowDown');
		expect(isBarHidden()).toBe(false);
		expect(document.activeElement).toBe(stage());
		press('ArrowDown');
		expect(document.activeElement).toBe(actions()[0]);
	});

	test('back closes the viewer, from the action bar too', () => {
		render(viewer(1));
		press('GoBack');
		press('ArrowDown');
		press('GoBack');
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	test('a video that plays has the date and the position only, which fade out; up brings them back', () => {
		render(viewer(2, '3 / 4'));
		expect(isBarHidden()).toBe(false);
		expect(within(document.querySelector<HTMLElement>('.chrome')!).queryAllByRole('button')).toEqual([]);
		goIdle();
		expect(isBarHidden()).toBe(true);

		const focused = document.activeElement;
		press('ArrowUp');
		expect(isBarHidden()).toBe(false);
		press('ArrowUp');
		expect(document.activeElement).toBe(focused);
		press('ArrowLeft');
		press('ArrowRight');
		expect(onNavigate.mock.calls).toEqual([['prev'], ['next']]);
		goIdle();
		expect(isBarHidden()).toBe(true);
		press('GoBack');
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	test.each(['Enter', 'ArrowDown'])('%s opens the bar of a video, with the date for as long as it is there', (key) => {
		render(viewer(2));
		goIdle();
		press(key);
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Pause'}));
		expect(screen.getByRole('button', {name: 'Go back 10 seconds'})).toBeTruthy();
		expect(screen.getByRole('button', {name: 'Go forward 10 seconds'})).toBeTruthy();
		expect(isBarHidden()).toBe(false);
		press('ArrowRight');
		expect(onNavigate).not.toHaveBeenCalled();

		press('GoBack');
		expect(isBarHidden()).toBe(true);
		press('ArrowRight');
		expect(onNavigate.mock.calls).toEqual([['next']]);
		expect(onClose).not.toHaveBeenCalled();
		press('GoBack');
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	test('the date leaves with the bar of a video that closes by itself', () => {
		render(viewer(2));
		press('Enter');
		act(() => { jest.advanceTimersByTime(4999); });
		expect(isBarHidden()).toBe(false);
		act(() => { jest.advanceTimersByTime(1); });
		expect(isBarHidden()).toBe(true);
	});
});

test('the photos on both sides are asked for ahead, not the videos', () => {
	const asked: string[] = [];
	jest.spyOn(window, 'Image').mockImplementation(() => Object.defineProperty({}, 'src', {
		set: (url: string) => {
			asked.push(url);
		},
	}) as HTMLImageElement);
	const {rerender} = render(viewer(1));
	expect(asked).toEqual(['/preview/a']);
	rerender(viewer(0));
	expect(asked).toEqual(['/preview/a', '/preview/b']);
	(window.Image as unknown as jest.SpyInstance).mockRestore();
});

test('a pointer has an arrow on each side to turn the pages, except past the ends', () => {
	const {rerender} = render(viewer(0));
	expect(screen.queryByRole('button', {name: 'Previous'})).toBeNull();
	fireEvent.click(screen.getByRole('button', {name: 'Next'}));
	expect(onNavigate.mock.calls).toEqual([['next']]);
	rerender(viewer(1));
	fireEvent.click(screen.getByRole('button', {name: 'Previous'}));
	expect(onNavigate.mock.calls).toEqual([['next'], ['prev']]);
	rerender(viewer(3));
	expect(screen.queryByRole('button', {name: 'Next'})).toBeNull();
});

describe('media keys of the remote, on a video whose bar has never been opened', () => {
	const press = (keyCode: number) => {
		fireEvent.keyDown(document.activeElement!, {keyCode});
		fireEvent.keyUp(document.activeElement!, {keyCode});
	};
	const [PLAY, PAUSE, PLAY_PAUSE, REWIND, FAST_FORWARD] = [415, 19, 179, 412, 417];
	const isBarOpen = () => !!screen.queryByLabelText('Pause') || !!screen.queryByLabelText('Play');

	const openVideo = (time: number) => {
		render(viewer(2));
		Object.defineProperties(video()!, {duration: {value: 60}, readyState: {value: 4}});
		video()!.currentTime = time;
		fireEvent.loadStart(video()!);
		fireEvent.playing(video()!);
		play.mockClear();
		pause.mockClear();
	};

	test('Play and Pause act at once; a pause shows where the video stands', () => {
		openVideo(20);
		expect(isBarOpen()).toBe(false);
		press(PLAY);
		expect(play).toHaveBeenCalled();
		expect(isBarOpen()).toBe(false);
		press(PAUSE);
		expect(pause).toHaveBeenCalled();
		expect(isBarOpen()).toBe(true);
	});

	test('one key for both does one, then the other', () => {
		openVideo(20);
		jest.spyOn(video()!, 'paused', 'get').mockReturnValue(false);
		fireEvent.playing(video()!);
		press(PLAY_PAUSE);
		expect(pause).toHaveBeenCalled();
		expect(play).not.toHaveBeenCalled();
		jest.spyOn(video()!, 'paused', 'get').mockReturnValue(true);
		fireEvent.pause(video()!);
		press(PLAY_PAUSE);
		expect(play).toHaveBeenCalled();
	});

	// Sandstone refuses both until then. The element starts by itself if it says so once it is ready.
	test.each([['Pause', PAUSE], ['one key for both', PLAY_PAUSE]])('%s keeps a video that loads from starting, until Play; the next one starts', (_, key) => {
		const {rerender} = render(viewer(2));
		expect(video()!.autoplay).toBe(true);
		press(key);
		expect(video()!.autoplay).toBe(false);
		expect(isBarOpen()).toBe(true);
		press(key === PAUSE ? PLAY : key);
		expect(video()!.autoplay).toBe(true);
		press(key);
		rerender(viewer(3));
		expect(video()!.autoplay).toBe(true);
	});

	test.each([
		['fast forward', FAST_FORWARD, 0, [10, 20, 30, 40]],
		['rewind', REWIND, 50, [40, 30, 20, 10]],
	])('%s held goes on jumping, about three times a second', (_, key, from, reached) => {
		jest.useFakeTimers();
		openVideo(from);
		const positions: number[] = [];
		for (let i = 0; i < 10; i++) {
			fireEvent.keyDown(document.activeElement!, {keyCode: key, repeat: i > 0});
			fireEvent.timeUpdate(video()!);
			positions.push(video()!.currentTime);
			jest.advanceTimersByTime(100);
		}
		expect(positions.filter((position, i) => position !== positions[i - 1])).toEqual(reached);
		jest.useRealTimers();
	});

	test('each press of fast forward jumps, however quick', () => {
		openVideo(0);
		for (const reached of [10, 20, 30]) {
			press(FAST_FORWARD);
			expect(video()!.currentTime).toBe(reached);
			fireEvent.timeUpdate(video()!);
		}
	});

	test('Pause held acts once', () => {
		openVideo(0);
		for (const repeat of [false, true, true]) fireEvent.keyDown(document.activeElement!, {keyCode: PAUSE, repeat});
		expect(pause).toHaveBeenCalledTimes(1);
	});

	// A change of speed sends webOS back to an earlier picture, once when it starts and once when it ends.
	test.each([
		['fast forward', FAST_FORWARD, 30],
		['rewind', REWIND, 10],
	])('%s jumps, bar closed or open, without changing the speed', (_, key, reached) => {
		openVideo(20);
		const setSpeed = jest.spyOn(video()!, 'playbackRate', 'set');
		press(key);
		expect(video()!.currentTime).toBe(reached);
		expect(isBarOpen()).toBe(true);
		fireEvent.timeUpdate(video()!);
		press(key);
		expect(video()!.currentTime).toBe(20 + 2 * (reached - 20));
		press(PLAY);
		expect(video()!.currentTime).toBe(20 + 2 * (reached - 20));
		expect(setSpeed).not.toHaveBeenCalled();
	});
});

describe('videos that wait for OK', () => {
	const press = (key: string, keyCode: number) => {
		fireEvent.keyDown(document.activeElement!, {key, keyCode});
		fireEvent.keyUp(document.activeElement!, {key, keyCode});
	};
	const pressOk = () => press('Enter', 13);

	beforeEach(() => {
		jest.useFakeTimers();
		Spotlight.setPointerMode(false);
		videoAutoplay.set(false);
	});
	afterEach(() => {
		videoAutoplay.set(true);
		jest.useRealTimers();
	});

	test.each([0, 4000])('show their picture until then, %s ms after the page turned', (wait) => {
		render(viewer(2));
		act(() => { jest.advanceTimersByTime(wait); });
		expect(video()).toBeNull();
		expect(photo()!.getAttribute('src')).toBe('/preview/v');
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Play the video'}));
		pressOk();
		expect(source()!.getAttribute('src')).toBe('/video/v');
		expect(stage()).toBeNull();
	});

	test.each([['Play', 415, 0], ['Play', 415, 4000], ['one key for play and pause', 179, 0]])('%s (%s) does as OK, %s ms after the page turned', (_, key, wait) => {
		render(viewer(2));
		act(() => { jest.advanceTimersByTime(wait); });
		press('', 19);
		expect(video()).toBeNull();
		play.mockClear();
		press('', key);
		expect(source()!.getAttribute('src')).toBe('/video/v');
		// The player does not take the same press for a pause.
		expect(pause).not.toHaveBeenCalled();
		expect(screen.queryByLabelText('Play')).toBeNull();
	});

	test('wait again when the user comes back to them, and the next one waits too', () => {
		const {rerender} = render(viewer(2));
		pressOk();
		rerender(viewer(3));
		expect(video()).toBeNull();
		expect(photo()!.getAttribute('src')).toBe('/preview/w');
		rerender(viewer(2));
		expect(video()).toBeNull();
	});

	test('left and right still turn the pages, and the bar has no Rotate', () => {
		render(viewer(2));
		press('ArrowRight', 39);
		press('ArrowLeft', 37);
		expect(onNavigate.mock.calls).toEqual([['next'], ['prev']]);
		press('ArrowDown', 40);
		expect(within(document.activeElement!.parentElement!).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Info', 'Slideshow', 'Close']);
	});

	test('a picture that is missing does not keep the video from playing', () => {
		render(viewer(2));
		fireEvent.error(photo()!);
		expect(screen.queryByText(VIDEO_MESSAGE)).toBeNull();
		pressOk();
		expect(video()).not.toBeNull();
		fireEvent.error(source()!);
		expect(screen.getByText(VIDEO_MESSAGE)).toBeTruthy();
	});
});

test('the date and the place show only if the user wants them, the position always does', () => {
	const {rerender} = render(viewer(0));
	expect(document.querySelector('.info')).not.toBeNull();
	act(() => photoDetails.set(false));
	expect(document.querySelector('.info')).toBeNull();
	rerender(viewer(2, '3 / 4'));
	expect(document.querySelector('.info')).toBeNull();
	expect(screen.getByText('3 / 4')).toBeTruthy();
	act(() => photoDetails.set(true));
	expect(document.querySelector('.info')).not.toBeNull();
});

test('a photo that fails gives way to a message, for that photo only', () => {
	const {rerender} = render(viewer(0));
	fireEvent.error(photo()!);
	expect(screen.getByText(PHOTO_MESSAGE)).toBeTruthy();
	expect(photo()).toBeNull();

	rerender(viewer(1));
	expect(screen.queryByText(PHOTO_MESSAGE)).toBeNull();
	expect(photo()!.getAttribute('src')).toBe('/preview/b');

	// Coming back tries again.
	rerender(viewer(0));
	expect(photo()!.getAttribute('src')).toBe('/preview/a');
});

test('trying again asks for the photo once more, with its thumbnail there all along', () => {
	render(viewer(0));
	// Fails with the focus in the bar, which goes away.
	fireEvent.keyDown(window, {key: 'ArrowDown', keyCode: 40});
	const failed = photo()!;
	fireEvent.error(failed);
	const dimmed = thumbnail()!;
	expect(dimmed.getAttribute('src')).toBe('/thumbnail/a');
	expect(dimmed.classList.contains('dim')).toBe(true);
	expect(screen.queryByText('Loading')).toBeNull();
	for (const [key, keyCode] of [['ArrowDown', 40], ['ArrowUp', 38]] as const) {
		fireEvent.keyDown(retry()!, {key, keyCode});
		expect(document.activeElement).toBe(retry());
	}

	fireEvent.click(retry()!);
	expect(screen.queryByText(PHOTO_MESSAGE)).toBeNull();
	expect(photo()).not.toBe(failed);
	expect(photo()!.getAttribute('src')).toBe('/preview/a');
	expect(thumbnail()).toBe(dimmed);
	expect(dimmed.classList.contains('dim')).toBe(false);
	expect(screen.getByText('Loading')).toBeTruthy();
	expect(document.activeElement).toBe(stage());
	fireEvent.keyDown(stage()!, {key: 'ArrowRight', keyCode: 39});
	expect(onNavigate.mock.calls).toEqual([['next']]);

	fireEvent.load(photo()!);
	expect(thumbnail()).toBeNull();
	expect(screen.queryByText('Loading')).toBeNull();
});

describe('a photo on its way', () => {
	const isAnnounced = () => !!screen.queryByText('Loading');
	const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test('changes nothing on screen when it comes in time', () => {
		render(viewer(0, '1 / 4'));
		wait(399);
		expect(thumbnail()).toBeNull();
		expect(isAnnounced()).toBe(false);
		fireEvent.load(photo()!);
		jest.spyOn(photo() as HTMLImageElement, 'complete', 'get').mockReturnValue(true);
		wait(10000);
		expect(thumbnail()).toBeNull();
		expect(isAnnounced()).toBe(false);
		expect(screen.getByText('1 / 4')).toBeTruthy();
	});

	test('is announced when it is late, and its thumbnail covers the previous one as soon as it is there', () => {
		const {rerender} = render(viewer(0, '1 / 4'));
		fireEvent.load(photo()!);
		rerender(viewer(1, '2 / 4'));
		wait(400);
		expect(isAnnounced()).toBe(true);
		// At the same place.
		expect(screen.queryByText('2 / 4')).toBeNull();
		expect(thumbnail()!.getAttribute('src')).toBe('/thumbnail/b');
		const cover = thumbnail()!.parentElement!;
		expect(cover.classList.contains('invisible')).toBe(true);
		fireEvent.load(thumbnail()!);
		expect(cover.classList.contains('invisible')).toBe(false);

		fireEvent.load(photo()!);
		expect(thumbnail()).toBeNull();
		expect(isAnnounced()).toBe(false);
		expect(screen.getByText('2 / 4')).toBeTruthy();
	});

	test('gives way to the thumbnail of the next one, never to an older photo', () => {
		const {rerender} = render(viewer(1));
		wait(400);
		fireEvent.load(thumbnail()!);
		const cover = thumbnail()!.parentElement!;
		rerender(viewer(0));
		expect(thumbnail()!.getAttribute('src')).toBe('/thumbnail/a');
		expect(thumbnail()!.parentElement).toBe(cover);
		expect(cover.classList.contains('invisible')).toBe(false);
		// Nothing of it is left over a video that plays, nor after it.
		rerender(viewer(2));
		expect(thumbnail()).toBeNull();
		rerender(viewer(1));
		expect(isAnnounced()).toBe(false);
	});

	test('keeps its thumbnail until it is decoded, unless the user has gone on', async () => {
		let decoded = () => {};
		const decode = jest.fn(() => new Promise<void>((resolve) => { decoded = resolve; }));
		Object.assign(HTMLImageElement.prototype, {decode});
		const {rerender} = render(viewer(0));
		wait(400);
		fireEvent.load(photo()!);
		expect(decode).toHaveBeenCalledTimes(1);
		expect(isAnnounced()).toBe(true);
		rerender(viewer(1));
		await act(async () => decoded());
		expect(isAnnounced()).toBe(true);
		fireEvent.load(photo()!);
		await act(async () => decoded());
		expect(isAnnounced()).toBe(false);
		delete (HTMLImageElement.prototype as {decode?: unknown}).decode;
	});

	test('gives its position back when it fails in the end', () => {
		render(viewer(0, '1 / 4'));
		wait(400);
		expect(screen.queryByText('1 / 4')).toBeNull();
		fireEvent.error(photo()!);
		expect(screen.getByText('1 / 4')).toBeTruthy();
		fireEvent.click(retry()!);
		expect(screen.queryByText('1 / 4')).toBeNull();
		fireEvent.error(photo()!);
		expect(screen.getByText('1 / 4')).toBeTruthy();
	});

	test('is not waited for when it stands for a video, which plays on OK', () => {
		videoAutoplay.set(false);
		render(viewer(2));
		wait(400);
		expect(isAnnounced()).toBe(true);
		fireEvent.error(photo()!);
		expect(isAnnounced()).toBe(false);
		expect(retry()).toBeNull();
		act(() => videoAutoplay.set(true));
	});
});

test.each([
	['source', () => source()!],
	['playback', () => document.querySelector('video')!],
])('a video whose %s fails gives way to a message, with the keys of a photo', (_, failing) => {
	const {rerender} = render(viewer(2));
	expect(source()!.getAttribute('src')).toBe('/video/v');
	fireEvent.error(failing());
	expect(screen.getByText(VIDEO_MESSAGE)).toBeTruthy();
	expect(document.querySelector('video')).toBeNull();
	expect(document.activeElement).toBe(retry());

	fireEvent.keyDown(window, {key: 'ArrowRight', keyCode: 39});
	fireEvent.keyDown(window, {key: 'ArrowLeft', keyCode: 37});
	expect(onNavigate.mock.calls).toEqual([['next'], ['prev']]);
	fireEvent.keyDown(window, {key: 'GoBack', keyCode: 461});
	expect(onClose).toHaveBeenCalledTimes(1);

	rerender(viewer(3));
	expect(screen.queryByText(VIDEO_MESSAGE)).toBeNull();
	expect(source()!.getAttribute('src')).toBe('/video/w');
});

test('a video that failed with its bar open starts again with it closed: right turns the page, back leaves', () => {
	render(viewer(2));
	const press = (key: string, keyCode: number) => fireEvent.keyDown(document.activeElement!, {key, keyCode});
	press('Enter', 13);
	press('ArrowRight', 39);
	expect(onNavigate).not.toHaveBeenCalled();
	fireEvent.error(source()!);
	fireEvent.click(retry()!);
	expect(video()).not.toBeNull();
	press('ArrowRight', 39);
	expect(onNavigate).toHaveBeenCalledTimes(1);
	press('GoBack', 461);
	expect(onClose).toHaveBeenCalledTimes(1);
});

test('a late failure of the previous video does not condemn the one that replaced it', () => {
	const {rerender} = render(viewer(2));
	const previous = source()!;
	rerender(viewer(3));
	fireEvent.error(previous);
	expect(screen.queryByText(VIDEO_MESSAGE)).toBeNull();
});

test('a video left behind is unloaded without a message, and plays again when reopened', () => {
	const {rerender} = render(viewer(2));
	const left = video()!;
	load.mockClear();

	rerender(viewer(1));
	expect(load.mock.contexts).toEqual([left]);
	expect(left.querySelector('source')).toBeNull();
	fireEvent.error(left);
	expect(photo()!.getAttribute('src')).toBe('/preview/b');
	expect(screen.queryByText(VIDEO_MESSAGE)).toBeNull();
	expect(onClose).not.toHaveBeenCalled();

	rerender(viewer(2));
	expect(video()).not.toBe(left);
	expect(source()!.getAttribute('src')).toBe('/video/v');
	fireEvent.error(left);
	expect(screen.queryByText(VIDEO_MESSAGE)).toBeNull();
});

test('closing the viewer unloads the video on screen, be it the second in a row', () => {
	const {rerender, unmount} = render(viewer(2));
	rerender(viewer(3));
	const shown = video()!;
	expect(source()!.getAttribute('src')).toBe('/video/w');
	load.mockClear();
	unmount();
	expect(load.mock.contexts).toEqual([shown]);
	expect(shown.querySelector('source')).toBeNull();
});

describe('layer of its own for the photos Chromium would shrink on the CPU', () => {
	// What the browser knows of the preview; null while it loads.
	let preview: [number, number] | null = null;
	const hasLayer = () => photo()!.style.willChange === 'transform';
	const openWithRatio = (ratio: number) => {
		assets[0] = {...asset('a', 'IMAGE'), ratio};
		return render(viewer(0));
	};

	beforeEach(() => {
		preview = null;
		Object.assign(window, {innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1});
		jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(() => !!preview);
		jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockImplementation(() => preview?.[0] ?? 0);
		jest.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockImplementation(() => preview?.[1] ?? 0);
	});
	afterAll(() => {
		assets[0] = asset('a', 'IMAGE');
	});

	test.each([
		['9:16 portrait', 0.5625, true],
		['2:3 portrait', 0.667, false],
		['2:3 portrait, ratio rounded down', 0.666, false],
		['3:4 portrait', 0.75, false],
		['16:9 landscape', 1.778, false],
		['panorama', 3, true],
		['very long panorama', 5, false],
	])('while the preview loads, its ratio tells: %s', (_, ratio, expected) => {
		openWithRatio(ratio);
		expect(hasLayer()).toBe(expected);
	});

	test.each<[string, number, [number, number], boolean]>([
		['3:4 portrait from a server set to larger previews', 0.75, [2160, 2880], true],
		['9:16 portrait from a server set to smaller previews', 0.5625, [720, 1280], false],
		['2:3 portrait whose ratio is that of the uncropped photo, height rounded up', 0.5625, [1440, 2161], false],
		['portrait whose ratio comes before its orientation', 1.778, [1440, 2560], true],
	])('once it is loaded, its size decides: %s', (_, ratio, size, expected) => {
		openWithRatio(ratio);
		expect(hasLayer()).toBe(!expected);
		preview = size;
		fireEvent.load(photo()!);
		expect(hasLayer()).toBe(expected);
	});

	// Same ratio for both photos: only their previews tell them apart.
	test('a preloaded preview is right from the start, and the next photo starts over', () => {
		preview = [1440, 2560];
		const {rerender} = openWithRatio(assets[1]!.ratio);
		expect(hasLayer()).toBe(true);
		preview = [2160, 1440];
		rerender(viewer(1));
		expect(hasLayer()).toBe(false);
	});

	test('the photo still on screen keeps its layer until the next one is loaded', () => {
		preview = [1440, 2560];
		const {rerender} = openWithRatio(0.5625);
		preview = null;
		rerender(viewer(1));
		expect(hasLayer()).toBe(true);
		preview = [2160, 1440];
		fireEvent.load(photo()!);
		expect(hasLayer()).toBe(false);
	});

	test('a photo turned by the user counts as it stands on screen', () => {
		preview = [2560, 1440];
		openWithRatio(1.778);
		const rotate = screen.getByRole('button', {name: 'Rotate'});
		expect(hasLayer()).toBe(false);
		fireEvent.click(rotate);
		expect(photo()!.style.transform).toBe('rotate(90deg)');
		expect(hasLayer()).toBe(true);
		fireEvent.click(rotate);
		expect(hasLayer()).toBe(false);
	});

	test('a screen with twice as many pixels does not shrink a 9:16 portrait by half', () => {
		Object.assign(window, {devicePixelRatio: 2});
		preview = [1440, 2560];
		openWithRatio(0.5625);
		expect(hasLayer()).toBe(false);
	});
});
