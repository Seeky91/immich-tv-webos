import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {Album} from '../domain/types';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import {NAVIGATION_RAIL_ID} from '../utils/constants';
import AppLayout from './AppLayout';

// The real panels, detail views, menu and Spotlight. Only the photo grid is simplified: one photo, a
// "scrolled" state to lose, and a viewer that has the Back key while it is open.
const mockGridRender = jest.fn();
jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('../components/TimelineGrid/TimelineGrid', () => {
	const {forwardRef, useEffect, useState} = jest.requireActual('react');
	const {SpottableButton} = jest.requireActual('../utils/spotlight');
	const keys = jest.requireActual('../hooks/useWebOSKeys');
	const Viewer = ({onClose}: {onClose: () => void}) => {
		keys.useWebOSKeys({onBack: onClose});
		return <div>viewer</div>;
	};
	const TimelineGrid = forwardRef(({timeline}: any, _ref: unknown) => {
		const [isOpen, setIsOpen] = useState(false);
		const [isScrolled, setIsScrolled] = useState(false);
		const requestMonths = timeline?.requestMonths;
		useEffect(() => requestMonths?.(['2026-03-01']), [requestMonths]);
		const name = timeline ? timeline.scope.kind : 'list';
		mockGridRender(name);
		return (
			<div>
				<SpottableButton onClick={() => setIsOpen(true)}>{`photo of ${name}`}</SpottableButton>
				<SpottableButton onClick={() => setIsScrolled(true)}>{`${name} ${isScrolled ? 'scrolled' : 'at the top'}`}</SpottableButton>
				{isOpen && <Viewer onClose={() => setIsOpen(false)} />}
			</div>
		);
	});
	return {TimelineGrid};
});
jest.mock('@enact/sandstone/Input', () => ({
	InputPopup: ({open, onComplete, onClose}: any) =>
		open ? (
			<button
				onClick={() => {
					onComplete({value: 'ita'});
					onClose();
				}}
			>
				type ita
			</button>
		) : null,
}));

const MINUTE = 60 * 1000;
const BACK = {key: 'GoBack', keyCode: 461};
const album = (albumName: string): Album => ({
	id: albumName.toLowerCase(),
	albumName,
	description: '',
	albumThumbnailAssetId: null,
	assetCount: 1,
	createdAt: '2026-01-01T00:00:00.000Z',
});
const photo = {id: 'a1', type: 'IMAGE', ratio: 1, localDateTime: '2026-03-01T00:00:00.000Z', durationSeconds: null};

// In steps: React only renders between two of them, and one answer often leads to the next request.
async function settle(ms = 100) {
	for (let i = 0; i < 10; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 10));
}
const exits = () => (platformBack as jest.Mock).mock.calls.length;
const focused = () => (document.activeElement === document.body ? 'nothing' : document.activeElement?.textContent);
const rail = () => within(document.getElementById(NAVIGATION_RAIL_ID)!);
// Out of sight rather than unmounted: only a class says so here, without a style sheet.
const isOnScreen = (element: HTMLElement) => !element.closest('.behind');
const layoutText = () => document.body.textContent;

async function pressBack() {
	fireEvent.keyDown(window, BACK);
	fireEvent.keyUp(window, BACK);
	await settle();
}
// OK on what has focus.
async function choose(element: HTMLElement) {
	const target = element.closest<HTMLElement>(`.${spottableClass}`)!;
	act(() => void Spotlight.focus(target as never));
	fireEvent.click(target);
	await settle();
}
const openTab = (label: string) => choose(rail().getByText(label));

// App.tsx installs the Back bridge whatever is on screen.
const WithBackBridge: React.FC<{children: React.ReactNode}> = ({children}) => {
	useWebOSKeys();
	return <>{children}</>;
};

