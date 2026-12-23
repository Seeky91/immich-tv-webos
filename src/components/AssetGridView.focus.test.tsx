import React from 'react';
import {render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import type {DayGroup} from '../domain/types';
import {Page} from '../views/Page';
import {AssetGridView} from './AssetGridView';
import {NavigationRail} from './NavigationRail/NavigationRail';
import type {Timeline} from '../hooks/useTimeline';

jest.mock('./TimelineGrid/TimelineGrid', () => ({TimelineGrid: jest.requireActual('react').forwardRef(() => null)}));

const focus = jest.spyOn(Spotlight, 'focus').mockReturnValue(true);
beforeEach(() => focus.mockClear());

const NEWEST = '2026-03-01';
const OLDER = '2026-02-01';

function Album({loaded = [], failed = [], error = null}: {loaded?: string[]; failed?: string[]; error?: unknown}) {
	const timeline: Timeline = {
		scope: {kind: 'album', albumId: 'al', order: 'desc', isShared: false},
		allBuckets: [{timeBucket: NEWEST, count: 1}, {timeBucket: OLDER, count: 1}],
		loadedMonths: new Map(loaded.map((month): [string, DayGroup[]] => [month, []])),
		failedMonths: new Set(failed),
		requestMonths: () => {},
		fetchMonth: () => Promise.resolve([]),
		setMonthsOnScreen: () => {},
	};
	return (
		<>
			<NavigationRail activeView="albums" onNavigate={() => {}} onOpenAccount={() => {}} accountLetter="Q" accountGradient="#123456" />
			<Page spotlightId="page-0" isOnTop>
				<AssetGridView
					title="Album"
					subtitle=""
					timeline={timeline}
					isLoading={false}
					error={error}
					isEmpty={!!error}
					onRetry={jest.fn()}
					onBack={() => {}}
					contentWidth={1600}
				/>
			</Page>
		</>
	);
}

const slideshow = () => screen.queryByRole('button', {name: /Slideshow/});
const rail = () => screen.getByRole('button', {name: /Albums/});

describe('opening an album whose months answer in any order', () => {
	test('focus waits for the first month, the Slideshow button does not', () => {
		const {rerender} = render(<Album loaded={[OLDER]} />);
		expect(slideshow()).toBeTruthy();
		expect(focus).not.toHaveBeenCalled();
		rerender(<Album loaded={[OLDER, NEWEST]} />);
		expect(focus.mock.calls).toEqual([[expect.stringMatching(/^grid-/)]]);
	});

	test('a first month that fails does not keep focus out of the grid, where Try again is', () => {
		render(<Album failed={[NEWEST]} />);
		expect(focus.mock.calls).toEqual([[expect.stringMatching(/^grid-/)]]);
	});

	test('retrying the failed first month neither hides Slideshow nor takes focus again', () => {
		const {rerender} = render(<Album loaded={[OLDER]} failed={[NEWEST]} />);
		focus.mockClear();
		// A jump on the date scrubber makes failed months pending again.
		rerender(<Album loaded={[OLDER]} />);
		expect(slideshow()).toBeTruthy();
		rerender(<Album loaded={[OLDER]} failed={[NEWEST]} />);
		expect(focus).not.toHaveBeenCalled();
	});

	test('focus the user has already placed stays there', () => {
		const {rerender} = render(<Album loaded={[OLDER]} />);
		slideshow()!.focus();
		rerender(<Album loaded={[OLDER, NEWEST]} />);
		expect(focus).not.toHaveBeenCalled();
	});

	// While nothing has focus, Spotlight sends the first key to the rail.
	test('a key pressed before the photos does not leave focus in the rail', () => {
		const {rerender} = render(<Album />);
		rail().focus();
		rerender(<Album loaded={[NEWEST]} />);
		expect(focus.mock.calls).toEqual([[expect.stringMatching(/^grid-/)]]);
	});

	test('a key pressed before a failure does not either', () => {
		const {rerender} = render(<Album />);
		rail().focus();
		rerender(<Album error={new Error('HTTP 500')} />);
		expect(focus.mock.calls).toEqual([[screen.getByRole('button', {name: 'Try again'})]]);
	});

	test('focus the user has taken from the view to the rail stays there', () => {
		const {rerender} = render(<Album loaded={[OLDER]} />);
		slideshow()!.focus();
		rail().focus();
		rerender(<Album loaded={[OLDER, NEWEST]} />);
		expect(focus).not.toHaveBeenCalled();
	});
});
