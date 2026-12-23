import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {TimelineAsset} from '../../domain/types';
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
