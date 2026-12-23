import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {APIError} from '../api/client';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import MainPanel from './MainPanel';

jest.mock('../components/TimelineGrid/TimelineGrid', () => ({
	TimelineGrid: ({takesLostFocus}: {takesLostFocus: boolean}) => <div>{takesLostFocus ? 'photos taking the focus' : 'photos'}</div>,
}));

const months = [{timeBucket: '2026-03-01', count: 1}];
const show = (getBuckets: jest.Mock) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={{getBuckets} as unknown as PhotoRepository}>
				<MainPanel contentWidth={1600} openedDetail={null} onOpenDetail={jest.fn()} onOpenAccount={() => {}} />
			</RepositoryProvider>
		</QueryClientProvider>
	);
// Two retries, one then two seconds apart.
const untilGivenUp = () => act(() => jest.advanceTimersByTimeAsync(5000));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('the photos only take the focus when they come after a failure', async () => {
	const {unmount} = show(jest.fn().mockResolvedValue(months));
	await untilGivenUp();
	expect(screen.getByText('photos')).toBeTruthy();
	unmount();

	const getBuckets = jest.fn().mockRejectedValue(new APIError('Bad gateway', 502));
	show(getBuckets);
	await untilGivenUp();
	getBuckets.mockResolvedValue(months);
	fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
	await untilGivenUp();
	expect(screen.getByText('photos taking the focus')).toBeTruthy();
});
