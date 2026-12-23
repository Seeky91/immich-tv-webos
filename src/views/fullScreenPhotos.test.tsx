import React from 'react';
import {QueryClient, QueryClientProvider, onlineManager} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {FloatingLayerDecorator} from '@enact/ui/FloatingLayer';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {TimelineAsset, TimelineScope} from '../domain/types';
import {slideshowSettings} from '../hooks/useSlideshowSettings';
import {SCREEN, simulateScreen} from '../testing/simulatedScreen';
import AlbumView from './AlbumView';
import MainPanel from './MainPanel';
import {Page} from './Page';

// Real panels, grid, viewer, slideshow and Spotlight. Only the server and the page geometry are simulated:
// four photos a month, each month high enough to fill the screen on its own.
const MONTHS = ['2026-07', '2026-06', '2026-05', '2026-04', '2026-03', '2026-02'];
const PHOTOS_PER_MONTH = 4;
const photosOf = (month: string): TimelineAsset[] =>
	Array.from({length: PHOTOS_PER_MONTH}, (_, i) => ({id: `${month}#${i}`, type: 'IMAGE', ratio: 3, localDateTime: `${month}-1${9 - i}T12:00:00.000Z`, durationSeconds: null}));
const idOf = (url: string | null) => url?.replace('/preview/', '') ?? null;

const KEYS = {ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, GoBack: 461};
const press = async (key: keyof typeof KEYS, times = 1) => {
	for (let i = 0; i < times; i++) {
		const target = document.activeElement ?? document.body;
		fireEvent.keyDown(target, {key, keyCode: KEYS[key]});
		fireEvent.keyUp(target, {key, keyCode: KEYS[key]});
		await settle();
	}
};
/** Time goes by, in steps: React only renders between two of them. */
const settle = async (ms = 50) => {
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 5));
};
const control = (spotlightId: string) => document.querySelector<HTMLElement>(`[data-spotlight-id="${spotlightId}"]`);
const isSlideshowOn = () => !!control('slideshow');
const isViewerOn = () => !!control('media-viewer');
const picture = () => idOf(document.querySelector('[data-spotlight-id="media-viewer"] img')?.getAttribute('src') ?? null);
/** The photo that has the focus in the grid, if it is on screen. */
const focusedPhoto = () => {
	const {top, bottom} = document.activeElement!.getBoundingClientRect();
	const id = document.activeElement!.getAttribute('data-asset-id');
	return id && top >= 0 && bottom <= SCREEN.height ? id : `not a photo on screen: ${id} at ${top}`;
};
const viewerButton = (index: number) => control('media-viewer-actions')!.querySelectorAll('[role="button"]')[index]!;
/** Lets the photos of the slideshow load. */
const showSlide = async () => {
	await settle();
	for (const image of Array.from(control('slideshow')!.querySelectorAll('img'))) fireEvent.load(image);
	await settle();
};
const slide = () => idOf(control('slideshow')!.querySelector('img.front')?.getAttribute('src') ?? null);

let server: {
	late: Map<string, () => void>;
	failing: Set<string>;
	random: TimelineAsset[];
	asked: string[];
};
/** The answer to this month waits for `arrive`. */
const delay = (...months: string[]) => months.forEach((month) => server.late.set(month, () => {}));
const arrive = async (month: string) => {
	const answer = server.late.get(month)!;
	server.late.delete(month);
	answer();
	await settle();
};

const repository = {
	getBuckets: async () => MONTHS.map((month) => ({timeBucket: `${month}-01`, count: PHOTOS_PER_MONTH})),
	getBucketAssets: async (timeBucket: string) => {
		const month = timeBucket.slice(0, 7);
		server.asked.push(month);
		if (server.late.has(month)) await new Promise<void>((resolve) => server.late.set(month, resolve));
		if (server.failing.has(month)) throw new APIError('Bad gateway', 502);
		return photosOf(month);
	},
	getAlbum: async (id: string) => ({id, albumName: 'Italy', description: '', albumThumbnailAssetId: null, assetCount: 24, createdAt: '', order: 'desc', isShared: false}),
	searchRandomImages: async (_scope: TimelineScope) => server.random,
	thumbnailUrl: (id: string) => `/thumbnail/${id}`,
	previewUrl: (id: string) => `/preview/${id}`,
} as unknown as PhotoRepository;

