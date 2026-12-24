import React from 'react';
import {QueryClient, QueryClientProvider, focusManager} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {FloatingLayerDecorator} from '@enact/ui/FloatingLayer';
import {APIError} from '../api/client';
import {albumCardSpotlightId} from '../components/AlbumCard';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {MAIN_TIMELINE, type TimelineAsset, type TimelineScope} from '../domain/types';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import {SCREEN, simulateScreen} from '../testing/simulatedScreen';
import {partnerPhotos, thumbnailSize} from '../utils/settings';
import AppLayout from './AppLayout';

// The library changes on the server while the app is open. Everything is real but the server and the page geometry.
// A row of five photos a day, two days a month: a month is about as high as the screen.
const MONTHS = ['2026-07', '2026-06', '2026-05', '2026-04', '2026-03', '2026-02'];
const TWO_MINUTES = 2 * 60 * 1000;
const takePhoto = (id: string, day: string, hour = 12): TimelineAsset => ({id, type: 'IMAGE', ratio: 0.55, localDateTime: `${day}T${hour < 10 ? '0' : ''}${hour}:00:00.000Z`, durationSeconds: null});
const takePhotos = (month: string) => [20, 10].flatMap((date) => [0, 1, 2, 3, 4].map((i) => takePhoto(`${month}-${date}#${i}`, `${month}-${date}`, 20 - i)));

let server: {
	photos: TimelineAsset[];
	albums: Record<string, string[]>;
	names: Record<string, string>;
	order: 'asc' | 'desc';
	people: Record<string, string[]>;
	isDown: boolean;
	/** The month that fails. */
	broken?: string;
	/** Requests get no answer, not even an error. */
	isSilent: boolean;
	/** How long an answer takes. */
	delay: number;
	/** The months asked for, or "index". */
	asked: string[];
};
const addPhoto = (id: string, day: string, hour?: number) => {
	server.photos = [...server.photos, takePhoto(id, day, hour)].sort((a, b) => b.localDateTime.localeCompare(a.localDateTime));
};
const deletePhotos = (...ids: string[]) => {
	server.photos = server.photos.filter(({id}) => !ids.includes(id));
};
const albumPhotos = (id: string) => {
	if (!server.albums[id]) throw new APIError('Not found or no album.read access', 400);
	return server.albums[id]!;
};
const photosOf = (scope: TimelineScope = MAIN_TIMELINE) => {
	if (scope.kind === 'main') return server.photos.filter(({id}) => scope.withPartners || !id.startsWith('partner'));
	const ids = scope.kind === 'album' ? albumPhotos(scope.albumId) : scope.kind === 'person' ? server.people[scope.personId]! : [];
	const photos = server.photos.filter(({id}) => ids.includes(id));
	return scope.kind === 'album' && scope.order === 'asc' ? photos.reverse() : photos;
};
const ask = async (what?: string) => {
	if (what) server.asked.push(what);
	await new Promise((resolve) => { if (!server.isSilent) setTimeout(resolve, server.delay); });
	if (server.isDown || (what && what === server.broken)) throw new APIError('Bad gateway', 502);
};
const repository = {
	getBuckets: async (scope: TimelineScope) => {
		await ask('index');
		const months = photosOf(scope).map(({localDateTime}) => `${localDateTime.slice(0, 7)}-01`);
		return Array.from(new Set(months)).map((timeBucket) => ({timeBucket, count: months.filter((month) => month === timeBucket).length}));
	},
	getBucketAssets: async (timeBucket: string, scope: TimelineScope) => {
		await ask(timeBucket.slice(0, 7));
		return photosOf(scope).filter(({localDateTime}) => localDateTime.startsWith(timeBucket.slice(0, 7))).map((photo) => ({...photo, isPartners: photo.id.startsWith('partner') || undefined}));
	},
	getAlbums: async () => {
		await ask();
		return Object.keys(server.albums).map((id) => ({id, albumName: id, description: '', albumThumbnailAssetId: null, assetCount: server.albums[id]!.length, createdAt: ''}));
	},
	getAlbum: async (id: string) => {
		await ask();
		return {id, albumName: server.names[id] ?? id, description: '', albumThumbnailAssetId: null, assetCount: albumPhotos(id).length, createdAt: '', order: server.order, isShared: false};
	},
	getPeople: async () => {
		await ask();
		return Object.keys(server.people).map((name) => ({id: name, name}));
	},
	getPlaces: async () => {
		await ask();
		return [{city: 'Lyon', country: 'France', thumbnailAssetId: 'x', photoDate: '2026-07-20'}];
	},
	canOrderByDateAdded: async () => true,
	canSearchByText: async () => true,
	thumbnailUrl: (id: string) => `/thumbnail/${id}`,
	previewUrl: (id: string) => `/preview/${id}`,
	faceUrl: (id: string) => `/face/${id}`,
} as unknown as PhotoRepository;

