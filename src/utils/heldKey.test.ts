import {fireEvent} from '@testing-library/react';
import {arrowsAtRest, isArrowHeld} from './heldKey';

const isHeld = () => document.documentElement.hasAttribute('data-arrow-held');
const down = (key: string) => fireEvent.keyDown(document.body, {key});
const up = (key: string) => fireEvent.keyUp(document.body, {key});

afterEach(() => up('ArrowDown'));

test('a single press, however often it comes back, is not a held key', () => {
	for (let i = 0; i < 5; i++) {
		down('ArrowDown');
		expect(isArrowHeld()).toBe(false);
		up('ArrowDown');
	}
});

test('a held arrow is marked from its first repeat to its release', () => {
	down('ArrowDown');
	down('ArrowDown');
	expect(isArrowHeld()).toBe(true);
	down('ArrowDown');
	expect(isArrowHeld()).toBe(true);
	up('ArrowDown');
	expect(isArrowHeld()).toBe(false);
	down('ArrowDown');
	expect(isArrowHeld()).toBe(false);
});

test('another arrow pressed before the release starts over', () => {
	down('ArrowDown');
	down('ArrowDown');
	down('ArrowRight');
	expect(isArrowHeld()).toBe(false);
	down('ArrowRight');
	expect(isArrowHeld()).toBe(true);
});

test('leaving the app ends the hold, whose release never comes', () => {
	down('ArrowDown');
	down('ArrowDown');
	fireEvent.blur(window);
	expect(isArrowHeld()).toBe(false);
	down('ArrowDown');
	expect(isArrowHeld()).toBe(false);
});

// The Magic Remote wheel sends a stream of keydowns of its own in 5-way mode.
test('the pointer, the wheel and the other keys mark nothing', () => {
	for (let i = 0; i < 3; i++) {
		fireEvent.mouseMove(document.body);
		fireEvent.wheel(document.body);
		fireEvent.keyDown(document.body, {key: 'Unidentified', keyCode: 1536});
		down('Enter');
	}
	expect(isArrowHeld()).toBe(false);
});

test('a key swallowed by a handler still counts', () => {
	const swallow = (event: Event) => event.stopImmediatePropagation();
	window.addEventListener('keydown', swallow, {capture: true});
	down('ArrowDown');
	down('ArrowDown');
	window.removeEventListener('keydown', swallow, {capture: true});
	expect(isArrowHeld()).toBe(true);
});

describe('arrowsAtRest', () => {
	beforeEach(() => {
		fireEvent.blur(window);
		jest.useFakeTimers();
	});
	afterEach(() => {
		fireEvent.blur(window);
		jest.useRealTimers();
	});
	const isAtRest = async () => {
		let isDone = false;
		void arrowsAtRest().then(() => { isDone = true; });
		await jest.advanceTimersByTimeAsync(0);
		return isDone;
	};

	test('is there at once when no arrow was pressed, whatever the other keys', async () => {
		down('Enter');
		expect(await isAtRest()).toBe(true);
	});

	test('waits for a held or repeated arrow, and a second more', async () => {
		const onRest = jest.fn();
		down('ArrowDown');
		void arrowsAtRest().then(onRest);
		for (let i = 0; i < 10; i++) {
			await jest.advanceTimersByTimeAsync(600);
			down('ArrowDown');
		}
		up('ArrowDown');
		await jest.advanceTimersByTimeAsync(900);
		expect(onRest).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(200);
		expect(onRest).toHaveBeenCalled();
	});

	test('does not wait for a key left behind with the app', async () => {
		down('ArrowDown');
		fireEvent.blur(window);
		expect(await isAtRest()).toBe(true);
	});
});
