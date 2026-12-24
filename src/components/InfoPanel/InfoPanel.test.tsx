import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {FloatingLayerDecorator} from '@enact/ui/FloatingLayer';
import {APIError} from '../../api/client';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {Album, AssetDetails, TimelineAsset} from '../../domain/types';
import {setLanguagePreference} from '../../i18n';
import {photoDetails, videoAutoplay} from '../../utils/settings';
import {MediaViewer} from '../MediaViewer/MediaViewer';

const NOTHING: AssetDetails = {
	description: null, utcOffset: null, city: null, state: null, country: null, camera: null, lens: null, fNumber: null, exposureTime: null,
	iso: null, focalLength: null, fileName: null, width: null, height: null, fileSize: null, people: [],
};
const BOAT: AssetDetails = {
	description: 'Last boat ride of the day.', utcOffset: -420, city: 'Flagstaff', state: 'Arizona', country: 'United States',
	camera: 'Panasonic DMC-GX80', lens: 'LUMIX G VARIO 12-32/F3.5-5.6', fNumber: 1.8, exposureTime: '1/320', iso: 1600, focalLength: 14,
	fileName: 'P1040482.RW2', width: 4592, height: 3448, fileSize: 19100000, people: [{id: 'louis', name: 'Louis'}],
};
const asset = (id: string, type: TimelineAsset['type'] = 'IMAGE'): TimelineAsset => ({id, type, ratio: 1.5, localDateTime: '2026-06-19T18:42:00.000Z', durationSeconds: null, city: null, country: null});
const {city: _city, country: _country, ...found} = asset('found');
const assets = [asset('a'), asset('b'), asset('v', 'VIDEO'), found];
const getAssetAt = (index: number) => assets[index] ?? null;

const getAssetDetails = jest.fn<Promise<AssetDetails>, [string, AbortSignal]>();
const getAlbumsOf = jest.fn<Promise<Album[]>, [string, AbortSignal]>();
const url = (id: string) => `/${id}`;
const repository = {previewUrl: url, thumbnailUrl: url, videoPlaybackUrl: url, faceUrl: url, getAssetDetails, getAlbumsOf} as unknown as PhotoRepository;
const onClose = jest.fn();
const onNavigate = jest.fn();

const Layer = FloatingLayerDecorator('div') as React.ComponentType<{children: React.ReactNode}>;
const viewer = (client: QueryClient, index: number) => (
	<QueryClientProvider client={client}>
		<RepositoryProvider repository={repository}>
			<Layer>
				<MediaViewer getAssetAt={getAssetAt} totalCount={assets.length} currentIndex={index} position="" onClose={onClose} onNavigate={onNavigate} onStartSlideshow={jest.fn()} />
			</Layer>
		</RepositoryProvider>
	</QueryClientProvider>
);
const open = (index: number) => {
	const client = new QueryClient();
	const {rerender} = render(viewer(client, index));
	return (next: number) => rerender(viewer(client, next));
};

const press = (key: string, keyCode = {ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, GoBack: 461}[key]) => {
	fireEvent.keyDown(document.activeElement!, {key, keyCode});
	fireEvent.keyUp(document.activeElement!, {key, keyCode});
};
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const flush = () => wait(20);
const openInfo = async () => {
	press('ArrowDown');
	press('Enter');
	await flush();
};
const panel = () => screen.queryByRole('region', {name: /^Infos?$/});
// Without the icons, which are characters of a font.
const lines = () => panel()!.firstElementChild!.textContent!.replace(/\u00A0/g, ' ').replace(/[\u{F0000}-\u{FFFFF}]/gu, '');
const stage = () => document.querySelector('[data-spotlight-id="media-viewer-stage"]');

beforeAll(() => {
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
	jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterAll(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
});
beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	Spotlight.setPointerMode(false);
	setLanguagePreference('en');
	getAssetDetails.mockResolvedValue(BOAT);
	getAlbumsOf.mockResolvedValue([{id: 'trip', albumName: 'Arizona 2026'} as Album]);
});
afterEach(() => {
	setLanguagePreference('tv');
	jest.useRealTimers();
});

