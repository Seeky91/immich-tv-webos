import React from 'react';
import {render, screen} from '@testing-library/react';
import {APIError} from '../api/client';
import {QueryStateView} from './QueryStateView';

const show = (props: {isLoading?: boolean; error?: unknown; isEmpty: boolean}) =>
	render(
		<QueryStateView isLoading={false} error={null} emptyText="Empty." {...props}>
			<p>content</p>
		</QueryStateView>
	);

describe('QueryStateView', () => {
	test('keeps loaded content on screen when its refresh fails', () => {
		show({error: new APIError('Network error'), isEmpty: false});
		expect(screen.getByText('content')).toBeTruthy();
		expect(screen.queryByText('Unable to reach the server.')).toBeNull();
	});

	test('shows the error when there is nothing else to show', () => {
		show({error: new APIError('Network error'), isEmpty: true});
		expect(screen.getByText('Unable to reach the server.')).toBeTruthy();
		expect(screen.queryByText('content')).toBeNull();
	});

	test('shows the empty text without an error, and the loading text first', () => {
		const {unmount} = show({isEmpty: true});
		expect(screen.getByText('Empty.')).toBeTruthy();
		unmount();
		show({isLoading: true, isEmpty: true});
		expect(screen.getByText('Loading…')).toBeTruthy();
	});
});