// Whole journeys, on a machine that may be busy.
jest.setTimeout(30 * 1000);

const Layer = FloatingLayerDecorator('div') as React.ComponentType<{children: React.ReactNode}>;
const onCommit = jest.fn();
let queryClient: QueryClient;
const App: React.FC = () => {
	useWebOSKeys();
	return (
		<QueryClientProvider client={queryClient}>
			<RepositoryProvider repository={repository}>
				<Layer>
					<React.Profiler id="app" onRender={onCommit}>
						<AppLayout isCovered={false} onOpenAccount={() => {}} accountLetter="Q" accountGradient="#123456" />
					</React.Profiler>
				</Layer>
			</RepositoryProvider>
		</QueryClientProvider>
	);
};

/** Time goes by, in steps: React only renders between two of them. */
const settle = async (ms = 1500) => {
	for (let i = 0; i < 10; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 10));
};
const KEYS = {ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, GoBack: 461};
const press = async (key: keyof typeof KEYS, times = 1) => {
	for (let i = 0; i < times; i++) {
		const target = document.activeElement ?? document.body;
		fireEvent.keyDown(target, {key, keyCode: KEYS[key]});
		fireEvent.keyUp(target, {key, keyCode: KEYS[key]});
		await act(() => jest.advanceTimersByTimeAsync(50));
	}
};
const choose = async (text: string, wait?: number) => {
	const control = Array.from(document.querySelectorAll<HTMLElement>(`.${spottableClass}`)).find((element) => !element.closest('.behind') && element.textContent!.includes(text))!;
	act(() => void Spotlight.focus(control as never));
	fireEvent.click(control);
	await settle(wait);
};
const card = (id: string) => Array.from(document.querySelectorAll<HTMLElement>(`[data-asset-id="${id}"]`)).find((element) => !element.closest('.behind'));
const focusPhoto = async (id: string) => {
	act(() => void Spotlight.focus(card(id) as never));
	await settle(50);
};
// To the pixel: that is all a browser scrolls by.
const topOf = (id: string) => Math.round(card(id)!.getBoundingClientRect().top);
const isInView = (id: string) => !!card(id) && topOf(id) >= 0 && topOf(id) < SCREEN.height;
const focusedPhoto = () => {
	const id = document.activeElement!.getAttribute('data-asset-id');
	return id && isInView(id) ? id : `not a photo on screen: ${id}`;
};
const picture = () => document.querySelector('[data-spotlight-id="media-viewer"] img')?.getAttribute('src');
const setForeground = async (isForeground: boolean, wait?: number) => {
	jest.spyOn(document, 'visibilityState', 'get').mockReturnValue(isForeground ? 'visible' : 'hidden');
	act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
	await settle(wait);
};
const comeBack = async () => {
	await setForeground(false);
	await setForeground(true);
};

const openPhotos = async () => {
	render(<App />);
	await settle();
	await focusPhoto('2026-07-20#0');
	server.asked = [];
};
/** Goes down to a day of the library, whose photos are all on screen. */
const goTo = async (day: string) => {
	while (!focusedPhoto().startsWith(day)) await press('ArrowDown');
	await settle();
	server.asked = [];
};
const goToMay = () => goTo('2026-05-20');

beforeEach(() => {
	jest.useFakeTimers();
	localStorage.clear();
	queryClient = new QueryClient();
	server = {photos: MONTHS.flatMap(takePhotos), albums: {Italy: []}, names: {}, order: 'desc', people: {Zoe: []}, isDown: false, isSilent: false, delay: 20, asked: []};
	server.albums.Italy = server.people.Zoe = server.photos.map(({id}) => id);
	simulateScreen();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	// The clock starts again with each test: no arrow is pressed any more.
	fireEvent.blur(window);
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
	focusManager.setFocused(undefined);
});