async function openApp() {
	const server = {albums: [album('Italy'), album('Norway')]};
	const repository = {
		getBuckets: jest.fn(async () => [{timeBucket: '2026-03-01', count: 1}]),
		getBucketAssets: jest.fn(async () => [photo]),
		getAlbums: jest.fn(async () => server.albums),
		getAlbum: jest.fn(async (id: string) => ({...server.albums.find((a) => a.id === id)!, order: 'desc', isShared: false})),
		getPeople: jest.fn(async () => [{id: 'p1', name: 'Alice'}]),
		getPlaces: jest.fn(async () => ['Lyon', 'Oslo'].map((city) => ({city, country: null, thumbnailAssetId: 'x', photoDate: '2026-03-01'}))),
		canOrderByDateAdded: async () => true,
		search: jest.fn(async () => ({assets: [photo], hasMore: false})),
		canSearchByText: async () => true,
		thumbnailUrl: () => '',
		faceUrl: () => '',
	};
	const queryClient = new QueryClient();
	const layout = (session: number) => (
		<WithBackBridge>
			<QueryClientProvider client={queryClient}>
				<RepositoryProvider key={session} repository={repository as unknown as PhotoRepository}>
					<AppLayout isCovered={false} onOpenAccount={() => {}} accountLetter="Q" accountGradient="#123456" />
				</RepositoryProvider>
			</QueryClientProvider>
		</WithBackBridge>
	);
	const {rerender, unmount} = render(layout(1));
	await settle();
	return {server, repository, unmount, openSession: async (session: number) => { rerender(layout(session)); await settle(); }};
}

beforeEach(() => {
	Element.prototype.scrollTo = () => {};
	jest.useFakeTimers();
	localStorage.clear();
	(platformBack as jest.Mock).mockClear();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.useRealTimers();
});

test('the menu lists the views in order, then the account', async () => {
	await openApp();
	const labels = rail().getAllByRole('button').map((button) => button.querySelector('span')!.textContent);
	expect(labels.slice(0, 6)).toEqual(['Photos', 'Explore', 'Albums', 'Favorites', 'Search', 'Settings']);
	expect(rail().getAllByRole('button').pop()!.textContent).toContain('Account');
});

test.each(['Photos', 'Explore', 'Albums', 'Favorites', 'Search', 'Settings'])('Back on %s asks once to leave the app, and leaves it on screen', async (label) => {
	await openApp();
	await openTab(label);
	const shown = layoutText();
	await pressBack();
	expect(exits()).toBe(1);
	expect(layoutText()).toBe(shown);
});

const DETAILS: [string, string, string, string][] = [
	['an album', 'Albums', 'Norway', 'photo of album'],
	['a place', 'Explore', 'Oslo', 'photo of list'],
	['a person', 'Explore', 'Alice', 'photo of person'],
	['a person found from Search', 'Search', 'Alice', 'photo of person'],
];

describe.each(DETAILS)('%s', (_, tab, card, content) => {
	test('opens on its photos, in place of the list', async () => {
		await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		expect(focused()).toBe(content);
		expect(isOnScreen(screen.getByText(content))).toBe(true);
		// One panel at a time: an empty one would still push the page out of the screen.
		expect(document.querySelectorAll('.onTop')).toHaveLength(1);
		// The page may carry the name of what it was opened from: only the list has it on something to choose.
		expect(screen.queryAllByText(card).filter((element) => element.closest(`.${spottableClass}`) && isOnScreen(element))).toEqual([]);
	});

	test('Back returns to the list, on the card it was opened from, and only then leaves the app', async () => {
		await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		await pressBack();
		expect(screen.queryByText(content)).toBeNull();
		expect(focused()).toContain(card);
		expect(isOnScreen(screen.getByText(card))).toBe(true);
		expect(exits()).toBe(0);
		await pressBack();
		expect(exits()).toBe(1);
	});

	test('so does the arrow at the top of the page', async () => {
		await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		await choose(document.querySelector<HTMLElement>('[data-spotlight-id^="grid-back"]')!);
		expect(focused()).toContain(card);
		expect(exits()).toBe(0);
	});

	test('a held Back key closes it without going on to leave the app', async () => {
		await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		fireEvent.keyDown(window, BACK);
		await settle();
		fireEvent.keyDown(window, {...BACK, repeat: true});
		fireEvent.keyUp(window, BACK);
		await settle();
		expect(focused()).toContain(card);
		expect(exits()).toBe(0);
	});

	test('Back closes the viewer first', async () => {
		await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		await choose(screen.getByText(content));
		expect(screen.getByText('viewer')).toBeTruthy();
		await pressBack();
		expect(screen.queryByText('viewer')).toBeNull();
		expect(screen.getByText(content)).toBeTruthy();
		await pressBack();
		expect(focused()).toContain(card);
		expect(exits()).toBe(0);
	});

	test('its own menu entry closes it as Back does, another one for good', async () => {
		await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		await openTab(tab);
		expect(screen.queryByText(content)).toBeNull();
		expect(focused()).toContain(card);

		await choose(screen.getByText(card));
		await openTab('Photos');
		expect(screen.queryByText(content)).toBeNull();
		await pressBack();
		expect(exits()).toBe(1);

		await openTab(tab);
		expect(screen.getByText(card)).toBeTruthy();
		expect(screen.queryByText(content)).toBeNull();
		await pressBack();
		expect(exits()).toBe(2);
	});

	test('a session that ends or changes closes it: the next one starts on Photos, with nothing left for Back to close', async () => {
		const {openSession, unmount} = await openApp();
		await openTab(tab);
		await choose(screen.getByText(card));
		await openSession(2);
		expect(screen.queryByText(content)).toBeNull();
		expect(screen.queryByText(card)).toBeNull();
		await pressBack();
		expect(exits()).toBe(1);

		await openTab(tab);
		await choose(screen.getByText(card));
		unmount();
		await pressBack();
		expect(exits()).toBe(2);
	});
});

