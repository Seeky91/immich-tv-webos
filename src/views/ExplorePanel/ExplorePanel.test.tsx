import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {APIError} from '../../api/client';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {Person, Place} from '../../domain/types';
import {Page} from '../Page';
import ExplorePanel from './ExplorePanel';

const crowd = (named: number, unnamed: number): Person[] => Array.from({length: named + unnamed}, (_, i) => ({id: `p${i}`, name: i < named ? `Person ${i}` : ''}));
const place = (city: string, country: string | null, photoDate: string): Place => ({city, country, thumbnailAssetId: city, photoDate});
const onOpenDetail = jest.fn();
const settle = (ms = 100) => act(() => jest.advanceTimersByTimeAsync(ms));

async function open(overrides: Partial<Record<keyof PhotoRepository, unknown>> = {}) {
	const repository = {
		getPeople: async () => [],
		getPlaces: async () => [],
		canOrderByDateAdded: async () => true,
		thumbnailUrl: () => '',
		faceUrl: () => '',
		...overrides,
	} as unknown as PhotoRepository;
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<Page spotlightId="view-explore" isOnTop>
					<ExplorePanel contentWidth={1700} openedDetail={null} onOpenDetail={onOpenDetail} onOpenAccount={() => {}} />
				</Page>
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle();
}
const headings = () => screen.getAllByRole('heading', {level: 2}).map(({textContent}) => textContent);
const choose = (text: string, index = 0) => fireEvent.click(screen.getAllByText(text)[index]!);

beforeEach(() => {
	jest.useFakeTimers();
	onOpenDetail.mockClear();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

test('shows the first people who have a name, the latest places, and leads to all of them', async () => {
	await open({
		getPeople: async () => crowd(12, 5),
		getPlaces: async () => [place('Bergen', 'Norway', '2019'), place('Kyoto', 'Japan', '2024'), place('Lisbon', 'Portugal', '2025'), place('Oslo', 'Norway', '2020'), place('Porto', 'Portugal', '2021'), place('Tokyo', 'Japan', '2023')],
	});
	expect(headings()).toEqual(['People', 'Places', 'Library']);
	expect(screen.getAllByText(/^Person /).map(({textContent}) => textContent)).toEqual(Array.from({length: 8}, (_, i) => `Person ${i}`));
	expect(['Lisbon', 'Kyoto', 'Tokyo', 'Porto', 'Oslo'].every((city) => screen.getByText(city))).toBe(true);
	expect(screen.queryByText('Bergen')).toBeNull();
	expect(screen.getByText('6 places')).toBeTruthy();
	expect(screen.getByText('in 3 countries')).toBeTruthy();
	expect(document.activeElement!.textContent).toBe('Person 0');

	choose('Person 3');
	choose('See all');
	choose('Kyoto');
	choose('6 places');
	choose('Videos');
	choose('Recently added');
	choose('Archive');
	expect(onOpenDetail.mock.calls.map(([detail]) => detail)).toEqual([
		{kind: 'person', person: {id: 'p3', name: 'Person 3'}},
		{kind: 'people'},
		{kind: 'place', city: 'Kyoto'},
		{kind: 'places'},
		{kind: 'videos'},
		{kind: 'recent'},
		{kind: 'archive'},
	]);
});

test('a country is counted once, whatever names Immich gives it from one version to the next', async () => {
	await open({getPeople: async () => [], getPlaces: async () => [place('Ankara', 'Türkiye', '2025'), place('Izmir', 'Turkey', '2024'), place('Oslo', 'Norway', '2023')]});
	expect(screen.getByText('in 2 countries')).toBeTruthy();
});

test('faces without a name show when no one has one', async () => {
	await open({getPeople: async () => crowd(0, 20)});
	expect(document.querySelectorAll('[data-spotlight-id^="explore-person-"]')).toHaveLength(8);
});

test('what the server refuses to the key, does not know or has nothing of is left out, without a word', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	await open({
		getPeople: async () => { throw new APIError('Missing required permission: person.read', 403); },
		getPlaces: async () => [],
		canOrderByDateAdded: async () => false,
	});
	// At once: a refusal is not asked about again.
	expect(headings()).toEqual(['Library']);
	expect(screen.queryByText('Recently added')).toBeNull();
	expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
	expect(document.activeElement!.textContent).toContain('Videos');
});

test('a server out of reach gets a word and a way to try again, whose sections then take the focus', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	const getPeople = jest.fn().mockRejectedValue(new APIError('Bad gateway', 502));
	await open({getPeople, getPlaces: getPeople});
	await settle(10000);
	expect(screen.getByText('Server unavailable. Please try again later.')).toBeTruthy();
	expect(headings()).toEqual(['Library']);
	expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));

	getPeople.mockResolvedValue([]);
	fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
	await settle(1000);
	expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
	expect(document.activeElement!.textContent).toContain('Videos');
});
