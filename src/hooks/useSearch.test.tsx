import React from 'react';
import {onlineManager, QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, renderHook, waitFor} from '@testing-library/react';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {useSearch, type SearchQuery} from './useSearch';

const QUERY: SearchQuery = {type: 'smart', value: 'beach'};

function search(searchSmart: jest.Mock) {
	const repository = {searchSmart} as unknown as PhotoRepository;
	const wrapper = ({children}: {children: React.ReactNode}) => (
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>{children}</RepositoryProvider>
		</QueryClientProvider>
	);
	return renderHook(() => useSearch(QUERY), {wrapper});
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
	act(() => onlineManager.setOnline(true));
	jest.useRealTimers();
});

test('offline, a search ends in an error instead of waiting as an empty list, and runs again once back online', async () => {
	onlineManager.setOnline(false);
	const searchSmart = jest.fn().mockRejectedValue(new APIError('Network error'));
	const {result} = search(searchSmart);
	expect(result.current.isLoading).toBe(true);

	await act(() => jest.advanceTimersByTimeAsync(5000));
	expect(result.current).toMatchObject({isLoading: false, groups: []});
	expect(result.current.error).toBeInstanceOf(APIError);
	expect(searchSmart).toHaveBeenCalledTimes(3);

	// Nothing is asked for while the network stays down.
	await act(() => jest.advanceTimersByTimeAsync(10 * 60 * 1000));
	expect(searchSmart).toHaveBeenCalledTimes(3);

	searchSmart.mockResolvedValue([{id: 'a', type: 'IMAGE', ratio: 1, localDateTime: '2026-07-14T10:00:00.000Z', durationSeconds: null}]);
	act(() => onlineManager.setOnline(true));
	await waitFor(() => expect(result.current.groups).toHaveLength(1));
});

test('a failed search can be asked for again', async () => {
	const searchSmart = jest.fn().mockRejectedValueOnce(new APIError('Unauthorized', 401)).mockResolvedValue([]);
	const {result} = search(searchSmart);
	await waitFor(() => expect(result.current.error).toBeTruthy());
	act(() => void result.current.refetch());
	await waitFor(() => expect(result.current).toMatchObject({error: null, isLoading: false}));
	expect(searchSmart).toHaveBeenCalledTimes(2);
});
