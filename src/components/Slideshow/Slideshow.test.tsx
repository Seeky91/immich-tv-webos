import {setFlagsFromString} from 'v8';
import {runInNewContext} from 'vm';
import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import {createSlideshowPlaylist, SlideshowPlaylist} from '../../domain/slideshow';
import type {TimelineAsset} from '../../domain/types';
import {slideshowSettings} from '../../hooks/useSlideshowSettings';
import {photoDetails} from '../../utils/settings';
import {Slideshow} from './Slideshow';

jest.mock('../../domain/slideshow', () => ({...jest.requireActual('../../domain/slideshow'), createSlideshowPlaylist: jest.fn()}));
let mockIsOsdVisible = true;
jest.mock('../../hooks/useAutoHideControls', () => ({useAutoHideControls: () => ({visible: mockIsOsdVisible})}));
jest.mock('../MediaInfo/MediaInfo', () => ({MediaInfo: () => null}));
jest.mock('../RoundButton', () => ({
	RoundButton: ({tooltipText, onClick}: {tooltipText: string; onClick: () => void}) => <button onClick={onClick}>{tooltipText}</button>,
}));

const photo = (id: string): TimelineAsset => ({id, type: 'IMAGE', ratio: 1.5, localDateTime: '2026-09-19', durationSeconds: null});
const repository = {previewUrl: (id: string) => `/preview/${id}`} as PhotoRepository;
const source = {assets: [photo('a'), photo('b')]};
const makePlaylist = () => ({next: jest.fn(), previous: jest.fn(), peek: jest.fn().mockResolvedValue(null), stop: jest.fn(), returnTo: jest.fn()});
let playlist: ReturnType<typeof makePlaylist>;
let preloads: HTMLImageElement[];

const mount = () => render(
	<RepositoryProvider repository={repository}>
		<Slideshow start={source.assets[0]!} source={source} onExit={jest.fn()} />
	</RepositoryProvider>
);
const load = async (image: HTMLImageElement) => { await act(async () => { image.dispatchEvent(new Event('load'));  }); };
const fail = async (image: HTMLImageElement) => { await act(async () => { image.dispatchEvent(new Event('error')); }); };
const wait = async (seconds: number) => { await act(async () => { jest.advanceTimersByTime(seconds * 1000); }); };
const shownUrls = () => screen.queryAllByAltText('').map(image => image.getAttribute('src'));
const showFirstPhoto = async () => {
	const view = mount();
	await waitFor(() => expect(preloads).toHaveLength(1));
	await load(preloads[0]!);
	await load(screen.getByAltText('') as HTMLImageElement);
	return view;
};
// Every image requested until the slideshow stops asking fails, as with the network down.
const failPending = async (from: number) => {
	let index = from;
	while (index < preloads.length) await fail(preloads[index++]!);
	return index;
};

beforeEach(() => {
	jest.useFakeTimers();
	slideshowSettings.set({intervalSeconds: 10, order: 'sequential'});
	mockIsOsdVisible = true;
	playlist = makePlaylist();
	(createSlideshowPlaylist as jest.Mock).mockReset().mockReturnValue(playlist);
	preloads = [];
	jest.spyOn(window, 'Image').mockImplementation(() => {
		const image = document.createElement('img');
		preloads.push(image);
		return image;
	});
});
afterEach(() => {
	jest.restoreAllMocks();
	jest.useRealTimers();
});

test('loads the initial photo and advances after its display interval', async () => {
	playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValueOnce(photo('b'));
	mount();
	await waitFor(() => expect(preloads).toHaveLength(1));
	expect(screen.queryByAltText('')).toBeNull();
	await load(preloads[0]!);
	const first = screen.getByAltText('');
	expect(first.getAttribute('src')).toBe('/preview/a');
	await load(first as HTMLImageElement);
	await act(async () => { jest.advanceTimersByTime(10000); });
	await load(preloads[1]!);
	expect(screen.getAllByAltText('').map(image => image.getAttribute('src'))).toContain('/preview/b');
});