describe('photos added and deleted on the server', () => {
	test('show in Photos on the way back from another view', async () => {
		await openPhotos();
		await choose('Albums');
		addPhoto('new', '2026-07-21');
		deletePhotos('2026-07-20#1');
		await choose('Photos');
		expect(isInView('new')).toBe(true);
		expect(card('2026-07-20#1')).toBeUndefined();
	});

	test('show in Photos when the app comes back to the foreground', async () => {
		await openPhotos();
		addPhoto('new', '2026-07-21');
		await comeBack();
		expect(isInView('new')).toBe(true);
	});

	test('show in Photos within two minutes while it is on screen, not behind another view', async () => {
		await openPhotos();
		addPhoto('new', '2026-07-21');
		await settle(TWO_MINUTES);
		expect(isInView('new')).toBe(true);

		await choose('Search');
		server.asked = [];
		await settle(3 * TWO_MINUTES);
		expect(server.asked).toEqual([]);
	});

	test('show in an album opened again, count included, and in one that stays open', async () => {
		await openPhotos();
		await choose('Albums');
		await choose('Italy');
		expect(focusedPhoto()).toBe('2026-07-20#0');
		expect(screen.getByText('60 items')).toBeTruthy();
		await press('GoBack');
		await settle();

		addPhoto('new', '2026-07-21');
		server.albums.Italy!.push('new');
		server.names.Italy = 'Rome';
		await choose('Italy');
		expect(screen.getByText('Rome')).toBeTruthy();
		expect(focusedPhoto()).toBe('new');
		expect(screen.getByText('61 items')).toBeTruthy();

		deletePhotos('new', '2026-07-20#0');
		await settle(TWO_MINUTES);
		expect(focusedPhoto()).toBe('2026-07-20#1');
		expect(screen.getByText('59 items')).toBeTruthy();
	});

	test('show among the photos of a person', async () => {
		await openPhotos();
		await choose('Search');
		await choose('Zoe');
		expect(isInView('2026-07-20#0')).toBe(true);
		addPhoto('new', '2026-07-21');
		server.people.Zoe!.push('new');
		await comeBack();
		expect(isInView('new')).toBe(true);
	});

	test('an album that loses its last photo says it is empty, and Back still has the focus', async () => {
		server.albums.Italy = ['2026-07-20#0'];
		await openPhotos();
		await choose('Albums');
		await choose('Italy');
		server.albums.Italy = [];
		await comeBack();
		expect(screen.getByText('This album is empty.')).toBeTruthy();
		expect(document.activeElement!.getAttribute('data-spotlight-id')).toMatch(/^grid-back/);

		// And goes on saying it, whatever happens next.
		server.isDown = true;
		await comeBack();
		await settle(20000);
		expect(screen.getByText('This album is empty.')).toBeTruthy();
		server.isDown = false;
		server.albums.Italy = ['2026-07-20#0'];
		await comeBack();
		expect(isInView('2026-07-20#0')).toBe(true);
	});

	test('an album that loses its last photo while it is on the whole screen: it stays there until Back', async () => {
		server.albums.Italy = ['2026-07-20#0'];
		await openPhotos();
		await choose('Albums');
		await choose('Italy');
		fireEvent.click(document.activeElement!);
		await settle();
		const viewer = () => document.querySelector('[data-spotlight-id="media-viewer-stage"]');
		server.albums.Italy = [];
		await comeBack();
		expect(viewer()).toBeTruthy();
		await press('GoBack');
		await settle();
		expect(viewer()).toBeNull();
		expect(screen.getByText('This album is empty.')).toBeTruthy();
		expect(document.activeElement!.getAttribute('data-spotlight-id')).toMatch(/^grid-back/);
	});
});

