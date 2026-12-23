import React, {useState} from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {platformBack} from '@enact/webos/application';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {Album} from '../domain/types';
import {albumSort} from '../hooks/useAlbumSort';
import type {DetailView} from '../types/navigation';
import {forceFocus} from '../utils/spotlight';
import AlbumsPanel from './AlbumsPanel';

const mockGridRender = jest.fn();

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('../utils/spotlight', () => ({
	...jest.requireActual('../utils/spotlight'),
	forceFocus: jest.fn(),
}));
jest.mock('../components/CollectionGrid/CollectionGrid', () => ({
	offsetInCollection: () => 0,
	CollectionGrid: ({subtitle, toolbar, rail, emptyMessage, onFocus, children}: any) => {
		mockGridRender();
		return (
			<div onFocus={onFocus}>
				<span>{subtitle}</span>
				{toolbar}
				{emptyMessage}
				{children}
				{rail}
			</div>
		);
	},
}));
jest.mock('../components/AlbumCard', () => ({
	albumCardSpotlightId: (id: string) => id,
	AlbumCard: ({album, onSelect, isHidden}: {album: Album; onSelect: (id: string) => void; isHidden?: boolean}) => (
		<button data-testid={isHidden ? 'hidden-album' : 'album'} data-spotlight-id={album.id} onClick={() => onSelect(album.id)}>
			{album.albumName}
		</button>
	),
}));
jest.mock('@enact/sandstone/Input', () => {
	const {useRef} = jest.requireActual('react');
	const InputPopup = ({open, value, onComplete, onClose}: any) => {
		const inputRef = useRef(null);
		if (!open) return null;
		return (
			<div role="dialog">
				<input ref={inputRef} aria-label="text" defaultValue={value} />
				<button
					onClick={() => {
						onComplete({value: inputRef.current.value});
						onClose();
					}}
				>
					done
				</button>
			</div>
		);
	};
	return {InputPopup};
});

// The panel and, in place of the page AppLayout puts over it, a way to close that page.
const CoverablePanel = () => {
	const [detail, setDetail] = useState<DetailView | null>(null);
	return (
		<>
			<AlbumsPanel contentWidth={1600} openedDetail={detail} onOpenDetail={setDetail} onOpenAccount={() => {}} />
			{detail && <button onClick={() => setDetail(null)}>close album</button>}
		</>
	);
};

const MINUTE = 60 * 1000;
const album = (albumName: string, dates: Partial<Pick<Album, 'createdAt' | 'endDate'>> = {}): Album => ({
	id: albumName,
	albumName,
	description: '',
	albumThumbnailAssetId: null,
	assetCount: 1,
	createdAt: '2026-01-01T00:00:00.000Z',
	...dates,
});

function setup() {
	const server: {albums: (string | Album)[]; isUp: boolean} = {albums: ['Holidays'], isUp: true};
	const getAlbums = jest.fn(() =>
		server.isUp
			? Promise.resolve(server.albums.map((entry) => (typeof entry === 'string' ? album(entry) : entry)))
			: Promise.reject(new Error('unreachable'))
	);
	const queryClient = new QueryClient();
	const openTab = () =>
		render(
			<QueryClientProvider client={queryClient}>
				<RepositoryProvider repository={{getAlbums} as unknown as PhotoRepository}>
					<CoverablePanel />
				</RepositoryProvider>
			</QueryClientProvider>
		);
	return {server, getAlbums, openTab};
}

const wait = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const returnToApp = () => fireEvent(document, new Event('visibilitychange', {bubbles: true}));

describe('AlbumsPanel', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test('shows an album shared meanwhile when the tab is reopened, even right away', async () => {
		const {server, openTab} = setup();
		const {unmount: leaveTab} = openTab();
		await wait();
		leaveTab();
		server.albums = ['Holidays', 'Shared'];

		openTab();
		// The known list stays up while the new one loads.
		expect(screen.getByText('Holidays')).toBeTruthy();
		await wait();
		expect(screen.getByText('Shared')).toBeTruthy();
	});

	test('shows it when the app comes back to the foreground', async () => {
		const {server, openTab} = setup();
		openTab();
		await wait();
		server.albums = ['Holidays', 'Shared'];
		returnToApp();
		await wait();
		expect(screen.getByText('Shared')).toBeTruthy();
	});

	test('shows it while the list stays on screen, without re-rendering an unchanged list', async () => {
		const {server, getAlbums, openTab} = setup();
		openTab();
		await wait();
		mockGridRender.mockClear();
		await wait(5 * MINUTE);
		expect(getAlbums.mock.calls.length).toBeGreaterThan(1);
		expect(mockGridRender).not.toHaveBeenCalled();

		server.albums = ['Holidays', 'Shared'];
		await wait(2 * MINUTE);
		expect(screen.getByText('Shared')).toBeTruthy();
	});

	test('does not poll behind an open album, and refreshes when it closes', async () => {
		const {server, getAlbums, openTab} = setup();
		openTab();
		await wait();
		fireEvent.click(screen.getByText('Holidays'));
		await wait(60 * MINUTE);
		expect(getAlbums).toHaveBeenCalledTimes(1);

		server.albums = ['Holidays', 'Shared'];
		fireEvent.click(screen.getByText('close album'));
		expect(screen.getByText('Holidays')).toBeTruthy();
		await wait();
		expect(screen.getByText('Shared')).toBeTruthy();
	});

	test('keeps the list when a refresh fails, and recovers by itself', async () => {
		const {server, getAlbums, openTab} = setup();
		openTab();
		await wait();
		server.isUp = false;
		returnToApp();
		await wait(10 * 1000);
		expect(getAlbums.mock.calls.length).toBeGreaterThan(1);
		expect(screen.getByText('Holidays')).toBeTruthy();

		server.isUp = true;
		server.albums = ['Holidays', 'Shared'];
		await wait(2 * MINUTE);
		expect(screen.getByText('Shared')).toBeTruthy();
	});
});