// Otherwise Chromium 68 never tells that it is ready, and the slideshow stands still.
test('a picture stays in memory for as long as it is being decoded', async () => {
	jest.useRealTimers();
	setFlagsFromString('--expose_gc');
	const collectGarbage = runInNewContext('gc') as () => void;
	let picture: {deref: () => {onload: () => void} | undefined} | undefined;
	(window.Image as unknown as jest.SpyInstance).mockRestore();
	const {Image} = window;
	window.Image = function DecodedForever() {
		const image = {decode: () => new Promise(() => {})};
		picture = new (globalThis as any).WeakRef(image);
		return image;
	} as unknown as typeof Image;
	playlist.next.mockResolvedValue(photo('a'));
	mount();
	await waitFor(() => expect(picture).toBeDefined());
	await act(async () => { picture!.deref()!.onload(); });
	await new Promise((resolve) => setTimeout(resolve, 20));
	collectGarbage();
	window.Image = Image;
	expect(picture!.deref()).toBeDefined();
});

test('reports an empty playlist after the asynchronous load completes', async () => {
	playlist.next.mockResolvedValue(null);
	mount();
	expect(await screen.findByText('No photos to show.')).toBeTruthy();
});

test('retries an initial load failure, including a synchronous source exception', async () => {
	playlist.next.mockImplementationOnce(() => { throw new Error('Source unavailable'); }).mockResolvedValue(photo('a'));
	mount();
	await screen.findByText('Couldn’t load the photos. Trying again…');
	await act(async () => { jest.advanceTimersByTime(10000); });
	await load(preloads[0]!);
	expect(screen.getByAltText('').getAttribute('src')).toBe('/preview/a');
});

test('ignores a late preload from the previous playback order', async () => {
	playlist.next.mockResolvedValue(photo('a'));
	mount();
	await waitFor(() => expect(preloads).toHaveLength(1));
	const nextPlaylist = makePlaylist();
	nextPlaylist.next.mockResolvedValue(photo('b'));
	(createSlideshowPlaylist as jest.Mock).mockReturnValue(nextPlaylist);
	fireEvent.click(screen.getByRole('button', {name: 'Shuffle off'}));
	await waitFor(() => expect(preloads).toHaveLength(2));
	await load(preloads[1]!);
	await load(preloads[0]!);
	expect(screen.getAllByAltText('').map(image => image.getAttribute('src'))).toEqual(['/preview/b']);
});

test('an answer without any photo does not stop the slideshow for good', async () => {
	playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(photo('b'));
	await showFirstPhoto();
	await wait(10);
	await wait(10);
	await wait(20);
	expect(screen.queryByText('No photos to show.')).toBeNull();
	await load(preloads[1]!);
	expect(shownUrls()).toContain('/preview/b');
});

test('goes on by itself once the network is back, without hammering it meanwhile', async () => {
	let n = 0;
	playlist.next.mockImplementation(() => Promise.resolve(photo(`p${n++}`)));
	await showFirstPhoto();

	await wait(10);
	const afterFirstRound = await failPending(1);
	expect(afterFirstRound).toBe(7);
	expect(shownUrls()).toEqual(['/preview/p0']);
	expect(screen.queryByText('Couldn’t load the photos. Trying again…')).toBeNull();

	// Ten minutes of outage: one image at a time, further and further apart.
	let requested = afterFirstRound;
	for (let second = 0; second < 600; second++) {
		await wait(1);
		requested = await failPending(requested);
	}
	expect(requested - afterFirstRound).toBeLessThanOrEqual(12);

	await wait(60);
	expect(preloads.length).toBe(requested + 1);
	await load(preloads[requested]!);
	expect(shownUrls()).toContain(preloads[requested]!.getAttribute('src'));
});

