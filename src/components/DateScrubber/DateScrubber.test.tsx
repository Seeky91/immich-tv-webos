import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import type {TimelineBucket} from '../../domain/types';
import {bucketIndexAtPercent, buildScrubberMarkers, DateScrubber} from './DateScrubber';

const buckets: TimelineBucket[] = [
	{timeBucket: '2026-07-01', count: 10},
	{timeBucket: '2026-06-01', count: 30},
	{timeBucket: '2025-12-01', count: 20},
];

describe('DateScrubber', () => {
	test('maps rail positions using the proportional bucket heights', () => {
		expect(bucketIndexAtPercent([100, 300, 100], 0.1)).toBe(0);
		expect(bucketIndexAtPercent([100, 300, 100], 0.5)).toBe(1);
		expect(bucketIndexAtPercent([100, 300, 100], 0.95)).toBe(2);
	});

	test('places month markers proportionally and labels year boundaries', () => {
		const markers = buildScrubberMarkers(buckets, [100, 300, 100]);
		expect(markers[0]?.topPercent).toBeCloseTo(12.4);
		expect(markers[1]?.topPercent).toBeCloseTo(50);
		expect(markers[2]?.topPercent).toBeCloseTo(87.6);
		expect(markers.map((marker) => marker.showYear)).toEqual([true, false, true]);
	});

	test('drops year labels that would overprint the one below, keeping the oldest year', () => {
		const sparse: TimelineBucket[] = [
			{timeBucket: '2026-01-01', count: 900},
			{timeBucket: '2006-01-01', count: 1},
			{timeBucket: '2004-01-01', count: 1},
			{timeBucket: '2002-01-01', count: 1},
		];
		const markers = buildScrubberMarkers(sparse, [9700, 100, 100, 100]);
		expect(markers.filter((marker) => marker.showYear).map((marker) => marker.year)).toEqual(['2026', '2002']);
	});

	test('uses Up and Down to browse the months, Enter to choose one, and Left to exit', () => {
		const onChoose = jest.fn();
		const onBrowse = jest.fn();
		const onExit = jest.fn();
		render(
			<DateScrubber
				spotlightId="date-scrubber"
				buckets={buckets}
				bucketHeights={[100, 300, 100]}
				activeIndex={0}
				isLoading={false}
				hasError={false}
				onJump={jest.fn()}
				onChoose={onChoose}
				onBrowse={onBrowse}
				onExit={onExit}
			/>
		);

		const scrubber = screen.getByRole('scrollbar');
		fireEvent.focus(scrubber);
		fireEvent.keyDown(scrubber, {key: 'ArrowDown', keyCode: 40});
		expect(scrubber.getAttribute('aria-valuetext')).toBe('Jun 2026');
		fireEvent.keyDown(scrubber, {key: 'Enter', keyCode: 13});
		expect(onBrowse).toHaveBeenCalledTimes(1);
		expect(onChoose).toHaveBeenCalledWith('2026-06-01');
		fireEvent.keyDown(scrubber, {key: 'ArrowLeft', keyCode: 37});
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	// On a rail 1000 px high: 2025 is written 20 px above the month shown, 2024 as much below it.
	test('the bubble stands aside from the other years, and covers its own', () => {
		const years: TimelineBucket[] = ['2025-06-01', '2025-05-01', '2024-12-01'].map((timeBucket) => ({timeBucket, count: 1}));
		const show = (heights: number[]) => {
			const {unmount} = render(
				<DateScrubber spotlightId="dates" buckets={years} bucketHeights={heights} activeIndex={1} isLoading={false} hasError={false} onJump={jest.fn()} onChoose={jest.fn()} onExit={jest.fn()} />
			);
			const shown = {labels: Array.from(document.querySelectorAll('.year'), ({textContent}) => textContent), isAside: !!document.querySelector('.aside')};
			unmount();
			return shown;
		};
		expect(show([20, 20, 960])).toEqual({labels: ['2024'], isAside: false});
		expect(show([960, 20, 20])).toEqual({labels: ['2025', '2024'], isAside: true});
		expect(show([300, 300, 300])).toEqual({labels: ['2025', '2024'], isAside: false});
	});
});
