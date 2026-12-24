import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {act, render, screen} from '@testing-library/react';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {TimelineAsset, TimelineBucket, TimelineScope} from '../domain/types';
import {simulateScreen} from '../testing/simulatedScreen';
import {partnerPhotos, thumbnailSize} from '../utils/settings';
import {DetailPage} from './DetailPage';
import FavoritesPanel from './FavoritesPanel/FavoritesPanel';
import {Page} from './Page';

// The pages of a scope, with the real grid: what each asks for, and what it says of it.
const photo = (id: string, extra: Partial<TimelineAsset> = {}): TimelineAsset => ({id, type: 'IMAGE', ratio: 1.5, localDateTime: '2019-05-04T12:00:00.000Z', durationSeconds: null, ...extra});
const month = (timeBucket: string, count: number): TimelineBucket => ({timeBucket, count});

async function open(page: React.ReactElement, buckets: TimelineBucket[], assets: TimelineAsset[], hasMore = false) {
	const getBuckets = jest.fn(async (_scope: TimelineScope) => buckets);
	const repository = {
		getBuckets,
		getBucketAssets: async (timeBucket: string) => (timeBucket === buckets[0]!.timeBucket ? assets : []),
		search: async () => ({assets, hasMore}),
		thumbnailUrl: () => '',
		faceUrl: (id: string) => `/face/${id}`,
	} as unknown as PhotoRepository;
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<Page spotlightId="page-0" isOnTop>{page}</Page>
			</RepositoryProvider>
		</QueryClientProvider>
	);
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(20));
	return getBuckets.mock.lastCall?.[0];
}
const detail = (kind: 'videos' | 'recent' | 'archive') => <DetailPage detail={{kind}} contentWidth={1700} onBack={() => {}} onOpenDetail={() => {}} />;
const person = (name: string) => <DetailPage detail={{kind: 'person', person: {id: 'p1', name}}} contentWidth={1700} onBack={() => {}} onOpenDetail={() => {}} />;
const focusedPhoto = () => document.activeElement!.getAttribute('data-asset-id');
const texts = () => document.body.textContent!.replace(/\u00A0/g, ' ');
const back = () => screen.queryByRole('button', {name: 'Back'});

beforeEach(() => {
	jest.useFakeTimers();
	simulateScreen();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

test('a person: their face, name, and how many photos over which years', async () => {
	expect(await open(person('Zoe'), [month('2026-03-01', 3), month('2019-05-01', 40)], [photo('a')])).toEqual({kind: 'person', personId: 'p1'});
	expect(screen.getByRole('heading', {level: 1}).textContent).toBe('Zoe');
	expect(document.querySelector('img[src="/face/p1"]')).toBeTruthy();
	expect(texts()).toContain('43 items, 2019 to 2026');
	expect(focusedPhoto()).toBe('a');
	expect(back()).toBeTruthy();
});

test('a person without a name, all in one year', async () => {
	await open(person(''), [month('2026-03-01', 1)], [photo('a')]);
	expect(screen.getByRole('heading', {level: 1}).textContent).toBe('No name');
	expect(texts()).toContain('1 item, 2026');
});

test('favorites, a view of the menu, have no arrow', async () => {
	const panel = <FavoritesPanel contentWidth={1700} openedDetail={null} onOpenDetail={() => {}} onOpenAccount={() => {}} />;
	expect(await open(panel, [month('2026-03-01', 1234)], [photo('a')])).toEqual({kind: 'favorites'});
	expect(texts()).toContain('1,234 items');
	expect(focusedPhoto()).toBe('a');
	expect(back()).toBeNull();
	expect(screen.getByRole('button', {name: /Slideshow/})).toBeTruthy();
});

test('no favorites: says how to have some, with nothing to start', async () => {
	await open(<FavoritesPanel contentWidth={1700} openedDetail={null} onOpenDetail={() => {}} onOpenAccount={() => {}} />, [], []);
	expect(screen.getByText('No favorites yet')).toBeTruthy();
	expect(screen.queryByRole('button', {name: /Slideshow/})).toBeNull();
});

test('recently added: the days are those of the import', async () => {
	expect(await open(detail('recent'), [month('2026-03-01', 1)], [photo('a', {addedAt: '2024-03-08T09:00:00.000Z'})])).toEqual({kind: 'recent', withPartners: true});
	expect(texts()).toContain('Fri, Mar 8, 2024');
	expect(texts()).not.toContain('2019');
});

test('recently added: without the photos of partners once Photos goes without them', async () => {
	partnerPhotos.set(false);
	expect(await open(detail('recent'), [month('2026-03-01', 1)], [photo('a')])).toEqual({kind: 'recent', withPartners: false});
	partnerPhotos.set(true);
});

test.each([
	['the videos', detail('videos')],
	['the last ones added', detail('recent')],
	['the archive', detail('archive')],
	['a person', person('Zoe')],
	['the favorites', <FavoritesPanel key="favorites" contentWidth={1700} openedDetail={null} onOpenDetail={() => {}} onOpenAccount={() => {}} />],
])('the size chosen for the thumbnails is that of %s too', async (_, page) => {
	const height = () => document.querySelector<HTMLElement>('[data-asset-id="a"]')!.getBoundingClientRect().height;
	await open(page, [month('2026-03-01', 1)], [photo('a')]);
	const medium = height();
	act(() => thumbnailSize.set('large'));
	expect(height()).toBeGreaterThan(medium * 1.2);
	act(() => thumbnailSize.set('medium'));
	expect(height()).toBe(medium);
});

test('an empty archive gives the focus to the arrow', async () => {
	expect(await open(detail('archive'), [], [])).toEqual({kind: 'archive'});
	expect(screen.getByText('The archive is empty.')).toBeTruthy();
	expect(document.activeElement).toBe(back());
});

test('videos: by day, with neither a date rail nor a slideshow', async () => {
	await open(detail('videos'), [], [photo('v', {type: 'VIDEO', durationSeconds: 9})]);
	expect(focusedPhoto()).toBe('v');
	expect(texts()).toContain('1 item');
	expect(screen.queryByRole('scrollbar')).toBeNull();
	expect(screen.queryByRole('button', {name: /Slideshow/})).toBeNull();
});

test('videos: says when they are not all there', async () => {
	await open(detail('videos'), [], [photo('v', {type: 'VIDEO'}), photo('w', {type: 'VIDEO'})], true);
	expect(texts()).toContain('The latest 2');
});