describe('an album is deleted on the server', () => {
	const ALBUMS = ['Italy', 'Japan', 'Kenya'];
	const focusedCard = () => document.activeElement!.getAttribute('data-spotlight-id');
	const openAlbums = async (...names: string[]) => {
		for (const name of names) server.albums[name] = ['2026-07-20#0'];
		await openPhotos();
		await choose('Albums');
	};

	test.each([
		['the next one', 'Japan', 'Kenya'],
		['the last one left, after the last', 'Kenya', 'Japan'],
	])('while it was open: on the way back, %s takes the focus', async (_, deleted, heir) => {
		await openAlbums(...ALBUMS);
		await choose(deleted);
		delete server.albums[deleted];
		await settle(TWO_MINUTES);
		await press('GoBack');
		await settle();
		expect(screen.queryByText(deleted)).toBeNull();
		expect(focusedCard()).toBe(albumCardSpotlightId(heir));
	});

	test('while the list is on screen: the focus moves only if it was on it', async () => {
		await openAlbums(...ALBUMS);
		act(() => void Spotlight.focus(albumCardSpotlightId('Kenya')));
		delete server.albums.Italy;
		await comeBack();
		expect(screen.queryByText('Italy')).toBeNull();
		expect(focusedCard()).toBe(albumCardSpotlightId('Kenya'));
		delete server.albums.Kenya;
		await comeBack();
		expect(focusedCard()).toBe(albumCardSpotlightId('Japan'));
	});

	test('the only one: the menu takes the focus', async () => {
		await openAlbums();
		await choose('Italy');
		delete server.albums.Italy;
		await press('GoBack');
		await settle();
		expect(document.activeElement!.closest('[aria-current="page"]')!.textContent).toContain('Albums');
	});
});

describe('the order of an album changes on the server', () => {
	const openItaly = async () => {
		await openPhotos();
		await choose('Albums');
		await choose('Italy');
		await press('ArrowRight');
		expect(focusedPhoto()).toBe('2026-07-20#1');
		server.asked = [];
	};

	test('nothing moves on the open page, nor under a photo on the whole screen; it is there the next time', async () => {
		await openItaly();
		server.order = 'asc';
		await comeBack();
		expect(focusedPhoto()).toBe('2026-07-20#1');
		fireEvent.click(card('2026-07-20#1')!);
		await settle();
		await comeBack();
		expect(picture()).toBe('/preview/2026-07-20#1');
		await press('GoBack');
		await settle();
		expect(focusedPhoto()).toBe('2026-07-20#1');

		await press('GoBack');
		await settle();
		await choose('Italy');
		expect(focusedPhoto()).toBe('2026-02-10#4');
	});

	test('while the album was closed: it opens as it was, without losing the focus on the way', async () => {
		await openItaly();
		await press('GoBack');
		await settle();
		server.order = 'asc';
		await choose('Italy');
		expect(focusedPhoto()).toBe('2026-07-20#0');
	});
});

describe('the user leaves during a check, and is soon back', () => {
	const leaveForAlbums = () => choose('Albums', 100);
	const goHome = () => setForeground(false, 100);
	const closeAlbum = async () => { await press('GoBack'); await settle(100); };
	// The server has answered it all, before the change: the check waits for the arrows to rest.
	test.each([
		{to: 'another view', leave: leaveForAlbums, comeBackFrom: () => choose('Photos', 100)},
		{to: 'another app', leave: goHome, comeBackFrom: () => setForeground(true, 100)},
		{to: 'the list of albums', album: 'Italy', leave: closeAlbum, comeBackFrom: () => choose('Italy', 100)},
	])('to $to: what has changed meanwhile is there', async ({album, leave, comeBackFrom}) => {
		await openPhotos();
		if (album) {
			await choose('Albums');
			await choose(album);
		}
		server.delay = 200;
		await setForeground(false);
		await setForeground(true, 300);
		await press('ArrowRight', 3);
		await leave();
		addPhoto('new', '2026-08-02');
		server.albums.Italy!.push('new');
		deletePhotos('2026-07-20#3');
		await comeBackFrom();
		await settle(3000);
		expect(card('new')).toBeTruthy();
		expect(card('2026-07-20#3')).toBeUndefined();
	});
});

