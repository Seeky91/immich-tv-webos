import React from 'react';
import {render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import type {DayGroup} from '../domain/types';
import {AssetGridView} from './AssetGridView';
import type {TimelineGridTimeline} from './TimelineGrid/TimelineGrid';

jest.mock('./TimelineGrid/TimelineGrid', () => ({TimelineGrid: jest.requireActual('react').forwardRef(() => null)}));

const focus = jest.spyOn(Spotlight, 'focus').mockReturnValue(true);
beforeEach(() => focus.mockClear());

const NEWEST = '2026-03-01';
const OLDER = '2026-02-01';

function Album({loaded = [], failed = []}: {loaded?: string[]; failed?: string[]}) {
	const timeline: TimelineGridTimeline = {
		scope: {albumId: 'al'},
		allBuckets: [{timeBucket: NEWEST, count: 1}, {timeBucket: OLDER, count: 1}],
		loadedMonths: new Map(loaded.map((month): [string, DayGroup[]] => [month, []])),
		failedMonths: new Set(failed),
		requestMonths: () => {},
		fetchMonth: () => Promise.resolve([]),
	};
	return (
		<AssetGridView
			title="Album"
			subtitle=""
			timeline={timeline}
			isLoading={false}
			error={null}
			isEmpty={false}
			spotlightId="album-grid"
			onRetry={jest.fn()}
			onBack={() => {}}
			contentWidth={1600}
		/>
	);
}

const slideshow = () => screen.queryByRole('button', {name: /Slideshow/});

describe('opening an album whose months answer in any order', () => {
	test('focus waits for the first month, the Slideshow button does not', () => {
		const {rerender} = render(<Album loaded={[OLDER]} />);
		expect(slideshow()).toBeTruthy();
		expect(focus).not.toHaveBeenCalled();
		rerender(<Album loaded={[OLDER, NEWEST]} />);
		expect(focus.mock.calls).toEqual([['album-grid']]);
	});

	test('a first month that fails does not keep focus out of the others', () => {
		const {rerender} = render(<Album failed={[NEWEST]} />);
		expect(focus).not.toHaveBeenCalled();
		rerender(<Album loaded={[OLDER]} failed={[NEWEST]} />);
		expect(focus.mock.calls).toEqual([['album-grid']]);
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
});