test('the server is asked for nothing until the panel is open; the date does not wait for its answer', async () => {
	open(0);
	await flush();
	press('ArrowDown');
	expect(getAssetDetails).not.toHaveBeenCalled();
	expect(getAlbumsOf).not.toHaveBeenCalled();

	press('Enter');
	expect(lines()).toBe('InfoFriday, Jun 19, 202618:42');
	expect(getAssetDetails.mock.calls.map(([id]) => id)).toEqual(['a']);
	expect(getAlbumsOf.mock.calls.map(([id]) => id)).toEqual(['a']);

	await flush();
	expect(lines()).toBe(
		'InfoLast boat ride of the day.Friday, Jun 19, 202618:42 (UTC−7)Flagstaff, ArizonaUnited StatesPanasonic DMC-GX80LUMIX G VARIO 12-32/F3.5-5.6' +
		'f/1.8   1/320 s   ISO 1600   14 mmP1040482.RW24592 × 3448, 19.1 MBPeopleLouisAlbumsArizona 2026'
	);
	expect(screen.getByText('Press Back to close')).toBeTruthy();
	expect(document.querySelector('.chrome.hidden')).not.toBeNull();
});

test('all of it is in the language of the app', async () => {
	setLanguagePreference('fr');
	getAssetDetails.mockResolvedValue({...BOAT, exposureTime: '2.5'});
	open(0);
	await openInfo();
	expect(lines()).toContain('vendredi 19 juin 2026');
	expect(lines()).toContain('Flagstaff, ArizonaÉtats-Unis');
	expect(lines()).toContain('f/1,8   2,5 s   ISO 1600   14 mm');
	expect(lines()).toContain('4592 × 3448, 19,1 Mo');
	expect(lines()).toMatch(/PersonnesLouisAlbumsArizona 2026$/);
});

test.each([
	['unknown to the server', () => Promise.resolve(NOTHING), () => Promise.resolve([])],
	['refused to an API key', () => Promise.reject(new APIError('No', 403)), () => Promise.reject(new APIError('No', 403))],
])('what is %s leaves neither a line nor an error', async (_, details, albums) => {
	getAssetDetails.mockImplementation(details);
	getAlbumsOf.mockImplementation(albums);
	open(0);
	await openInfo();
	expect(lines()).toBe('InfoFriday, Jun 19, 202618:42');
	expect(panel()!.querySelectorAll('.row')).toHaveLength(1);
});

test('left and right turn the pages, and the panel follows without waiting for the answers about the photo left', async () => {
	const turnTo = open(0);
	getAssetDetails.mockReturnValueOnce(new Promise(() => {}));
	await openInfo();
	expect(document.activeElement).toBe(stage());
	press('ArrowRight');
	expect(onNavigate.mock.calls).toEqual([['next']]);
	turnTo(1);
	expect(lines()).toBe('InfoFriday, Jun 19, 202618:42');
	await wait(350);
	await flush();
	expect(getAssetDetails.mock.calls[0]![1].aborted).toBe(true);
	expect(getAssetDetails.mock.calls[1]![0]).toBe('b');
	expect(lines()).toContain('P1040482.RW2');
});

test('nothing is asked about the photos gone past, only about the one the user stops on', async () => {
	const turnTo = open(0);
	await openInfo();
	getAssetDetails.mockClear();
	getAlbumsOf.mockClear();
	turnTo(1);
	await wait(250);
	turnTo(2);
	await wait(250);
	expect(getAssetDetails).not.toHaveBeenCalled();
	expect(getAlbumsOf).not.toHaveBeenCalled();
	await wait(100);
	expect(getAssetDetails.mock.calls.map(([id]) => id)).toEqual(['v']);
	expect(getAlbumsOf.mock.calls.map(([id]) => id)).toEqual(['v']);
	// What is already known shows at once.
	turnTo(0);
	expect(lines()).toContain('P1040482.RW2');
	await wait(350);
	expect(getAssetDetails).toHaveBeenCalledTimes(1);
});

test('up and down scroll it, from the top for each photo', async () => {
	const turnTo = open(0);
	await openInfo();
	const content = panel()!.firstElementChild!;
	press('ArrowDown');
	press('ArrowDown');
	press('ArrowUp');
	expect(content.scrollTop).toBeGreaterThan(0);
	expect(document.activeElement).toBe(stage());
	turnTo(1);
	expect(content.scrollTop).toBe(0);
});

test('back closes it, then the viewer; OK closes it too', async () => {
	open(0);
	await openInfo();
	press('GoBack');
	expect(panel()).toBeNull();
	expect(onClose).not.toHaveBeenCalled();
	expect(document.activeElement).toBe(stage());

	// The controls are hidden: down brings them back first.
	press('ArrowDown');
	await openInfo();
	expect(panel()).not.toBeNull();
	press('Enter');
	expect(panel()).toBeNull();
	press('GoBack');
	expect(onClose).toHaveBeenCalledTimes(1);
});