test('says so when it cannot show any photo, and starts once one loads', async () => {
	let n = 0;
	playlist.next.mockImplementation(() => Promise.resolve(photo(`p${n++}`)));
	mount();
	await waitFor(() => expect(preloads).toHaveLength(1));
	const requested = await failPending(0);
	expect(screen.getByText('Couldn’t load the photos. Trying again…')).toBeTruthy();

	await wait(10);
	await load(preloads[requested]!);
	await load(screen.getByAltText('') as HTMLImageElement);
	expect(screen.queryByText('Couldn’t load the photos. Trying again…')).toBeNull();
});

test('a photo lost between its preload and its display does not stop the slideshow', async () => {
	playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValueOnce(photo('b')).mockResolvedValue(photo('c'));
	await showFirstPhoto();
	await wait(10);
	await load(preloads[1]!);
	await fail(screen.getAllByAltText('').find(image => image.getAttribute('src') === '/preview/b') as HTMLImageElement);
	expect(shownUrls()).toEqual(['/preview/a']);

	await wait(10);
	await load(preloads[2]!);
	expect(shownUrls()).toContain('/preview/c');
});

// As after the TV has slept: neither a photo nor an error.
describe('without any answer', () => {
	const isLetGo = (image: HTMLElement) => !image.hasAttribute('src');

	test('the photo is left out past a moment, and the slideshow goes on', async () => {
		playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValueOnce(photo('b')).mockResolvedValue(photo('c'));
		await showFirstPhoto();
		await wait(10);
		expect(preloads).toHaveLength(2);
		await wait(29);
		expect(isLetGo(preloads[1]!)).toBe(false);
		await wait(1);
		expect(isLetGo(preloads[1]!)).toBe(true);
		await load(preloads[2]!);
		expect(shownUrls()).toContain('/preview/c');
	});

	test('nor does the photo hold it once preloaded, when it has to be asked for again', async () => {
		playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValueOnce(photo('b')).mockResolvedValue(photo('c'));
		await showFirstPhoto();
		await wait(10);
		await load(preloads[1]!);
		const layer = screen.getAllByAltText('').find((image) => image.getAttribute('src') === '/preview/b')!;
		await wait(30);
		expect(isLetGo(layer)).toBe(true);
		expect(shownUrls()).toEqual(['/preview/a']);
		await wait(10);
		await load(preloads[2]!);
		expect(shownUrls()).toContain('/preview/c');
	});

	test('the photos on their way are let go once it closes', async () => {
		playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValue(photo('b'));
		playlist.peek.mockResolvedValue(photo('b'));
		const {unmount} = await showFirstPhoto();
		await wait(10);
		expect(preloads).toHaveLength(3);
		await load(preloads[2]!);
		const layer = screen.getAllByAltText('').find((image) => image.getAttribute('src') === '/preview/b')!;
		unmount();
		await wait(0);
		expect(isLetGo(preloads[1]!)).toBe(true);
		expect(isLetGo(layer)).toBe(true);
	});
});

test('the same photo coming up twice in a row does not stop the slideshow', async () => {
	playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValueOnce(photo('a')).mockResolvedValue(photo('b'));
	await showFirstPhoto();
	await wait(10);
	await load(preloads[1]!);
	await wait(10);
	expect(preloads).toHaveLength(3);
	await load(preloads[2]!);
	expect(shownUrls()).toContain('/preview/b');
});

test('stops its playlist when it closes, and when the order changes', async () => {
	playlist.next.mockResolvedValue(photo('a'));
	const {unmount} = mount();
	expect(playlist.stop).not.toHaveBeenCalled();
	const nextPlaylist = makePlaylist();
	nextPlaylist.next.mockResolvedValue(null);
	(createSlideshowPlaylist as jest.Mock).mockReturnValue(nextPlaylist);
	fireEvent.click(screen.getByRole('button', {name: 'Shuffle off'}));
	expect(playlist.stop).toHaveBeenCalled();
	await screen.findByText('No photos to show.');
	expect(nextPlaylist.stop).not.toHaveBeenCalled();
	unmount();
	expect(nextPlaylist.stop).toHaveBeenCalled();
});

