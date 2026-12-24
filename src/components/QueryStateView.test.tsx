import React from 'react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {fireEvent, render, screen} from '@testing-library/react';
import {APIError} from '../api/client';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {simulateSizes} from '../testing/simulatedScreen';
import {NAVIGATION_RAIL_ID} from '../utils/constants';
import {SpottableDiv} from '../utils/spotlight';
import {Page} from '../views/Page';
import {QueryStateView} from './QueryStateView';

interface State {
	isLoading?: boolean;
	error?: unknown;
	isEmpty: boolean;
	onRetry?: () => void;
}

const View: React.FC<State> = (props) => {
	useFocusOnVisit(!props.isLoading && !props.isEmpty);
	return (
		<QueryStateView isLoading={false} error={null} emptyText="Empty." onRetry={jest.fn()} {...props}>
			<SpottableDiv>content</SpottableDiv>
		</QueryStateView>
	);
};
const view = (props: State) => (
	<Page spotlightId="page" isOnTop visit={1}>
		<View {...props} />
	</Page>
);
const show = (props: State) => render(view(props));
beforeEach(() => {
	simulateSizes();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
});

const unreachable = new APIError('Network error');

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

	test('offers to try again after a failure, not for an empty list', () => {
		const onRetry = jest.fn();
		const {rerender} = show({error: unreachable, isEmpty: true, onRetry});
		fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
		expect(onRetry).toHaveBeenCalledTimes(1);

		rerender(view({isEmpty: true, onRetry}));
		expect(screen.queryByRole('button', {name: 'Try again'})).toBeNull();
	});

	test('focus nowhere goes to Try again, then to the content that replaces it', () => {
		const {rerender} = show({isLoading: true, isEmpty: true});
		rerender(view({error: unreachable, isEmpty: true}));
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));

		rerender(view({isLoading: true, isEmpty: true}));
		rerender(view({isEmpty: false}));
		expect(document.activeElement).toBe(screen.getByText('content'));
	});

	test('an arrow pressed while it loads again leads nowhere else', () => {
		const page = (state: State) => (
			<>
				<nav id={NAVIGATION_RAIL_ID}><button aria-current="page">menu</button></nav>
				{view(state)}
			</>
		);
		const {rerender} = render(page({error: unreachable, isEmpty: true}));
		expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));
		rerender(page({isLoading: true, isEmpty: true}));
		screen.getByRole('button', {name: 'menu'}).focus();
		rerender(page({isEmpty: false}));
		expect(document.activeElement).toBe(screen.getByText('content'));
	});

	test('leaves focus where the user has put it', () => {
		const page = (state: State) => (
			<>
				<button>menu</button>
				{view(state)}
			</>
		);
		const {rerender} = render(page({isLoading: true, isEmpty: true}));
		const menu = screen.getByRole('button', {name: 'menu'});
		menu.focus();
		rerender(page({error: unreachable, isEmpty: true}));
		expect(document.activeElement).toBe(menu);
		rerender(page({isEmpty: false}));
		expect(document.activeElement).toBe(menu);
	});
});