test('a photo that fails beside it can still be tried again', async () => {
	open(0);
	await openInfo();
	fireEvent.error(screen.getAllByAltText('').find((img) => img.classList.contains('photo'))!);
	const retry = screen.getByRole('button', {name: 'Try again'});
	expect(document.activeElement).toBe(retry);
	press('ArrowDown');
	expect(document.activeElement).toBe(retry);
	press('GoBack');
	expect(panel()).toBeNull();
	expect(document.activeElement).toBe(retry);
});

describe('a photo that came without its place, from a search', () => {
	const details = () => document.querySelector('.chrome .info')?.textContent;

	test('has it asked for once the user stops on it, and shown with its date', async () => {
		open(3);
		await wait(250);
		expect(getAssetDetails).not.toHaveBeenCalled();
		expect(details()).not.toContain('Flagstaff');
		await wait(100);
		await flush();
		expect(getAssetDetails.mock.calls.map(([id]) => id)).toEqual(['found']);
		expect(getAlbumsOf).not.toHaveBeenCalled();
		expect(details()).toContain('Flagstaff, United States');
		// The panel does not ask again.
		await openInfo();
		expect(getAssetDetails).toHaveBeenCalledTimes(1);
		expect(lines()).toContain('P1040482.RW2');
	});

	test('has it asked for only if it shows', async () => {
		const turnTo = open(0);
		await wait(10000);
		turnTo(3);
		await wait(1000);
		expect(getAssetDetails).not.toHaveBeenCalled();
		press('ArrowUp');
		await flush();
		expect(details()).toContain('Flagstaff');

		act(() => photoDetails.set(false));
		open(3);
		await wait(1000);
		expect(getAssetDetails).toHaveBeenCalledTimes(1);
		act(() => photoDetails.set(true));
	});
});

describe('over a video', () => {
	const isPlayerBarOpen = () => {
		const isOpen = document.querySelector('.fullscreen .bottom')?.classList.contains('hidden') === false;
		// Our own line under the buttons comes and goes with them.
		expect(!!document.querySelector('.infoHint:not(.invisible)')).toBe(isOpen);
		return isOpen;
	};

	test('down opens it from the buttons of the bar, which gives way to it', async () => {
		const turnTo = open(2);
		press('Enter');
		expect(isPlayerBarOpen()).toBe(true);
		expect(panel()).toBeNull();
		press('ArrowDown');
		await flush();
		expect(panel()).not.toBeNull();
		expect(isPlayerBarOpen()).toBe(false);
		expect(document.activeElement).toBe(stage());

		// The keys of the video still work, without its bar under the panel.
		fireEvent.playing(document.querySelector('video')!);
		press('Pause', 19);
		expect(isPlayerBarOpen()).toBe(false);
		expect(document.activeElement).toBe(stage());

		press('GoBack');
		expect(panel()).toBeNull();
		expect(onClose).not.toHaveBeenCalled();
		press('Enter');
		expect(isPlayerBarOpen()).toBe(true);
		press('GoBack');
		press('GoBack');
		expect(onClose).toHaveBeenCalledTimes(1);

		turnTo(1);
		expect(panel()).toBeNull();
	});

	test('down held opens the bar, not the panel under it', async () => {
		open(2);
		for (const repeat of [false, true, true]) fireEvent.keyDown(document.activeElement!, {key: 'ArrowDown', keyCode: 40, repeat});
		await flush();
		expect(isPlayerBarOpen()).toBe(true);
		expect(panel()).toBeNull();
		fireEvent.keyUp(document.activeElement!, {key: 'ArrowDown', keyCode: 40});
		press('ArrowDown');
		await flush();
		expect(panel()).not.toBeNull();
	});

	test('one that waits for OK plays, with the panel still there', async () => {
		// Resized while it plays, a video may blink. Its picture leaves room, as a photo does.
		const leavesRoom = () => !!document.querySelector('.besideInfo');
		videoAutoplay.set(false);
		open(2);
		await openInfo();
		expect(document.querySelector('video')).toBeNull();
		expect(leavesRoom()).toBe(true);
		press('Enter');
		expect(leavesRoom()).toBe(false);
		expect(document.querySelector('video')).not.toBeNull();
		expect(panel()).not.toBeNull();
		expect(document.activeElement).toBe(stage());
		act(() => videoAutoplay.set(true));
	});
});