describe('what a tab keeps', () => {
	test('Photos stays as it was left, whatever is opened meanwhile', async () => {
		const {repository} = await openApp();
		await choose(screen.getByText('main at the top'));
		const photos = screen.getByText('main scrolled');
		await openTab('Albums');
		expect(isOnScreen(photos)).toBe(false);
		await choose(screen.getByText('Norway'));
		await pressBack();
		await openTab('Explore');
		await openTab('Photos');
		expect(screen.getByText('main scrolled')).toBe(photos);
		expect(isOnScreen(photos)).toBe(true);
		expect(repository.getBucketAssets.mock.calls.filter(([, scope]: any) => scope.kind === 'main')).toHaveLength(1);
	});

	// A hidden timeline costs as much to render as one on screen (TV hardware).
	test('Photos is not rendered again when an album opens or closes', async () => {
		await openApp();
		await openTab('Albums');
		mockGridRender.mockClear();
		await choose(screen.getByText('Norway'));
		await pressBack();
		expect(focused()).toContain('Norway');
		expect(mockGridRender).toHaveBeenCalledWith('album');
		expect(mockGridRender).not.toHaveBeenCalledWith('main');
	});

	test('Albums keeps its filter behind an open album, and starts afresh from the menu', async () => {
		await openApp();
		await openTab('Albums');
		await choose(document.querySelector<HTMLElement>('[data-spotlight-id="album-filter"]')!);
		fireEvent.click(screen.getByText('type ita'));
		await settle();
		expect(screen.getByText('1 of 2 albums')).toBeTruthy();

		await choose(screen.getByText('Italy'));
		await pressBack();
		expect(screen.getByText('1 of 2 albums')).toBeTruthy();
		expect(focused()).toContain('Italy');
		// Back then undoes the filter, and only after that leaves the app.
		await pressBack();
		expect(screen.getByText('2 albums')).toBeTruthy();
		expect(exits()).toBe(0);

		await choose(document.querySelector<HTMLElement>('[data-spotlight-id="album-filter"]')!);
		fireEvent.click(screen.getByText('type ita'));
		await openTab('Photos');
		await openTab('Albums');
		expect(screen.getByText('2 albums')).toBeTruthy();
	});

	test('Search is as it was behind a person, and starts afresh from the menu', async () => {
		await openApp();
		await openTab('Search');
		await choose(screen.getByText('Alice'));
		expect(isOnScreen(screen.getByText('Describe a photo'))).toBe(false);
		await pressBack();
		expect(isOnScreen(screen.getByText('Describe a photo'))).toBe(true);
		expect(focused()).toBe('Alice');

		await choose(screen.getByText('Describe a photo'));
		fireEvent.click(screen.getByText('type ita'));
		await settle();
		expect(isOnScreen(screen.getByText('photo of list'))).toBe(true);
		// Back then undoes the search, and only after that leaves the app.
		await pressBack();
		expect(screen.queryByText('photo of list')).toBeNull();
		expect(exits()).toBe(0);

		await choose(screen.getByText('Describe a photo'));
		fireEvent.click(screen.getByText('type ita'));
		await openTab('Photos');
		await openTab('Search');
		expect(screen.queryByText('photo of list')).toBeNull();
	});
});

