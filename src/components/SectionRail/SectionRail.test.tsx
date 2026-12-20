import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {SectionRail} from './SectionRail';

function renderRail(labels: string[], activeIndex: number) {
	const onJump = jest.fn();
	const onExit = jest.fn();
	const onFocusChange = jest.fn();
	render(<SectionRail ariaLabel="Jump to a letter" labels={labels} activeIndex={activeIndex} onJump={onJump} onExit={onExit} onFocusChange={onFocusChange} />);
	return {rail: screen.getByRole('scrollbar'), onJump, onExit, onFocusChange};
}

describe('SectionRail', () => {
	test('Up and Down step through the sections and stop at the ends', () => {
		const {rail, onJump} = renderRail(['A', 'B', 'C'], 1);
		fireEvent.keyDown(rail, {key: 'ArrowDown', keyCode: 40});
		expect(onJump).toHaveBeenLastCalledWith(2);
		fireEvent.keyDown(rail, {key: 'ArrowUp', keyCode: 38});
		expect(onJump).toHaveBeenLastCalledWith(0);
	});

	test('does not ask for a jump past the first or last section', () => {
		const {rail, onJump} = renderRail(['A', 'B', 'C'], 0);
		fireEvent.keyDown(rail, {key: 'ArrowUp', keyCode: 38});
		expect(onJump).not.toHaveBeenCalled();
	});

	test('Left and OK hand focus back on the active section', () => {
		const {rail, onExit} = renderRail(['A', 'B', 'C'], 1);
		fireEvent.keyDown(rail, {key: 'ArrowLeft', keyCode: 37});
		fireEvent.keyDown(rail, {key: 'Enter', keyCode: 13});
		expect(onExit.mock.calls).toEqual([[1], [1]]);
	});

	test('names the active section and reports its own focus', () => {
		const {rail, onFocusChange} = renderRail(['2026', '2025', '2024'], 2);
		expect(rail.getAttribute('aria-valuetext')).toBe('2024');
		fireEvent.focus(rail);
		fireEvent.blur(rail);
		expect(onFocusChange.mock.calls).toEqual([[true], [false]]);
	});

	test('a pointer click on a label jumps to its section', () => {
		const {onJump} = renderRail(['A', 'B', 'C'], 0);
		fireEvent.click(screen.getByText('C'));
		expect(onJump).toHaveBeenCalledWith(2);
	});

	test('thins out the labels of a crowded rail but always shows the active one', () => {
		const years = Array.from({length: 60}, (_, index) => String(2026 - index));
		renderRail(years, 31);
		expect(screen.getByText('2026')).toBeTruthy();
		expect(screen.queryByText('2025')).toBeNull();
		expect(screen.getByText('1995')).toBeTruthy();
	});
});
