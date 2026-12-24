import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {Person, Place, TimelineAsset} from '../domain/types';
import {simulateSizes} from '../testing/simulatedScreen';
import AppLayout from './AppLayout';

// What has the focus while a page loads, and once what had it is gone. Everything is real but the server.
let server: {people: string[]; places: string[]; albums: string[]; photos: string[]; isDown: boolean};
// The requests that wait for an answer, once held.
let held: (() => void)[] | null;
const answer = async <T,>(give: () => T): Promise<T> => {
	if (held) await new Promise<void>((resolve) => { held!.push(resolve); });
	if (server.isDown) throw new APIError('Bad gateway', 502);
	return give();
};
const photos = (): TimelineAsset[] => server.photos.map((id) => ({id, type: 'IMAGE', ratio: 1, localDateTime: '2026-03-01T12:00:00.000Z', durationSeconds: null}));
const person = (name: string): Person => ({id: name, name});
const place = (city: string): Place => ({city, country: null, thumbnailAssetId: city, photoDate: '2026-03-01'});
const repository = {
	getBuckets: () => answer(() => (server.photos.length ? [{timeBucket: '2026-03-01', count: server.photos.length}] : [])),
	getBucketAssets: () => answer(photos),
	getAlbums: () => answer(() => server.albums.map((id) => ({id, albumName: id, description: '', albumThumbnailAssetId: null, assetCount: 1, createdAt: ''}))),
	getAlbum: (id: string) => answer(() => ({id, albumName: id, description: '', albumThumbnailAssetId: null, assetCount: 1, createdAt: '', order: 'desc', isShared: false})),
	getPeople: () => answer(() => server.people.map(person)),
	getPlaces: () => answer(() => server.places.map(place)),
	search: () => answer(() => ({assets: photos(), hasMore: false})),
	canSearchByText: async () => true,
	canOrderByDateAdded: async () => true,
	faceUrl: (id: string) => `/face/${id}`,
	thumbnailUrl: (id: string) => `/thumbnail/${id}`,
	previewUrl: (id: string) => `/preview/${id}`,
} as unknown as PhotoRepository;

const App: React.FC<{isCovered?: boolean}> = ({isCovered = false}) => {
	const client = React.useMemo(() => new QueryClient(), []);
	return (
		<QueryClientProvider client={client}>
			<RepositoryProvider repository={repository}>
				<AppLayout isCovered={isCovered} onOpenAccount={() => {}} accountLetter="Q" accountGradient="#123456" />
			</RepositoryProvider>
		</QueryClientProvider>
	);
};
const settle = async (ms = 200) => {
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 5));
};
// Without the icons, which are characters of their font.
const textOf = (element: Element) => Array.from(element.textContent!).filter((character) => character === '♥' ? false : character.codePointAt(0)! < 0xe000).join('');
const focused = () => {
	const element = document.activeElement!;
	if (element === document.body) return 'nothing';
	return element.getAttribute('data-asset-id') ?? element.getAttribute('aria-label') ?? textOf(element);
};
// What can have the focus on the page on top, or in the menu.
const control = (name: string) => {
	const all = Array.from(document.querySelectorAll<HTMLElement>(`.${spottableClass}`)).filter((element) => !element.closest('.behind'));
	const found = all.find((element) => [element.getAttribute('aria-label'), element.getAttribute('data-asset-id')].includes(name) || textOf(element).startsWith(name)) ?? all.find((element) => textOf(element).includes(name));
	if (!found) throw new Error(`no ${name} among ${all.map(textOf).join(', ')}`);
	return found;
};
const focus = (name: string) => act(() => void Spotlight.focus(control(name) as never));
const choose = async (name: string) => {
	focus(name);
	fireEvent.click(control(name));
	await settle();
};
const hold = () => { held = []; };
const release = async () => {
	const waiting = held!;
	held = null;
	act(() => waiting.forEach((resolve) => resolve()));
	await settle();
};
const comeBack = async () => {
	act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
	await settle();
};
const open = async (...path: string[]) => {
	render(<App />);
	await settle();
	for (const name of path) await choose(name);
};

