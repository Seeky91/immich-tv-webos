import {fireEvent} from '@testing-library/react';
import './heldKey';

const isHeld = () => document.documentElement.hasAttribute('data-arrow-held');
const down = (key: string) => fireEvent.keyDown(document.body, {key});
const up = (key: string) => fireEvent.keyUp(document.body, {key});

afterEach(() => up('ArrowDown'));

test('a single press, however often it comes back, is not a held key', () => {
	for (let i = 0; i < 5; i++) {
		down('ArrowDown');
		expect(isHeld()).toBe(false);
		up('ArrowDown');
	}
});

test('a held arrow is marked from its first repeat to its release', () => {
	down('ArrowDown');
	down('ArrowDown');
	expect(isHeld()).toBe(true);
	down('ArrowDown');
	expect(isHeld()).toBe(true);
	up('ArrowDown');
	expect(isHeld()).toBe(false);
	down('ArrowDown');
	expect(isHeld()).toBe(false);
});

test('another arrow pressed before the release starts over', () => {
	down('ArrowDown');
	down('ArrowDown');
	down('ArrowRight');
	expect(isHeld()).toBe(false);
	down('ArrowRight');
	expect(isHeld()).toBe(true);
});

test('leaving the app ends the hold, whose release never comes', () => {
	down('ArrowDown');
	down('ArrowDown');
	fireEvent.blur(window);
	expect(isHeld()).toBe(false);
	down('ArrowDown');
	expect(isHeld()).toBe(false);
});

// The Magic Remote wheel sends a stream of keydowns of its own in 5-way mode.
test('the pointer, the wheel and the other keys mark nothing', () => {
	for (let i = 0; i < 3; i++) {
		fireEvent.mouseMove(document.body);
		fireEvent.wheel(document.body);
		fireEvent.keyDown(document.body, {key: 'Unidentified', keyCode: 1536});
		down('Enter');
	}
	expect(isHeld()).toBe(false);
});

test('a key swallowed by a handler still counts', () => {
	const swallow = (event: Event) => event.stopImmediatePropagation();
	window.addEventListener('keydown', swallow, {capture: true});
	down('ArrowDown');
	down('ArrowDown');
	window.removeEventListener('keydown', swallow, {capture: true});
	expect(isHeld()).toBe(true);
});
