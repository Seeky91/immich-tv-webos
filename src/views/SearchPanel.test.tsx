import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {forceFocus} from '../utils/spotlight';
import SearchPanel from './SearchPanel';

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('../utils/spotlight', () => ({
	...jest.requireActual('../utils/spotlight'),
	forceFocus: jest.fn(),
}));
jest.mock('../components/TimelineGrid/TimelineGrid', () => ({TimelineGrid: () => <div>results</div>}));
jest.mock('@enact/sandstone/Input', () => ({
	InputPopup: ({open, onComplete, onClose}: any) =>
		open ? (
			<button
				onClick={() => {
					onComplete({value: 'beach'});
					onClose();
				}}
			>
				type beach
			</button>
		) : null,
}));

const BACK = {key: 'GoBack', keyCode: 461};
const pressBack = () => {
	fireEvent.keyDown(window, BACK);
	fireEvent.keyUp(window, BACK);
};
const exits = () => (platformBack as jest.Mock).mock.calls.length;
// TanStack Query hands over each answer from a timer of its own: on the real clock, waiting for ours
// did not mean that one had run. On the fake one every timer due has.
const settle = () => act(() => jest.advanceTimersByTimeAsync(100));

async function openSearch(overrides: Partial<PhotoRepository> = {}) {
	const repository = {
		getPeople: async () => [{id: 'p1', name: 'Alice', assetCount: 0}],
		getBuckets: async () => [{timeBucket: '2026-03-01', count: 1}],
		searchSmart: async () => [{id: 'a1', type: 'IMAGE', ratio: 1, localDateTime: '2026-03-01T00:00:00.000Z', durationSeconds: null}],
		faceUrl: () => '',
		...overrides,
	} as unknown as PhotoRepository;
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<SearchPanel contentWidth={1600} openedDetail={null} onOpenDetail={jest.fn()} />
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle();
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('SearchPanel Back key', () => {
	beforeEach(() => jest.clearAllMocks());

	test('leaves a person for the search page, on that person, before it leaves the app', async () => {
		await openSearch();
		fireEvent.click(screen.getByText('Alice'));
		await settle();
		expect(screen.getByText('results')).toBeTruthy();

		pressBack();
		expect(screen.queryByText('results')).toBeNull();
		expect(forceFocus).toHaveBeenLastCalledWith('person-p1');
		expect(exits()).toBe(0);

		pressBack();
		expect(exits()).toBe(1);
	});

	test('clears a text search and goes back to the field', async () => {
		await openSearch();
		fireEvent.click(screen.getByText('Search your photos'));
		fireEvent.click(screen.getByText('type beach'));
		await settle();
		expect(screen.getByText('results')).toBeTruthy();

		pressBack();
		expect(screen.queryByText('results')).toBeNull();
		expect(screen.getByText('Search your photos')).toBeTruthy();
		expect(forceFocus).toHaveBeenLastCalledWith('search-field');
		expect(exits()).toBe(0);
	});

	test('leaves a search that failed, for the search page', async () => {
		await openSearch({searchSmart: jest.fn().mockRejectedValue(new APIError('Unauthorized', 401))});
		fireEvent.click(screen.getByText('Search your photos'));
		fireEvent.click(screen.getByText('type beach'));
		await settle();
		expect(screen.getByRole('button', {name: 'Try again'})).toBeTruthy();

		pressBack();
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
		expect(screen.getByText('Choose a person or search your photos')).toBeTruthy();
		expect(forceFocus).toHaveBeenLastCalledWith('search-field');
		expect(exits()).toBe(0);
	});

	test('leaves Back to the popup while typing a new search over results', async () => {
		await openSearch();
		fireEvent.click(screen.getByText('Alice'));
		await settle();
		fireEvent.click(screen.getByText('Search your photos'));
		pressBack();
		expect(screen.getByText('results')).toBeTruthy();
	});
});

describe('SearchPanel people list', () => {
	beforeAll(() => Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'}));
	afterAll(() => Spotlight.terminate());

	const PROMPT = 'Choose a person or search your photos';
	function show(getPeople: jest.Mock) {
		render(
			<QueryClientProvider client={new QueryClient()}>
				<RepositoryProvider repository={{getPeople} as unknown as PhotoRepository}>
					<SearchPanel contentWidth={1600} openedDetail={null} onOpenDetail={jest.fn()} />
				</RepositoryProvider>
			</QueryClientProvider>
		);
	}
	// Two retries, one then two seconds apart.
	const untilGivenUp = () => act(() => jest.advanceTimersByTimeAsync(5000));

	beforeEach(() => void jest.spyOn(console, 'error').mockImplementation(() => {}));
	afterEach(() => jest.restoreAllMocks());

	test('says why there is no one to choose when the server is out of reach, and tries again', async () => {
		const getPeople = jest.fn().mockRejectedValue(new APIError('Bad gateway', 502));
		show(getPeople);
		expect(screen.getByText(PROMPT)).toBeTruthy();
		await untilGivenUp();
		expect(screen.getByText('Server unavailable. Please try again later.')).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));

		getPeople.mockResolvedValue([]);
		fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
		await untilGivenUp();
		expect(screen.getByText(PROMPT)).toBeTruthy();
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
		expect(document.activeElement).toBe(screen.getByText('Search your photos').closest('.spottable'));
	});

	test('a person whose photos could not load keeps the focus when the network comes back', async () => {
		const getBuckets = jest.fn().mockRejectedValue(new APIError('Bad gateway', 502));
		await openSearch({getBuckets});
		fireEvent.click(screen.getByText('Alice'));
		await untilGivenUp();
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));
		getBuckets.mockResolvedValue([{timeBucket: '2026-03-01', count: 1}]);
		fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
		await untilGivenUp();
		expect(screen.getByText('results')).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByText('Alice').closest('.spottable'));
	});

	test('a key that may not list people still gets the search prompt', async () => {
		show(jest.fn().mockRejectedValue(new APIError('Forbidden', 403)));
		await untilGivenUp();
		expect(screen.getByText(PROMPT)).toBeTruthy();
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
	});
});