describe('what it takes', () => {
	test('nothing has changed: the index and the months on screen, and nothing renders', async () => {
		await openPhotos();
		await goToMay();
		onCommit.mockClear();
		await settle(TWO_MINUTES);
		expect(server.asked[0]).toBe('index');
		expect(server.asked.slice(1).every((month) => ['2026-06', '2026-05', '2026-04'].includes(month))).toBe(true);
		expect(onCommit).not.toHaveBeenCalled();
	});

	test('a photo added and another deleted in the month on screen, whose count stays the same', async () => {
		await openPhotos();
		await goToMay();
		addPhoto('new', '2026-05-20', 1);
		deletePhotos('2026-05-20#4');
		await comeBack();
		expect(isInView('new')).toBe(true);
		expect(card('2026-05-20#4')).toBeUndefined();
	});

	test('a month that has changed away from the screen waits for the user to go there', async () => {
		await openPhotos();
		await goTo('2026-04-10');
		addPhoto('new', '2026-07-21');
		await comeBack();
		expect(server.asked).not.toContain('2026-07');
		// Its photos are still there on the way.
		for (let i = 0; i < 40 && focusedPhoto() !== '2026-07-20#0'; i++) await press('ArrowUp');
		expect(focusedPhoto()).toBe('2026-07-20#0');
		await settle();
		expect(server.asked).toContain('2026-07');
		expect(focusedPhoto()).toBe('new');
	});

	test('nothing is done while an arrow is held', async () => {
		await openPhotos();
		addPhoto('new', '2026-07-21');
		deletePhotos('2026-06-10#0');
		for (let i = 0; i < 30; i++) {
			if (i === 5) act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
			fireEvent.keyDown(document.activeElement!, {key: 'ArrowRight', keyCode: 39});
			await act(() => jest.advanceTimersByTimeAsync(300));
			expect(card('new')).toBeUndefined();
		}
		expect(server.asked).toEqual(['index']);
		fireEvent.keyUp(document.activeElement!, {key: 'ArrowRight', keyCode: 39});
		await settle();
		expect(isInView('new')).toBe(true);
	});
});

describe('nothing moves under the eyes of the user', () => {
	const snapshot = () => Array.from(document.querySelectorAll<HTMLElement>('.onTop [data-asset-id]')).map((element) => element.getAttribute('data-asset-id')!).filter(isInView).map((id) => [id, topOf(id)]);

	test('photos that come and go above the screen, in new months and old ones', async () => {
		await openPhotos();
		await goToMay();
		const focused = focusedPhoto();
		const before = snapshot();
		addPhoto('august', '2026-08-01');
		addPhoto('july', '2026-07-21');
		deletePhotos(...takePhotos('2026-06').map(({id}) => id));
		await comeBack();
		expect(focusedPhoto()).toBe(focused);
		const inMay = ([id]: (string | number)[]) => String(id).startsWith('2026-05');
		expect(snapshot().filter(inMay)).toEqual(before.filter(inMay));
	});

	test('photos added to the day in focus leave its row in place', async () => {
		await openPhotos();
		await goToMay();
		const focused = '2026-05-20#4';
		await focusPhoto(focused);
		const top = topOf(focused);
		for (let i = 0; i < 12; i++) addPhoto(`new${i}`, '2026-05-20', 23);
		await comeBack();
		expect(focusedPhoto()).toBe(focused);
		expect(topOf(focused)).toBe(top);
	});

	test('the photo in focus deleted: the next one takes the focus, or the previous after the last of the day', async () => {
		await openPhotos();
		await goToMay();
		await focusPhoto('2026-05-20#1');
		const top = topOf('2026-05-20#1');
		deletePhotos('2026-05-20#1');
		await comeBack();
		expect(focusedPhoto()).toBe('2026-05-20#2');
		expect(topOf('2026-05-20#2')).toBe(top);

		await focusPhoto('2026-05-20#4');
		deletePhotos('2026-05-20#4');
		await comeBack();
		expect(focusedPhoto()).toBe('2026-05-20#3');
	});

	test('the day in focus deleted, then the whole month', async () => {
		await openPhotos();
		await goToMay();
		deletePhotos(...[0, 1, 2, 3, 4].map((i) => `2026-05-20#${i}`));
		await comeBack();
		expect(focusedPhoto()).toBe('2026-05-10#0');
		deletePhotos(...[0, 1, 2, 3, 4].map((i) => `2026-05-10#${i}`));
		await comeBack();
		expect(focusedPhoto()).toBe('2026-04-20#0');
	});

	test('the last photos of the library deleted, more than a screen of them: the last one left takes the focus', async () => {
		await openPhotos();
		await goTo('2026-02-10');
		deletePhotos(...['2026-02', '2026-03', '2026-04'].flatMap((month) => takePhotos(month).map(({id}) => id)));
		await comeBack();
		expect(focusedPhoto()).toBe('2026-05-10#4');
	});

	test('the focus stays where the user has put it, out of the photos', async () => {
		await openPhotos();
		const menu = screen.getByText('Search').closest<HTMLElement>(`.${spottableClass}`)!;
		act(() => void Spotlight.focus(menu as never));
		addPhoto('new', '2026-07-21');
		deletePhotos('2026-07-20#0');
		await comeBack();
		expect(isInView('new')).toBe(true);
		expect(document.activeElement).toBe(menu);
	});

	test('a photo that has the focus and is scrolled out of sight, with the wheel, does not bring it back', async () => {
		await openPhotos();
		act(() => { document.querySelector('.onTop .scroller')!.scrollTop = 4000; });
		await settle();
		expect(document.activeElement).toBe(document.body);
		addPhoto('new', '2026-07-21');
		await comeBack();
		expect(document.activeElement).toBe(document.body);
	});

	test('the date rail keeps its month selected when another comes in above', async () => {
		await openPhotos();
		await goToMay();
		const rail = document.querySelector<HTMLElement>('.onTop [role="scrollbar"]')!;
		act(() => void Spotlight.focus(rail as never));
		await press('ArrowDown');
		const month = rail.getAttribute('aria-valuetext');
		addPhoto('august', '2026-08-01');
		await comeBack();
		expect(rail.getAttribute('aria-valuetext')).toBe(month);
		expect(rail.getAttribute('aria-valuemax')).toBe('7');
	});
});