beforeEach(() => {
	jest.useFakeTimers();
	server = {people: ['Zoe', 'Max', 'Ana'], places: ['Kyoto', 'Lisbon', 'Oslo'], albums: ['Italy', 'Japan', 'Kenya'], photos: ['photo-1', 'photo-2'], isDown: false};
	held = null;
	simulateSizes();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

const PAGES: [string, string[], string][] = [
	['an album', ['Albums', 'Italy'], 'photo-1'],
	['a person', ['Explore', 'Zoe'], 'photo-1'],
	['a place', ['Explore', 'Oslo'], 'photo-1'],
	['the videos', ['Explore', 'Videos'], 'photo-1'],
	['the last photos added', ['Explore', 'Recently added'], 'photo-1'],
	['the archive', ['Explore', 'Archive'], 'photo-1'],
];

describe.each(PAGES)('%s, still loading', (_, [view, card], content) => {
	const openIt = async () => {
		await open(view!);
		hold();
		await choose(card!);
		expect(focused()).toBe('nothing');
	};

	// While nothing has the focus, Spotlight chooses where the first arrow goes.
	test.each(['Photos', 'Albums', 'Back'])('an arrow has gone to %s: what comes in takes the focus', async (landing) => {
		await openIt();
		focus(landing);
		await release();
		expect(focused()).toBe(content);
	});

	test('the user has gone from the page to the menu, and stays there', async () => {
		await openIt();
		focus('Back');
		focus(view!);
		await release();
		expect(focused()).toBe(view);
	});

	test('it is empty in the end: the arrow has the focus', async () => {
		server.photos = [];
		await open(view!);
		hold();
		await choose(card!);
		focus('Photos');
		await release();
		expect(focused()).toBe('Back');
	});

	test('it fails, Try again has the focus, and gives it to what comes in, whatever arrow is pressed meanwhile', async () => {
		await openIt();
		focus('Back');
		server.isDown = true;
		await release();
		await settle(10000);
		expect(focused()).toBe('Try again');
		server.isDown = false;
		hold();
		await choose('Try again');
		expect(focused()).toBe('nothing');
		focus('Photos');
		await release();
		expect(focused()).toBe(content);
	});
});

describe('a view of the menu, still loading', () => {
	test.each([['Explore', 'Zoe'], ['Albums', 'Italy'], ['Favorites', 'photo-1']])('%s: the user who has gone on to another entry stays there', async (view) => {
		await open();
		hold();
		await choose(view);
		focus('Search');
		await release();
		expect(focused()).toBe('Search');
	});
});

describe('a search, still loading', () => {
	const FIELD = 'Sunset';
	const searchFor = async () => {
		await open('Search');
		hold();
		await choose('Sunset');
		expect(focused()).toBe(FIELD);
	};

	test('the photos take the focus from the field, but not from the menu, where the user has gone', async () => {
		await searchFor();
		await release();
		expect(focused()).toBe('photo-1');

		hold();
		await choose('Clear');
		await choose('Snow');
		focus('Search');
		await release();
		expect(focused()).toBe('Search');
	});

	test('it fails, Try again has the focus, then the field until the photos come in', async () => {
		await searchFor();
		server.isDown = true;
		await release();
		await settle(10000);
		expect(focused()).toBe('Try again');
		server.isDown = false;
		hold();
		await choose('Try again');
		expect(focused()).toBe(FIELD);
		await release();
		expect(focused()).toBe('photo-1');
	});

	test('Left goes from the field to the menu, although a filter is below on the left', async () => {
		await open('Search');
		focus('Describe a photo');
		fireEvent.keyDown(document.activeElement!, {key: 'ArrowLeft', keyCode: 37});
		fireEvent.keyUp(document.activeElement!, {key: 'ArrowLeft', keyCode: 37});
		await settle();
		expect(focused()).toBe('Search');
	});

	test('chosen again in the menu, it gives the focus back to the photo that had it', async () => {
		await searchFor();
		await release();
		focus('photo-2');
		await choose('Search');
		expect(focused()).toBe('photo-2');
	});
});

describe('what had the focus is gone', () => {
	test.each<[string, string[], string, () => void, string]>([
		['a person in Explore', ['Explore'], 'Max', () => { server.people = ['Zoe', 'Ana']; }, 'Ana'],
		['the last person in Explore', ['Explore'], 'Ana', () => { server.people = ['Zoe', 'Max']; }, 'See all'],
		['everyone in Explore', ['Explore'], 'Max', () => { server.people = []; }, 'Kyoto'],
		['a place in Explore', ['Explore'], 'Lisbon', () => { server.places = ['Kyoto', 'Oslo']; }, 'Oslo'],
		['every place in Explore', ['Explore'], '3 places', () => { server.places = []; }, 'Videos'],
		['a person in Search', ['Search'], 'Max', () => { server.people = ['Zoe', 'Ana']; }, 'Ana'],
		['everyone in Search', ['Search'], 'Max', () => { server.people = []; }, 'Sunset'],
		['one of the places', ['Explore', '3 places'], 'Lisbon', () => { server.places = ['Kyoto', 'Oslo']; }, 'Oslo'],
		['the last of the places', ['Explore', '3 places'], 'Oslo', () => { server.places = ['Kyoto', 'Lisbon']; }, 'Lisbon'],
		['every place', ['Explore', '3 places'], 'Oslo', () => { server.places = []; }, 'Explore'],
		['one of the albums', ['Albums'], 'Japan', () => { server.albums = ['Italy', 'Kenya']; }, 'Kenya'],
		['two albums at once', ['Albums'], 'Japan', () => { server.albums = ['Kenya']; }, 'Kenya'],
		['every album', ['Albums'], 'Japan', () => { server.albums = []; }, 'Albums'],
	])('%s', async (_, path, name, change, heir) => {
		await open(...path);
		focus(name);
		change();
		await comeBack();
		expect(focused()).toMatch(new RegExp(`^${heir}`));
	});

	test('while the user is elsewhere, who keeps the focus', async () => {
		await open('Explore');
		focus('Max');
		focus('Explore');
		server.people = ['Zoe'];
		await comeBack();
		expect(focused()).toBe('Explore');
	});

	test('the person whose photos were on screen: on the way back, the next one takes it', async () => {
		await open('Explore', 'Max');
		server.people = ['Zoe', 'Ana'];
		await choose('Back');
		expect(focused()).toBe('Ana');
	});

	test('every photo of a place, while one is on the whole screen: it stays there until Back', async () => {
		await open('Explore', 'Lisbon');
		await choose('photo-1');
		const viewer = () => document.querySelector('[data-spotlight-id="media-viewer-stage"]');
		server.photos = [];
		await comeBack();
		expect(viewer()).toBeTruthy();
		fireEvent.keyDown(document.activeElement!, {key: 'GoBack', keyCode: 461});
		fireEvent.keyUp(document.activeElement!, {key: 'GoBack', keyCode: 461});
		await settle();
		expect(viewer()).toBeNull();
		expect(focused()).toBe('Back');
	});
});

describe('a library without a photo', () => {
	test('opens with the focus on the menu', async () => {
		server.photos = [];
		await open();
		expect(focused()).toBe('Photos');
	});
});

describe('opened behind the accounts, after signing out of another', () => {
	const openBehind = async () => {
		const {rerender} = render(<App isCovered />);
		await settle(10000);
		return async () => {
			// The panel lets go of the focus it had.
			act(() => (document.activeElement as HTMLElement).blur());
			rerender(<App />);
			await settle();
		};
	};

	test.each<[string, () => void, string]>([
		['the photos', () => {}, 'photo-1'],
		['Try again', () => { server.isDown = true; }, 'Try again'],
		['the menu, without a photo', () => { server.photos = []; }, 'Photos'],
	])('%s: the focus goes there once the panel is closed', async (_, change, expected) => {
		change();
		const close = await openBehind();
		await close();
		expect(focused()).toBe(expected);
	});
});
