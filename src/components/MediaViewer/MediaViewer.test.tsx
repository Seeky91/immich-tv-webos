import React from 'react';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {TimelineAsset} from '../../domain/types';
import {rotateClockwise} from '../../utils/rotationStore';
import {MediaViewer} from './MediaViewer';

const asset = (id: string, type: TimelineAsset['type']): TimelineAsset => ({id, type, ratio: 1.5, localDateTime: '2026-09-19T10:00:00.000Z', durationSeconds: null});
const repository = {previewUrl: (id: string) => `/preview/${id}`, videoPlaybackUrl: (id: string) => `/video/${id}`} as PhotoRepository;
const assets = [asset('a', 'IMAGE'), asset('b', 'IMAGE'), asset('v', 'VIDEO'), asset('w', 'VIDEO')];
const getAssetAt = (index: number) => assets[index] ?? null;
const onNavigate = jest.fn();
const onClose = jest.fn();
let load: jest.SpyInstance;

const video = () => document.querySelector('video');

const viewer = (index: number) => (
	<RepositoryProvider repository={repository}>
		<MediaViewer
			getAssetAt={getAssetAt}
			totalCount={assets.length}
			currentIndex={index}
			position=""
			onClose={onClose}
			onNavigate={onNavigate}
			onStartSlideshow={jest.fn()}
		/>
	</RepositoryProvider>
);
const photo = () => screen.queryByAltText('');
const source = () => document.querySelector('source');
const PHOTO_MESSAGE = 'This photo can’t be displayed.';
const VIDEO_MESSAGE = 'This video can’t be played.';
const stage = () => document.querySelector('[data-spotlight-id="media-viewer-stage"]');

beforeAll(() => {
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	load = jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
	jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterAll(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
});
beforeEach(() => jest.clearAllMocks());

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

test.each([
	['source', () => source()!],
	['playback', () => document.querySelector('video')!],
])('a video whose %s fails gives way to a message, with the keys of a photo', (_, failing) => {
	const {rerender} = render(viewer(2));
	expect(source()!.getAttribute('src')).toBe('/video/v');
	fireEvent.error(failing());
	expect(screen.getByText(VIDEO_MESSAGE)).toBeTruthy();
	expect(document.querySelector('video')).toBeNull();
	expect(document.activeElement).toBe(stage());

	fireEvent.keyDown(window, {key: 'ArrowRight', keyCode: 39});
	fireEvent.keyDown(window, {key: 'ArrowLeft', keyCode: 37});
	expect(onNavigate.mock.calls).toEqual([['next'], ['prev']]);
	fireEvent.keyDown(window, {key: 'GoBack', keyCode: 461});
	expect(onClose).toHaveBeenCalledTimes(1);

	rerender(viewer(3));
	expect(screen.queryByText(VIDEO_MESSAGE)).toBeNull();
	expect(source()!.getAttribute('src')).toBe('/video/w');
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
		Object.assign(window, {innerWidth: 1920, innerHeight: 1080});
		jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(() => !!preview);
		jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockImplementation(() => preview?.[0] ?? 0);
		jest.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockImplementation(() => preview?.[1] ?? 0);
	});
	afterAll(() => {
		assets[0] = asset('a', 'IMAGE');
	});

	test.each([
		['9:16 portrait', 0.5625, true],
		['2:3 portrait, ratio rounded', 0.667, true],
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
		['portrait whose ratio comes before its orientation', 1.778, [1440, 2560], true],
	])('once it is loaded, its size decides: %s', (_, ratio, size, expected) => {
		openWithRatio(ratio);
		expect(hasLayer()).toBe(!expected);
		preview = size;
		fireEvent.load(photo()!);
		expect(hasLayer()).toBe(expected);
	});

	test('a preloaded preview is right from the start, and the next photo starts over', () => {
		preview = [1440, 2560];
		const {rerender} = openWithRatio(1);
		expect(hasLayer()).toBe(true);
		preview = [2160, 1440];
		rerender(viewer(1));
		expect(hasLayer()).toBe(false);
	});

	test('a photo turned by the user counts as it stands on screen', () => {
		preview = [2560, 1440];
		openWithRatio(1.778);
		expect(hasLayer()).toBe(false);
		cleanup();
		rotateClockwise('a');
		render(viewer(0));
		expect(photo()!.style.transform).toBe('rotate(90deg)');
		expect(hasLayer()).toBe(true);
		cleanup();
		preview = [1440, 2560];
		render(viewer(0));
		expect(hasLayer()).toBe(false);
	});
});