describe('at the very top, new photos come in on screen', () => {
	test('the first photo has the focus: the new first one takes it', async () => {
		await openPhotos();
		addPhoto('july', '2026-07-21');
		await comeBack();
		expect(focusedPhoto()).toBe('july');
		addPhoto('august', '2026-08-01');
		addPhoto('september', '2026-09-01');
		await comeBack();
		expect(focusedPhoto()).toBe('september');
	});

	test('another photo keeps the focus, unless they push it off the screen', async () => {
		await openPhotos();
		await focusPhoto('2026-07-20#2');
		addPhoto('new', '2026-07-21');
		await comeBack();
		expect(isInView('new')).toBe(true);
		expect(focusedPhoto()).toBe('2026-07-20#2');
		// Just under the screen, then far below.
		for (let i = 0; i < 15; i++) addPhoto(`more${i}`, '2026-07-22', 23);
		await comeBack();
		expect(focusedPhoto()).toBe('more0');
		await focusPhoto('more1');
		for (let i = 0; i < 40; i++) addPhoto(`others${i}`, '2026-07-23', 23);
		await comeBack();
		expect(focusedPhoto()).toBe('others0');
	});

	test('also after a scroll down and back up, which leaves the date half out of view', async () => {
		await openPhotos();
		await goToMay();
		for (let i = 0; i < 40 && focusedPhoto() !== '2026-07-20#0'; i++) await press('ArrowUp');
		await press('ArrowLeft');
		await focusPhoto('2026-07-20#0');
		addPhoto('new', '2026-07-21');
		await settle();
		await comeBack();
		expect(focusedPhoto()).toBe('new');
	});
});

describe('behind a photo on the whole screen', () => {
	const open = async (photo: string) => {
		fireEvent.click(card(photo)!);
		await settle();
		fireEvent.load(document.querySelector('.photo')!);
	};

	test('nothing is asked for and nothing changes; it is all there once closed', async () => {
		await openPhotos();
		await focusPhoto('2026-07-20#1');
		await open('2026-07-20#1');
		addPhoto('new', '2026-07-21');
		deletePhotos('2026-07-20#1');
		server.asked = [];
		await settle(2 * TWO_MINUTES);
		await comeBack();
		expect(server.asked).toEqual([]);
		expect(picture()).toBe('/preview/2026-07-20#1');
		expect(screen.getByText('2 / 60')).toBeTruthy();

		await press('GoBack');
		await settle();
		expect(picture()).toBeUndefined();
		expect(isInView('new')).toBe(true);
		expect(focusedPhoto()).toBe('2026-07-20#2');
	});

	test('one opened during a check is not disturbed by its answer', async () => {
		await openPhotos();
		deletePhotos('2026-07-20#1');
		act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
		await open('2026-07-20#1');
		expect(picture()).toBe('/preview/2026-07-20#1');
		expect(screen.getByText('2 / 60')).toBeTruthy();
		await press('GoBack');
		await settle();
		expect(focusedPhoto()).toBe('2026-07-20#2');
	});

	test('one closed before a check fell due asks for nothing', async () => {
		await openPhotos();
		await open('2026-07-20#1');
		await press('GoBack');
		await settle();
		expect(server.asked).toEqual([]);
	});
});