test('asks for no other photo once closed, when the one on its way fails', async () => {
	playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValue(photo('b'));
	const {unmount} = await showFirstPhoto();
	await wait(10);
	expect(preloads).toHaveLength(2);
	unmount();
	await fail(preloads[1]!);
	expect(preloads).toHaveLength(2);
});

describe('after an outage', () => {
	// The first photo is on screen, then two rounds fail: the next attempt is 20 seconds away.
	const goThroughOutage = async () => {
		let n = 0;
		playlist.next.mockImplementation(() => Promise.resolve(photo(`p${n++}`)));
		const {unmount} = await showFirstPhoto();
		await wait(10);
		const requested = await failPending(1);
		await wait(10);
		return {unmount, requested: await failPending(requested)};
	};

	test('goes back to its normal pace', async () => {
		const {requested} = await goThroughOutage();
		await wait(20);
		await load(preloads[requested]!);
		await load(screen.getAllByAltText('').find((image) => image.getAttribute('src') === preloads[requested]!.getAttribute('src')) as HTMLImageElement);
		await wait(10);
		expect(preloads).toHaveLength(requested + 2);
	});

	test('asks for nothing while paused', async () => {
		const {requested} = await goThroughOutage();
		fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
		await wait(300);
		expect(preloads).toHaveLength(requested);
		fireEvent.click(screen.getByRole('button', {name: 'Play'}));
		await wait(20);
		expect(preloads).toHaveLength(requested + 1);
	});

	test('asks for nothing once closed', async () => {
		const {unmount, requested} = await goThroughOutage();
		unmount();
		await wait(300);
		expect(preloads).toHaveLength(requested);
	});
});

test('stays on the photo while paused', async () => {
	playlist.next.mockResolvedValueOnce(photo('a')).mockResolvedValue(photo('b'));
	await showFirstPhoto();
	fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
	await wait(300);
	expect(preloads).toHaveLength(1);
	fireEvent.click(screen.getByRole('button', {name: 'Play'}));
	await wait(10);
	expect(preloads).toHaveLength(2);
});