const Layer = FloatingLayerDecorator('div') as React.ComponentType<{children: React.ReactNode}>;
const onBack = jest.fn();
const open = async (page: React.ReactElement) => {
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<Layer>
					<Page spotlightId="page-0" isOnTop>{page}</Page>
				</Layer>
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle();
	return view;
};
const openPhotos = () => open(<MainPanel contentWidth={SCREEN.width} openedDetail={null} onOpenDetail={jest.fn()} onOpenAccount={() => {}} />);
const openAlbum = () => open(<AlbumView albumId="italy" onBack={onBack} contentWidth={SCREEN.width} />);
const choose = async (id: string) => {
	const card = document.querySelector<HTMLElement>(`[data-asset-id="${id}"]`)!;
	act(() => card.focus());
	fireEvent.click(card);
	await settle();
};

beforeEach(() => {
	jest.useFakeTimers();
	slideshowSettings.set({intervalSeconds: 10, order: 'sequential'});
	onBack.mockClear();
	server = {late: new Map(), failing: new Set(), random: [], asked: []};
	simulateScreen();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

describe('a photo on the whole screen', () => {
	test('opens on the photo chosen, says where it is in the library, and Back returns to it', async () => {
		await openPhotos();
		await choose('2026-07#1');
		expect(picture()).toBe('2026-07#1');
		expect(screen.getByText('2 / 24')).toBeTruthy();
		expect(document.activeElement).toBe(control('media-viewer-stage'));

		await press('GoBack');
		expect(isViewerOn()).toBe(false);
		expect(focusedPhoto()).toBe('2026-07#1');
	});

	test('has the arrows to itself, and leaves them to the grid once closed', async () => {
		await openPhotos();
		await choose('2026-07#1');
		await press('ArrowDown');
		await press('ArrowUp');
		expect(picture()).toBe('2026-07#1');
		expect(document.activeElement!.closest('[data-asset-id]')).toBeNull();
		await press('GoBack');
		await press('ArrowDown');
		expect(focusedPhoto()).toBe('2026-07#2');
	});

	test('pages from month to month, far from where it was opened, and Back goes to the photo seen last', async () => {
		await openPhotos();
		await choose('2026-07#0');
		await press('ArrowLeft');
		expect(picture()).toBe('2026-07#0');
		await press('ArrowRight', 18);
		expect(picture()).toBe('2026-03#2');
		expect(screen.getByText('19 / 24')).toBeTruthy();
		expect(document.querySelector('[data-asset-id="2026-03#2"]')).toBeNull();

		await press('GoBack');
		expect(focusedPhoto()).toBe('2026-03#2');
		await press('ArrowDown');
		expect(focusedPhoto()).toBe('2026-03#3');
	});

	test('stops at the last photo of the library', async () => {
		await openPhotos();
		await choose('2026-07#0');
		await press('ArrowRight', 30);
		expect(picture()).toBe('2026-02#3');
		await press('GoBack');
		expect(focusedPhoto()).toBe('2026-02#3');
	});

	test('waits for a month on its way at its last photo, then goes on', async () => {
		delay('2026-05', '2026-04');
		await openPhotos();
		await choose('2026-07#0');
		await press('ArrowRight', 9);
		expect(picture()).toBe('2026-06#3');
		await arrive('2026-05');
		await press('ArrowRight');
		expect(picture()).toBe('2026-05#0');
	});

	test('keeps its photo, its place and its rank while a month above comes in', async () => {
		delay('2026-07');
		await openPhotos();
		await choose('2026-06#1');
		expect(screen.getByText('6 / 24')).toBeTruthy();
		await arrive('2026-07');
		expect(picture()).toBe('2026-06#1');
		expect(screen.getByText('6 / 24')).toBeTruthy();
		await press('ArrowLeft', 2);
		expect(picture()).toBe('2026-07#3');
		await press('GoBack');
		expect(focusedPhoto()).toBe('2026-07#3');
	});

	test('keeps the focus while a month fails behind it, passes over that month, and finds it again once the network is back', async () => {
		server.failing.add('2026-05');
		await openPhotos();
		await choose('2026-07#0');
		await press('ArrowRight', 7);
		await settle(20000);
		expect(server.asked.filter((month) => month === '2026-05')).toHaveLength(3);
		expect(picture()).toBe('2026-06#3');
		expect(document.activeElement).toBe(control('media-viewer-stage'));
		await press('ArrowRight');
		expect(picture()).toBe('2026-04#0');

		server.failing.clear();
		act(() => onlineManager.setOnline(false));
		act(() => onlineManager.setOnline(true));
		await settle();
		expect(picture()).toBe('2026-04#0');
		expect(document.activeElement).toBe(control('media-viewer-stage'));
		await press('ArrowLeft');
		expect(picture()).toBe('2026-05#3');
	});

	test('in an album, Back closes it before the album', async () => {
		await openAlbum();
		expect(focusedPhoto()).toBe('2026-07#0');
		await choose('2026-07#0');
		await press('ArrowRight');
		await press('GoBack');
		expect(onBack).not.toHaveBeenCalled();
		expect(focusedPhoto()).toBe('2026-07#1');
		await press('GoBack');
		expect(onBack).toHaveBeenCalledTimes(1);
	});
});

describe('a slideshow', () => {
	const startFromAlbum = async () => {
		fireEvent.click(screen.getByRole('button', {name: /Slideshow/}));
		await showSlide();
	};
	const startFromViewer = async () => {
		fireEvent.click(viewerButton(1));
		await showSlide();
	};

	test('started from an album, opens on its first photo; Back returns to the photos, then to the list', async () => {
		await openAlbum();
		await startFromAlbum();
		expect(slide()).toBe('2026-07#0');
		await settle(10000);
		await showSlide();
		expect(slide()).toBe('2026-07#1');

		await press('GoBack');
		expect(isSlideshowOn()).toBe(false);
		expect(isViewerOn()).toBe(false);
		expect(focusedPhoto()).toBe('2026-07#0');
		expect(onBack).not.toHaveBeenCalled();
		await press('GoBack');
		expect(onBack).toHaveBeenCalledTimes(1);
	});

	test('started from a photo, opens on it; Back returns to the photo it had reached, then to the grid', async () => {
		await openPhotos();
		await choose('2026-07#3');
		await startFromViewer();
		expect(isViewerOn()).toBe(false);
		expect(slide()).toBe('2026-07#3');
		await settle(10000);
		await showSlide();

		await press('GoBack');
		expect(isSlideshowOn()).toBe(false);
		expect(picture()).toBe('2026-06#0');
		expect(document.activeElement).toBe(control('media-viewer-stage'));
		await press('ArrowRight');
		expect(picture()).toBe('2026-06#1');
		await press('GoBack');
		expect(focusedPhoto()).toBe('2026-06#1');
	});

	test('left before its first photo, returns to the photo it was started from', async () => {
		await openPhotos();
		await choose('2026-07#2');
		fireEvent.click(viewerButton(1));
		await press('GoBack');
		expect(picture()).toBe('2026-07#2');
	});

	describe('left on a photo of a month never loaded', () => {
		const leaveOn = async (photo: TimelineAsset) => {
			slideshowSettings.set({intervalSeconds: 10, order: 'shuffle'});
			server.random = [photo];
			await openPhotos();
			await choose('2026-07#1');
			await startFromViewer();
			await settle(10000);
			await showSlide();
			expect(slide()).toBe(photo.id);
			expect(server.asked).not.toContain('2026-02');
			await press('GoBack');
			expect(isSlideshowOn()).toBe(false);
		};

		test('opens the photo at once, then has the photos around it', async () => {
			delay('2026-02');
			await leaveOn(photosOf('2026-02')[2]!);
			expect(picture()).toBe('2026-02#2');
			expect(document.activeElement).toBe(control('media-viewer-stage'));
			await press('ArrowRight');
			expect(picture()).toBe('2026-02#2');

			await arrive('2026-02');
			expect(picture()).toBe('2026-02#2');
			expect(screen.getByText('23 / 24')).toBeTruthy();
			await press('ArrowRight');
			expect(picture()).toBe('2026-02#3');
			await press('GoBack');
			expect(focusedPhoto()).toBe('2026-02#3');
		});

		test('closed before the month is there, returns to the photo it all started from, and nothing opens afterwards', async () => {
			server.failing.add('2026-02');
			await leaveOn(photosOf('2026-02')[2]!);
			await settle(20000);
			expect(picture()).toBe('2026-02#2');
			await press('GoBack');
			expect(isViewerOn()).toBe(false);
			expect(focusedPhoto()).toBe('2026-07#1');

			server.failing.clear();
			act(() => onlineManager.setOnline(false));
			act(() => onlineManager.setOnline(true));
			await settle(1000);
			expect(isViewerOn()).toBe(false);
			expect(focusedPhoto()).toBe('2026-07#1');
		});

		test('started again from there, starts from the photo on screen', async () => {
			delay('2026-02');
			await leaveOn(photosOf('2026-02')[2]!);
			await startFromViewer();
			expect(slide()).toBe('2026-02#2');
			await press('GoBack');
			expect(picture()).toBe('2026-02#2');
		});

		test('a photo the library does not list stays alone, without a rank', async () => {
			await leaveOn({...photosOf('2026-02')[2]!, id: 'elsewhere'});
			await settle(1000);
			expect(picture()).toBe('elsewhere');
			expect(screen.queryByText(/ \/ 24/)).toBeNull();
			await press('ArrowLeft');
			expect(picture()).toBe('elsewhere');
			await press('GoBack');
			expect(focusedPhoto()).toBe('2026-07#1');
		});
	});

	test('has the arrows to itself', async () => {
		await openPhotos();
		await choose('2026-07#1');
		await startFromViewer();
		await press('ArrowDown');
		await press('ArrowUp');
		expect(control('slideshow')!.contains(document.activeElement)).toBe(true);
	});
});

describe('the date rail', () => {
	const rail = () => document.querySelector<HTMLElement>('[role="scrollbar"]')!;
	const browse = async (months: number) => {
		act(() => void Spotlight.focus(rail() as never));
		await press('ArrowDown', months);
	};
	const pressOk = async () => {
		fireEvent.keyDown(document.activeElement!, {key: 'Enter', keyCode: 13});
		await settle();
	};

	test('OK leads to the first photo of the month', async () => {
		await openPhotos();
		await browse(3);
		expect(document.activeElement).toBe(rail());
		await pressOk();
		expect(focusedPhoto()).toBe('2026-04#0');
	});

	test('the last month never gets to the top of the screen: its own photo has the focus all the same', async () => {
		await openPhotos();
		await browse(5);
		await pressOk();
		expect(focusedPhoto()).toBe('2026-02#0');
	});

	test('the focus waits on the rail for a month on its way', async () => {
		await openPhotos();
		delay('2026-03');
		await browse(4);
		await pressOk();
		expect(document.activeElement).toBe(rail());
		await arrive('2026-03');
		expect(focusedPhoto()).toBe('2026-03#0');
	});

	test('and stays there if the user goes on browsing', async () => {
		await openPhotos();
		delay('2026-03');
		await browse(4);
		await pressOk();
		await press('ArrowUp');
		await arrive('2026-03');
		expect(document.activeElement).toBe(rail());
	});

	test('a month that cannot be loaded gives it to Try again', async () => {
		jest.spyOn(console, 'error').mockImplementation(() => {});
		await openPhotos();
		server.failing.add('2026-03');
		await browse(4);
		await pressOk();
		await settle(10000);
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));
	});
});

describe('the session ends', () => {
	test.each([
		['a photo', async () => choose('2026-07#1')],
		['a slideshow', async () => {
			await choose('2026-07#1');
			fireEvent.click(viewerButton(1));
			await showSlide();
		}],
	])('while %s is on the whole screen: nothing is left on screen, nor of its keys and requests', async (_, start) => {
		const {unmount} = await openAlbum();
		await start();
		unmount();
		const asked = server.asked.length;
		const preloaded = (window.Image as unknown as jest.Mock).mock.calls.length;
		expect(isViewerOn() || isSlideshowOn()).toBe(false);
		// Back is free for whatever comes next.
		expect(fireEvent.keyDown(document.body, {key: 'GoBack', keyCode: KEYS.GoBack})).toBe(true);
		await settle(60000);
		expect(onBack).not.toHaveBeenCalled();
		expect(server.asked).toHaveLength(asked);
		expect(window.Image).toHaveBeenCalledTimes(preloaded);
	});
});