describe('changed in Settings, from another view', () => {
	const railMonth = () => document.querySelector('.onTop [role="scrollbar"]')!.getAttribute('aria-valuetext');
	afterEach(() => thumbnailSize.set('medium'));

	test.each(['small', 'large'] as const)('%s thumbnails: the photo that had the focus is still where it was', async (size) => {
		await openPhotos();
		await goToMay();
		await focusPhoto('2026-05-20#2');
		const [top, height] = [topOf('2026-05-20#2'), card('2026-05-20#2')!.getBoundingClientRect().height];
		await choose('Albums');
		act(() => thumbnailSize.set(size));
		await settle();
		const behind = document.querySelector('.behind [data-asset-id="2026-05-20#2"]')!.getBoundingClientRect();
		expect(Math.abs(behind.top - top)).toBeLessThanOrEqual(1);
		expect(behind.height > height).toBe(size === 'large');
		await choose('Photos');
		expect(focusedPhoto()).toBe('2026-05-20#2');
		// A larger photo may have to come up for its whole height to show.
		const back = card('2026-05-20#2')!.getBoundingClientRect();
		expect(back.bottom).toBeLessThanOrEqual(SCREEN.height);
		expect(behind.bottom <= SCREEN.height && back.top !== behind.top).toBe(false);
		// The rail is on the month at the top of the screen.
		const daysAbove = Array.from(document.querySelectorAll('.onTop [data-day]')).filter((day) => day.getBoundingClientRect().top <= 8);
		expect(railMonth()).toBe(daysAbove.pop()!.getAttribute('data-day')!.includes('2026-05') ? 'May 2026' : 'Jun 2026');
	});
});

describe('the photos of partners', () => {
	const addPartner = () => {
		for (const [i, day] of ['2026-08-01', '2026-06-10', '2026-05-20'].entries()) addPhoto(`partner${i}`, day, 23);
	};
	const switchPartners = async (isOn: boolean) => {
		await choose('Albums');
		act(() => partnerPhotos.set(isOn));
		await choose('Photos');
	};
	afterEach(() => partnerPhotos.set(true));

	test('leave Photos and come back to it; the photo that had the focus is still where it was', async () => {
		addPartner();
		await openPhotos();
		await goToMay();
		const focused = '2026-05-20#2';
		await focusPhoto(focused);
		const top = topOf(focused);
		expect(card('partner2')).toBeDefined();

		await switchPartners(false);
		expect(card('partner2')).toBeUndefined();
		expect(Math.abs(topOf(focused) - top)).toBeLessThanOrEqual(1);
		await switchPartners(true);
		expect(card('partner2')).toBeDefined();
		expect(Math.abs(topOf(focused) - top)).toBeLessThanOrEqual(1);
	});

	test.each([
		{isOn: false, to: 'another view'},
		{isOn: true, to: 'another view'},
		{isOn: false, to: 'another app'},
	])('the user leaves for $to as the choice ($isOn) applies, and is soon back: what has changed meanwhile is there', async ({isOn, to}) => {
		partnerPhotos.set(!isOn);
		addPartner();
		await openPhotos();
		await choose('Albums');
		act(() => partnerPhotos.set(isOn));
		server.delay = 200;
		await choose('Photos', 300);
		// The server has answered it all: only the arrows hold it back.
		await press('ArrowRight', 3);
		await (to === 'another app' ? setForeground(false, 100) : choose('Albums', 100));
		addPhoto('new', '2026-07-21');
		deletePhotos('2026-07-20#3');
		await (to === 'another app' ? setForeground(true, 100) : choose('Photos', 100));
		await settle(3000);
		expect(card('new')).toBeTruthy();
		expect(card('2026-07-20#3')).toBeUndefined();
		expect(!!card('partner0')).toBe(isOn);
	});

	test('are not among those of a photo opened before the server has answered, nor after', async () => {
		addPartner();
		await openPhotos();
		await goToMay();
		server.delay = 10000;
		await switchPartners(false);
		fireEvent.click(card('2026-05-20#0')!);
		await settle();
		// The partner's photo of that day comes before it, then those of June.
		await press('ArrowLeft');
		expect(picture()).toBe('/preview/2026-06-10#4');
		await settle(30000);
		await press('ArrowLeft', 5);
		expect(picture()).toBe('/preview/2026-06-20#4');
	});

	test('the months they are not in are not asked for again', async () => {
		addPartner();
		await openPhotos();
		await goToMay();
		await switchPartners(false);
		expect(server.asked[0]).toBe('index');
		expect(server.asked.slice(1).every((month) => ['2026-06', '2026-05', '2026-04'].includes(month))).toBe(true);
	});

	test('a server that is down says so after a while, and the choice applies once it answers', async () => {
		addPartner();
		await openPhotos();
		await goToMay();
		server.isDown = true;
		await switchPartners(false);
		expect(card('partner2')).toBeUndefined();
		expect(card('2026-05-20#2')).toBeDefined();
		await settle(20000);
		for (let i = 0; i < 300; i++) {
			await settle(1000);
			expect(card('partner2')).toBeUndefined();
			expect(document.activeElement!.textContent).toBe('Try again');
		}
		server.isDown = false;
		await choose('Try again');
		expect(isInView('2026-07-20#0')).toBe(true);
		expect(card('partner0')).toBeUndefined();
	});
});