describe('AlbumsPanel list tools', () => {
	const BACK = {key: 'GoBack', keyCode: 461};
	const family = [
		album('Noël 2016', {endDate: '2016-12-25T00:00:00.000Z', createdAt: '2025-12-24T12:00:00.000Z'}),
		album('Italie 2015', {endDate: '2015-08-30T00:00:00.000Z', createdAt: '2025-12-24T10:00:00.000Z'}),
		album('Noël 2012', {endDate: '2012-12-25T00:00:00.000Z', createdAt: '2025-12-24T11:00:00.000Z'}),
		album('Été 2026', {endDate: '2026-07-26T00:00:00.000Z', createdAt: '2026-07-28T09:00:00.000Z'}),
	];

	async function openWith(albums: Album[]) {
		const context = setup();
		context.server.albums = albums;
		const view = context.openTab();
		await wait();
		return {...context, ...view};
	}
	const shownAlbums = () => screen.queryAllByTestId('album').map((card) => card.textContent);
	const filterField = () => document.querySelector('[data-spotlight-id="album-filter"]')!;
	const openFilter = () => fireEvent.click(filterField());
	function filterBy(text: string) {
		openFilter();
		fireEvent.change(screen.getByLabelText('text'), {target: {value: text}});
		fireEvent.click(screen.getByText('done'));
	}
	function pressBack() {
		fireEvent.keyDown(window, BACK);
		fireEvent.keyUp(window, BACK);
	}

	beforeEach(() => {
		jest.useFakeTimers();
		albumSort.set('latest');
		(forceFocus as jest.Mock).mockClear();
		(platformBack as jest.Mock).mockClear();
	});
	afterEach(() => jest.useRealTimers());

	test('opens on the albums with the latest photos first', async () => {
		await openWith(family);
		expect(shownAlbums()).toEqual(['Été 2026', 'Noël 2016', 'Italie 2015', 'Noël 2012']);
		expect(screen.getByText('4 albums')).toBeTruthy();
	});

	test('reorders on a sort pill and keeps that choice for the next visit', async () => {
		const {unmount: leaveTab, openTab} = await openWith(family);
		fireEvent.click(screen.getByText('A–Z'));
		expect(shownAlbums()).toEqual(['Été 2026', 'Italie 2015', 'Noël 2012', 'Noël 2016']);
		fireEvent.click(screen.getByText('Recently added'));
		expect(shownAlbums()).toEqual(['Été 2026', 'Noël 2016', 'Noël 2012', 'Italie 2015']);

		leaveTab();
		openTab();
		await wait();
		expect(screen.getByRole('radio', {name: 'Recently added'}).getAttribute('aria-checked')).toBe('true');
	});

	test('filters by the text typed in the popup and says how many albums match', async () => {
		await openWith(family);
		filterBy('noel');
		expect(shownAlbums()).toEqual(['Noël 2016', 'Noël 2012']);
		expect(screen.getByText('2 of 4 albums')).toBeTruthy();
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	test('keeps the filtered-out cards mounted, so that clearing does not build them again', async () => {
		await openWith(family);
		const italie = screen.getByText('Italie 2015');
		filterBy('noel');
		expect(screen.getAllByTestId('hidden-album').map((card) => card.textContent)).toEqual(['Été 2026', 'Italie 2015']);
		fireEvent.click(screen.getByLabelText('Clear'));
		expect(screen.getByText('Italie 2015')).toBe(italie);
	});

	test('says when nothing matches, and one press on Clear brings the list back', async () => {
		await openWith(family);
		filterBy('zzz');
		expect(screen.getByText('No album matches “zzz”')).toBeTruthy();
		expect(shownAlbums()).toEqual([]);

		fireEvent.click(screen.getByLabelText('Clear'));
		expect(shownAlbums()).toHaveLength(4);
		expect(forceFocus).toHaveBeenLastCalledWith('album-filter');
	});

	test('Back clears the filter first, and only then leaves the app', async () => {
		await openWith(family);
		filterBy('noel');
		pressBack();
		expect(shownAlbums()).toHaveLength(4);
		expect(forceFocus).toHaveBeenLastCalledWith('album-filter');
		expect(platformBack).not.toHaveBeenCalled();

		pressBack();
		expect(platformBack).toHaveBeenCalledTimes(1);
	});

	test('Back leaves the filter alone while its popup is open, and inside an album', async () => {
		await openWith(family);
		filterBy('noel');
		openFilter();
		fireEvent.keyDown(window, BACK);
		fireEvent.click(screen.getByText('done'));
		expect(shownAlbums()).toEqual(['Noël 2016', 'Noël 2012']);

		fireEvent.click(screen.getByText('Noël 2012'));
		fireEvent.keyDown(window, BACK);
		fireEvent.click(screen.getByText('close album'));
		expect(shownAlbums()).toEqual(['Noël 2016', 'Noël 2012']);
	});

	test('keeps the filter when the list refreshes', async () => {
		const {server} = await openWith(family);
		filterBy('noel');
		server.albums = [...family, album('Noël 2026', {endDate: '2026-12-25T00:00:00.000Z'})];
		returnToApp();
		await wait();
		expect(shownAlbums()).toEqual(['Noël 2026', 'Noël 2016', 'Noël 2012']);
		expect(screen.getByText('3 of 5 albums')).toBeTruthy();
	});

	test('the album that has the focus goes: to the next one shown, not one the filter hides, then to the filter', async () => {
		const focus = jest.spyOn(Spotlight, 'focus');
		const {server} = await openWith(family);
		filterBy('noel');
		for (const [gone, heir] of [['Noël 2016', 'Noël 2012'], ['Noël 2012', 'album-filter']]) {
			server.albums = server.albums.filter((entry) => (entry as Album).id !== gone);
			focus.mockClear();
			returnToApp();
			await wait();
			expect(focus.mock.calls[0]).toEqual([heir]);
		}
		focus.mockRestore();
	});

	describe('jump rail', () => {
		const years = [2026, 2025, 2024, 2023];
		const places = ['Alpes', 'Bretagne', 'Corse', 'Dordogne'];
		const library = years.flatMap((year) => places.map((place) => album(`${place} ${year}`, {endDate: `${year}-06-01T00:00:00.000Z`})));

		test('stays away from a short list, where everything is already in view', async () => {
			await openWith(family);
			expect(screen.queryByRole('scrollbar')).toBeNull();
		});

		test('lists the years of a long list, and its initials in name order', async () => {
			await openWith(library);
			expect(screen.getByRole('scrollbar').textContent).toBe('2026202520242023');
			fireEvent.click(screen.getByText('A–Z'));
			expect(screen.getByRole('scrollbar').textContent).toBe('ABCD');
		});

		test('goes away when the filter leaves nothing to jump between', async () => {
			await openWith(library);
			filterBy('corse');
			expect(shownAlbums()).toHaveLength(4);
			expect(screen.queryByRole('scrollbar')).toBeNull();
		});

		test('follows the focused album', async () => {
			await openWith(library);
			fireEvent.focus(screen.getByText('Corse 2024'));
			expect(screen.getByRole('scrollbar').getAttribute('aria-valuetext')).toBe('2024');
		});

		test('steps through the sections and hands focus to the first album of the chosen one', async () => {
			await openWith(library);
			const rail = screen.getByRole('scrollbar');
			fireEvent.keyDown(rail, {key: 'ArrowDown', keyCode: 40});
			fireEvent.keyDown(rail, {key: 'ArrowDown', keyCode: 40});
			expect(rail.getAttribute('aria-valuetext')).toBe('2024');
			fireEvent.keyDown(rail, {key: 'ArrowLeft', keyCode: 37});
			expect(forceFocus).toHaveBeenLastCalledWith('Alpes 2024');
		});

		test('goes back to the first section when the filter or the order changes', async () => {
			await openWith(library);
			fireEvent.focus(screen.getByText('Dordogne 2023'));
			expect(screen.getByRole('scrollbar').getAttribute('aria-valuetext')).toBe('2023');
			fireEvent.click(screen.getByText('Recently added'));
			fireEvent.click(screen.getByText('Latest photos'));
			expect(screen.getByRole('scrollbar').getAttribute('aria-valuetext')).toBe('2026');
		});
	});
});
