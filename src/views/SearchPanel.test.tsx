import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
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
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

async function openSearch() {
	const repository = {
		getPeople: async () => [{id: 'p1', name: 'Alice', assetCount: 0}],
		getBuckets: async () => [{timeBucket: '2026-03-01', count: 1}],
		searchSmart: async () => [{id: 'a1', type: 'IMAGE', ratio: 1, localDateTime: '2026-03-01T00:00:00.000Z', durationSeconds: null}],
		faceUrl: () => '',
	} as unknown as PhotoRepository;
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<SearchPanel contentWidth={1600} />
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle();
}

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

	test('leaves Back to the popup while typing a new search over results', async () => {
		await openSearch();
		fireEvent.click(screen.getByText('Alice'));
		await settle();
		fireEvent.click(screen.getByText('Search your photos'));
		pressBack();
		expect(screen.getByText('results')).toBeTruthy();
	});
});