describe('while the next photo is on its way', () => {
	const previewOf = (id: string) => preloads.filter((image) => image.getAttribute('src') === `/preview/${id}`).pop()!;
	const front = () => document.querySelector('img.front')?.getAttribute('src');
	const show = async (id: string) => {
		await load(previewOf(id));
		for (const image of screen.queryAllByAltText('')) await load(image as HTMLImageElement);
	};
	const press = async (key: string, keyCode: number) => {
		fireEvent.keyDown(window, {key, keyCode});
		await wait(0);
	};
	const start = async () => {
		const photos = ['a', 'b', 'c', 'd'].map(photo);
		(createSlideshowPlaylist as jest.Mock).mockReturnValue(new SlideshowPlaylist(() => Promise.resolve(photos)));
		mount();
		await wait(0);
	};
	const open = async () => {
		await start();
		await show('a');
		expect(front()).toBe('/preview/a');
	};

	test('a pause keeps the one on screen, and that one comes once it goes on', async () => {
		await open();
		await wait(10);
		fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
		await show('b');
		expect(front()).toBe('/preview/a');

		fireEvent.click(screen.getByRole('button', {name: 'Play'}));
		await wait(10);
		await show('b');
		expect(front()).toBe('/preview/b');
	});

	test('a pause asks for no other if it fails', async () => {
		await open();
		await wait(10);
		fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
		const requested = preloads.length;
		for (const image of preloads.slice()) await fail(image);
		await wait(300);
		expect(preloads).toHaveLength(requested);
	});

	test.each(['fails', 'never answers'])('a pause leaves none out if it %s', async (outcome) => {
		await open();
		await wait(10);
		fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
		if (outcome === 'fails') for (const image of preloads.slice()) await fail(image);
		await wait(300);
		fireEvent.click(screen.getByRole('button', {name: 'Play'}));
		await wait(10);
		expect(preloads.pop()!.getAttribute('src')).toBe('/preview/b');
	});

	// As with a server that takes longer to send a photo than the slideshow shows one.
	test.each([['once', 1, 'b', 'c'], ['three times', 3, 'd', 'a']])('Right %s goes that many photos further, even past the time of the one on screen', async (_, presses, asked, next) => {
		mockIsOsdVisible = false;
		await open();
		await wait(1);
		for (let i = 0; i < presses; i++) await press('ArrowRight', 39);
		await wait(12);
		await show(asked);
		expect(front()).toBe(`/preview/${asked}`);
		await wait(10);
		await show(next);
		expect(front()).toBe(`/preview/${next}`);
	});

	test('the arrows go from the one on screen, not from the one that comes by itself', async () => {
		mockIsOsdVisible = false;
		await open();
		await wait(12);
		await press('ArrowRight', 39);
		await show('b');
		expect(front()).toBe('/preview/b');
		await wait(12);
		await press('ArrowLeft', 37);
		await show('a');
		expect(front()).toBe('/preview/a');
		// Nothing before the first one: the next one comes all the same.
		await wait(12);
		await press('ArrowLeft', 37);
		await show('b');
		expect(front()).toBe('/preview/b');
	});

	describe('Left, with nothing before the one on screen', () => {
		beforeEach(() => { mockIsOsdVisible = false; });

		test('then a pause: the one on screen stays', async () => {
			await open();
			await wait(12);
			await press('ArrowLeft', 37);
			await press('Pause', 19);
			await show('b');
			expect(front()).toBe('/preview/a');
			await press('Pause', 19);
			await wait(10);
			await show('b');
			expect(front()).toBe('/preview/b');
		});

		test('then Right: none is left out', async () => {
			await open();
			await wait(12);
			await press('ArrowLeft', 37);
			await press('ArrowRight', 39);
			await show('b');
			expect(front()).toBe('/preview/b');
		});

		test('twice after Right: the slideshow goes on', async () => {
			await open();
			await press('ArrowRight', 39);
			await wait(12);
			await press('ArrowLeft', 37);
			await press('ArrowLeft', 37);
			await show('a');
			expect(front()).toBe('/preview/a');
			await wait(10);
			await show('b');
			expect(front()).toBe('/preview/b');
		});

		test('not even the first one yet: it still comes', async () => {
			await start();
			await press('ArrowLeft', 37);
			await show('a');
			expect(front()).toBe('/preview/a');
			expect(screen.queryByText('No photos to show.')).toBeNull();
		});
	});

	test('Left takes back one of the presses of Right, on the first photo too', async () => {
		mockIsOsdVisible = false;
		await open();
		for (let i = 0; i < 3; i++) await press('ArrowRight', 39);
		await press('ArrowLeft', 37);
		await show('c');
		expect(front()).toBe('/preview/c');
	});

	test('a pause does not hold back the one the user asked for', async () => {
		mockIsOsdVisible = false;
		await open();
		await press('ArrowRight', 39);
		await press('Pause', 19);
		await show('b');
		expect(front()).toBe('/preview/b');
		await wait(300);
		expect(front()).toBe('/preview/b');
		await press('ArrowRight', 39);
		await show('c');
		await press('ArrowLeft', 37);
		await show('b');
		expect(front()).toBe('/preview/b');
	});
});

test('says nothing of the date and the place to who does not want them', async () => {
	playlist.next.mockResolvedValueOnce(photo('a'));
	await showFirstPhoto();
	expect(document.querySelector('.topBar')).not.toBeNull();
	act(() => photoDetails.set(false));
	expect(document.querySelector('.topBar')).toBeNull();
	act(() => photoDetails.set(true));
});