describe('a server that does not answer', () => {
	test('a server that is down or slow leaves what is on screen, without a word, until the next check', async () => {
		await openPhotos();
		await goToMay();
		const focused = focusedPhoto();
		server.isDown = true;
		addPhoto('new', '2026-05-20', 1);
		onCommit.mockClear();
		await settle(TWO_MINUTES + 20000);
		expect(server.asked.length).toBeGreaterThan(1);
		expect(focusedPhoto()).toBe(focused);
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
		expect(card('new')).toBeUndefined();
		server.isDown = false;
		await settle(TWO_MINUTES);
		expect(card('new')).toBeTruthy();
		expect(focusedPhoto()).toBe(focused);
	});

	test('the photos of a month that has changed stay on screen for as long as the new ones fail', async () => {
		await openPhotos();
		await goToMay();
		addPhoto('new', '2026-03-20', 1);
		server.broken = '2026-03';
		await comeBack();
		await settle(20000);
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
		await goTo('2026-03-20');
		await settle(20000);
		expect(server.asked).toContain('2026-03');
		expect(focusedPhoto()).toMatch(/^2026-03-20#/);
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
		server.broken = undefined;
		await settle(TWO_MINUTES);
		expect(card('new')).toBeTruthy();
	});

	test('one that says nothing at all does not hold back the next checks', async () => {
		await openPhotos();
		server.isSilent = true;
		await comeBack();
		server.isSilent = false;
		addPhoto('new', '2026-07-21');
		await settle();
		expect(card('new')).toBeUndefined();
		await settle(40 * 1000);
		expect(isInView('new')).toBe(true);

		await choose('Albums');
		server.isSilent = true;
		await comeBack();
		server.isSilent = false;
		server.albums.Japan = [];
		await settle(40 * 1000);
		expect(screen.getByText('Japan')).toBeTruthy();
	});

	test('what the user waits for may take as long as it needs', async () => {
		server.isSilent = true;
		render(<App />);
		await settle(2 * TWO_MINUTES);
		expect(screen.getByText('Loading…')).toBeTruthy();
	});

	test.each([
		['Photos', [], '2026-07-20#0'],
		['Albums', ['Albums'], 'Italy'],
		['people to search for', ['Search'], 'Describe a photo'],
		['the people and places of Explore', ['Explore'], 'Zoe'],
	])('down since the start: Try again stays still, with the focus, until %s are there', async (_, way, first) => {
		server.isDown = true;
		render(<App />);
		for (const text of way) await choose(text);
		await settle(5000);
		const button = screen.getAllByRole('button', {name: 'Try again'}).find((element) => !element.closest('.behind'))!;
		act(() => void Spotlight.focus(button as never));
		server.asked = [];
		for (let i = 0; i < 300; i++) {
			await settle(1000);
			expect(document.activeElement).toBe(button);
		}
		// One pressed by the user shows that something is going on.
		fireEvent.click(button);
		await settle(10);
		expect(button.isConnected).toBe(false);
		await settle(5000);
		expect(document.activeElement!.textContent).toBe('Try again');

		server.isDown = false;
		await settle(TWO_MINUTES);
		await settle();
		const {activeElement} = document;
		expect(activeElement!.getAttribute('data-asset-id') ?? activeElement!.textContent).toContain(first);
	});
});