describe('the focus', () => {
	const isInMenu = () => !!document.activeElement!.closest(`#${NAVIGATION_RAIL_ID}`);

	test('goes to the first photo at launch', async () => {
		await openApp();
		expect(focused()).toBe('photo of main');
	});

	test.each([
		['Photos', 'photo of main'],
		['Explore', 'Alice'],
		['Albums', 'Italy'],
		['Favorites', 'photo of favorites'],
		['Search', 'Describe a photo'],
		['Settings', 'Accounts'],
	])('%s takes it from its entry of the menu', async (label, first) => {
		await openApp();
		await openTab(label);
		expect(focused()).toContain(first);
	});

	test('comes back to the photo that had it last', async () => {
		await openApp();
		await choose(screen.getByText('main at the top'));
		await openTab('Explore');
		await openTab('Photos');
		expect(focused()).toBe('main scrolled');
	});

	test('stays where the user takes it before the page is ready', async () => {
		const {repository} = await openApp();
		let answer: () => void = () => {};
		repository.getAlbums.mockImplementationOnce(() => new Promise((resolve) => { answer = () => resolve([album('Italy')]); }));
		await openTab('Albums');
		expect(isInMenu()).toBe(true);
		act(() => rail().getByText('Search').closest<HTMLElement>(`.${spottableClass}`)!.focus());
		await act(async () => answer());
		await settle();
		expect(screen.getByText('Italy')).toBeTruthy();
		expect(focused()).toContain('Search');
	});

	test.each([true, false])('comes back to Explore, still loading as a page opened over it with a click: loaded meanwhile: %s', async (isLoadedBehind) => {
		const {repository} = await openApp();
		let answer: () => void = () => {};
		const isAnswered = new Promise<void>((resolve) => { answer = resolve; });
		const [people, places] = [await repository.getPeople(), await repository.getPlaces()];
		repository.getPeople.mockImplementation(() => isAnswered.then(() => people));
		repository.getPlaces.mockImplementation(() => isAnswered.then(() => places));
		await openTab('Explore');
		expect(isInMenu()).toBe(true);
		// The pointer of a Magic Remote: Explore has never had the focus.
		fireEvent.click(screen.getByText('Archive').closest(`.${spottableClass}`)!);
		await settle();
		expect(focused()).toBe('photo of archive');

		const finish = async () => { await act(async () => answer()); await settle(); };
		if (isLoadedBehind) await finish();
		await pressBack();
		expect(focused()).toContain('Archive');
		await finish();
		expect(screen.getByText('Alice')).toBeTruthy();
		expect(focused()).toContain('Archive');
	});

	test('takes four Backs from a photo to Explore, through everyone and a person', async () => {
		await openApp();
		await openTab('Explore');
		await choose(screen.getAllByText('See all')[0]!);
		expect(focused()).toBe('Alice');
		await choose(document.activeElement as HTMLElement);
		expect(focused()).toBe('photo of person');
		await choose(document.activeElement as HTMLElement);
		expect(screen.getByText('viewer')).toBeTruthy();

		await pressBack();
		expect(screen.queryByText('viewer')).toBeNull();
		await pressBack();
		expect(screen.queryByText('photo of person')).toBeNull();
		expect(focused()).toBe('Alice');
		expect(document.activeElement!.getAttribute('data-spotlight-id')).toBe('people-p1');
		await pressBack();
		expect(focused()).toContain('See all');
		expect(exits()).toBe(0);
		await pressBack();
		expect(exits()).toBe(1);
	});
});

describe('the album list behind an open album', () => {
	test('is not asked for again until the album closes, then at once', async () => {
		const {server, repository} = await openApp();
		await openTab('Albums');
		await choose(screen.getByText('Norway'));
		await settle(60 * MINUTE);
		expect(repository.getAlbums).toHaveBeenCalledTimes(1);

		server.albums = [album('Italy'), album('Norway'), album('Shared')];
		let answer: () => void = () => {};
		repository.getAlbums.mockImplementationOnce(() => new Promise((resolve) => { answer = () => resolve(server.albums); }));
		await pressBack();
		expect(repository.getAlbums).toHaveBeenCalledTimes(2);
		// The known list stays up, with its focus, while the new one loads.
		expect(focused()).toContain('Norway');
		expect(screen.queryByText('Shared')).toBeNull();
		await act(async () => answer());
		await settle();
		expect(screen.getByText('Shared')).toBeTruthy();
		expect(focused()).toContain('Norway');

		await settle(3 * MINUTE);
		expect(repository.getAlbums.mock.calls.length).toBeGreaterThan(2);
	});

	test('follows the app coming back to the foreground', async () => {
		const {repository} = await openApp();
		await openTab('Albums');
		await choose(screen.getByText('Norway'));
		fireEvent(document, new Event('visibilitychange', {bubbles: true}));
		await settle();
		expect(repository.getAlbums).toHaveBeenCalledTimes(2);
		expect(screen.getByText('photo of album')).toBeTruthy();
	});
});
