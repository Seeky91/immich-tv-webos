import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {render, waitFor} from '@testing-library/react';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {TimelineGridTimeline} from '../components/TimelineGrid/TimelineGrid';
import AlbumView from './AlbumView';

let mockTimeline: TimelineGridTimeline | undefined;
jest.mock('../components/AssetGridView', () => ({
	AssetGridView: ({timeline}: {timeline: TimelineGridTimeline}) => {
		mockTimeline = timeline;
		return null;
	},
}));

test('tells the grid whose slideshow it is: an album shared with others is shuffled another way', async () => {
	const repository = {
		getAlbum: async () => ({id: 'al1', albumName: 'Ours', assetCount: 1, order: 'asc', isShared: true}),
		getBuckets: async () => [{timeBucket: '2026-03-01', count: 1}],
	} as unknown as PhotoRepository;
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<AlbumView albumId="al1" onBack={jest.fn()} contentWidth={1600} />
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await waitFor(() => expect(mockTimeline?.scope).toEqual({kind: 'album', albumId: 'al1', order: 'asc', isShared: true}));
});
