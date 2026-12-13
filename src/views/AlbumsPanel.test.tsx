import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {Album} from '../domain/types';
import AlbumsPanel from './AlbumsPanel';

const mockGridRender = jest.fn();

jest.mock('../components/CollectionGrid/CollectionGrid', () => ({
	CollectionGrid: ({children}: {children: React.ReactNode}) => {
		mockGridRender();
		return <div>{children}</div>;
	},
}));
jest.mock('../components/AlbumCard', () => ({
	albumCardSpotlightId: (id: string) => id,
	AlbumCard: ({album, onSelect}: {album: Album; onSelect: (id: string) => void}) => <button onClick={() => onSelect(album.id)}>{album.albumName}</button>,
}));
jest.mock('./AlbumView', () => ({
	__esModule: true,
	default: ({onBack}: {onBack: () => void}) => <button onClick={onBack}>close album</button>,
}));

const MINUTE = 60 * 1000;
const album = (albumName: string): Album => ({id: albumName, albumName, description: '', albumThumbnailAssetId: null, assetCount: 1});

function setup() {
	const server = {albums: ['Holidays'], isUp: true};
	const getAlbums = jest.fn(() => (server.isUp ? Promise.resolve(server.albums.map(album)) : Promise.reject(new Error('unreachable'))));
	const queryClient = new QueryClient();
	const openTab = () =>
		render(
			<QueryClientProvider client={queryClient}>
				<RepositoryProvider repository={{getAlbums} as unknown as PhotoRepository}>
					<AlbumsPanel contentWidth={1600} />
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
