import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {FloatingLayerDecorator} from '@enact/ui/FloatingLayer';
import {platformBack} from '@enact/webos/application';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {TimelineAsset, TimelineScope} from '../domain/types';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import type {DetailView, RoutePanelProps} from '../types/navigation';
import AppLayout from './AppLayout';

// Pages over pages. No view opens a page from a page yet, so the test does it, through the function the views have
// for that. Everything else is real: panels, grids, viewer, Spotlight.
const mockPlacesRender = jest.fn<void, [RoutePanelProps]>();
jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('./PlacesPanel', () => {
	const {SpottableButton} = jest.requireActual('../utils/spotlight');
	const PlacesPanel = (props: RoutePanelProps) => {
		mockPlacesRender(props);
		return <SpottableButton>places</SpottableButton>;
	};
	return {__esModule: true, default: PlacesPanel};
});

const BACK = {key: 'GoBack', keyCode: 461};
const photosOf = (owner: string): TimelineAsset[] =>
	[1, 2, 3].map((n) => ({id: `${owner}#${n}`, type: 'IMAGE', ratio: 1, localDateTime: '2026-03-01T12:00:00.000Z', durationSeconds: null}));
// The photos of the page named "under" come in once `arrive` is called, if `isLate`.
let isLate: boolean;
let arrive: () => void;
const send = async (owner: string) => {
	if (isLate && owner === 'under') await new Promise<void>((resolve) => { arrive = resolve; });
	return photosOf(owner);
};
const repository = {
	getBuckets: async () => [{timeBucket: '2026-03-01', count: 3}],
	getBucketAssets: async (_: string, scope: TimelineScope) => send(scope.kind === 'album' ? scope.albumId : 'library'),
	getAlbum: async (id: string) => ({id, albumName: `Album ${id}`, description: '', albumThumbnailAssetId: null, assetCount: 3, createdAt: '', order: 'desc', isShared: false}),
	searchByCity: send,
	thumbnailUrl: (id: string) => `/thumbnail/${id}`,
	previewUrl: (id: string) => `/preview/${id}`,
} as unknown as PhotoRepository;

const Layer = FloatingLayerDecorator('div') as React.ComponentType<{children: React.ReactNode}>;
const App: React.FC = () => {
	useWebOSKeys();
	return (
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<Layer>
					<AppLayout onOpenAccount={() => {}} accountLetter="Q" accountGradient="#123456" />
				</Layer>
			</RepositoryProvider>
		</QueryClientProvider>
	);
};

const settle = async () => {
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(20));
};
const openPage = async (detail: DetailView) => {
	act(() => mockPlacesRender.mock.lastCall![0].onOpenDetail(detail));
	await settle();
};
const focusCard = (id: string) => act(() => void Spotlight.focus(card(id) as never));
const pressBack = async () => {
	fireEvent.keyDown(window, BACK);
	fireEvent.keyUp(window, BACK);
	await settle();
};
const card = (id: string) => document.querySelector<HTMLElement>(`[data-asset-id="${id}"]`);
const focusedPhoto = () => document.activeElement!.getAttribute('data-asset-id');
const isOnScreen = (element: HTMLElement) => !element.closest('.panelHidden');
const pagesOnScreen = () => Array.from(document.querySelectorAll('.panelActive')).length;

const openPlaces = async () => {
	render(<App />);
	await settle();
	fireEvent.click(screen.getByText('Places').closest(`.${spottableClass}`)!);
	await settle();
};

beforeEach(() => {
	jest.useFakeTimers();
	isLate = false;
	(platformBack as jest.Mock).mockClear();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.useRealTimers();
});

const PAGES: [string, DetailView, DetailView][] = [
	['an album over a place', {kind: 'place', city: 'under'}, {kind: 'album', albumId: 'over'}],
	['an album over another', {kind: 'album', albumId: 'under'}, {kind: 'album', albumId: 'over'}],
	['a place over another', {kind: 'place', city: 'under'}, {kind: 'place', city: 'over'}],
];

test.each(PAGES)('%s: each takes the focus as it opens, and gives it back where it was', async (_, under, over) => {
	await openPlaces();
	await openPage(under);
	expect(focusedPhoto()).toBe('under#1');
	focusCard('under#2');

	await openPage(over);
	expect(focusedPhoto()).toBe('over#1');
	expect(isOnScreen(card('over#1')!)).toBe(true);
	expect(isOnScreen(card('under#2')!)).toBe(false);
	expect(pagesOnScreen()).toBe(1);

	await pressBack();
	expect(card('over#1')).toBeNull();
	expect(focusedPhoto()).toBe('under#2');
	expect(isOnScreen(card('under#2')!)).toBe(true);
	expect(pagesOnScreen()).toBe(1);

	await pressBack();
	expect(card('under#2')).toBeNull();
	expect(isOnScreen(screen.getByText('places'))).toBe(true);
	expect(platformBack).not.toHaveBeenCalled();
	await pressBack();
	expect(platformBack).toHaveBeenCalledTimes(1);
});

describe.each(PAGES)('%s that is still loading', (_, under, over) => {
	const openBoth = async () => {
		isLate = true;
		await openPlaces();
		await openPage(under);
		await openPage(over);
		expect(focusedPhoto()).toBe('over#1');
	};

	test('gets the focus on its first photo when they come in after the return', async () => {
		await openBoth();
		await pressBack();
		expect(card('under#1')).toBeNull();
		await act(async () => arrive());
		await settle();
		expect(focusedPhoto()).toBe('under#1');
	});

	test('or on the return, when they have come in meanwhile, behind', async () => {
		await openBoth();
		await act(async () => arrive());
		await settle();
		expect(focusedPhoto()).toBe('over#1');
		await pressBack();
		expect(focusedPhoto()).toBe('under#1');
	});
});

test('a photo opened from the page on top: Back closes the photo, the page, then the one beneath', async () => {
	await openPlaces();
	await openPage({kind: 'album', albumId: 'under'});
	focusCard('under#3');
	await openPage({kind: 'album', albumId: 'over'});
	fireEvent.click(card('over#1')!);
	await settle();
	fireEvent.keyDown(window, {key: 'ArrowRight', keyCode: 39});
	expect(document.querySelector('[data-spotlight-id="media-viewer"] img')!.getAttribute('src')).toBe('/preview/over#2');

	await pressBack();
	expect(focusedPhoto()).toBe('over#2');
	await pressBack();
	expect(focusedPhoto()).toBe('under#3');
	await pressBack();
	expect(card('under#3')).toBeNull();
});

test('leaves the focus in the menu when another view closes all the pages', async () => {
	await openPlaces();
	await openPage({kind: 'album', albumId: 'under'});
	await openPage({kind: 'album', albumId: 'over'});
	const photos = screen.getByText('Photos').closest<HTMLElement>(`.${spottableClass}`)!;
	photos.focus();
	fireEvent.click(photos);
	await settle();
	expect(card('under#1')).toBeNull();
	expect(document.activeElement).toBe(photos);
});

// Spotlight goes to the first element that has the id it is given, on screen or not.
test('nothing on the pages, nor in the photos kept behind them, has the same Spotlight id', async () => {
	await openPlaces();
	await openPage({kind: 'album', albumId: 'under'});
	await openPage({kind: 'album', albumId: 'over'});
	const ids = Array.from(document.querySelectorAll('[data-spotlight-id]')).map((element) => element.getAttribute('data-spotlight-id'));
	expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
	expect(document.querySelectorAll('[role="scrollbar"]')).toHaveLength(3);
});
