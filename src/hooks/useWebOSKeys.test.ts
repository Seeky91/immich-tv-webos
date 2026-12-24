import {fireEvent, renderHook} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import {useWebOSKeys} from './useWebOSKeys';

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));

// Press and release a key while a single onBack is mounted, and report whether it was treated as Back.
function firesBack(init: KeyboardEventInit & {keyCode?: number}): boolean {
	const onBack = jest.fn();
	const {unmount} = renderHook(() => useWebOSKeys({onBack}));
	fireEvent.keyDown(window, init);
	fireEvent.keyUp(window, init);
	unmount();
	return onBack.mock.calls.length > 0;
}

describe('useWebOSKeys Back detection', () => {
	test('real Back button (key "GoBack") triggers back on any paired keyCode', () => {
		expect(firesBack({key: 'GoBack', keyCode: 461})).toBe(true);
		expect(firesBack({key: 'GoBack', keyCode: 1536})).toBe(true);
	});

	test('legacy/cross-platform numeric Back codes still trigger back', () => {
		expect(firesBack({keyCode: 461})).toBe(true);
		expect(firesBack({keyCode: 1536})).toBe(true); // webOS 10.x Back, no key set
		expect(firesBack({keyCode: 10009})).toBe(true);
		expect(firesBack({keyCode: 27})).toBe(true);
	});

	// Regression: the LG magic-remote scroll wheel emits keyCode 1536 with key 'Unidentified'
	// while scrolling in 5-way mode. That must not be read as Back, or a scroll pops the view
	// (album/viewer exited mid-scroll on device).
	test('magic-remote wheel scroll (keyCode 1536 + key "Unidentified") does NOT trigger back', () => {
		expect(firesBack({keyCode: 1536, key: 'Unidentified'})).toBe(false);
	});

	test('the wheel filter is scoped to 1536 only — other Back codes still fire even if key is "Unidentified"', () => {
		expect(firesBack({keyCode: 461, key: 'Unidentified'})).toBe(true);
	});
});

test('Back is for what opened last, even when what is behind it has something else to do since', () => {
	const done: string[] = [];
	const {rerender, unmount: closePage} = renderHook(({name}) => useWebOSKeys({onBack: () => done.push(name)}), {initialProps: {name: 'page'}});
	const {unmount: closeViewer} = renderHook(() => useWebOSKeys({onBack: () => done.push('viewer')}));
	const back = () => {
		fireEvent.keyDown(window, {key: 'GoBack', keyCode: 461});
		fireEvent.keyUp(window, {key: 'GoBack', keyCode: 461});
	};
	rerender({name: 'page since'});
	back();
	closeViewer();
	back();
	closePage();
	expect(done).toEqual(['viewer', 'page since']);
});

test('Back held closes one level only', () => {
	const back = {key: 'GoBack', keyCode: 461};
	const closePage = jest.fn();
	const {unmount: leavePage} = renderHook(() => useWebOSKeys({onBack: closePage}));
	const {unmount: closeViewer} = renderHook(() => useWebOSKeys({onBack: () => closeViewer()}));
	fireEvent.keyDown(window, back);
	// Nobody else hears of the repeats.
	for (let i = 0; i < 3; i++) expect(fireEvent.keyDown(window, {...back, repeat: true})).toBe(false);
	fireEvent.keyUp(window, back);
	expect(closePage).not.toHaveBeenCalled();
	fireEvent.keyDown(window, back);
	fireEvent.keyUp(window, back);
	expect(closePage).toHaveBeenCalledTimes(1);
	leavePage();
});

describe('useWebOSKeys Back at the root view', () => {
	const BACK = {key: 'GoBack', keyCode: 461};
	const exits = () => (platformBack as jest.Mock).mock.calls.length;
	const atRootView = () => renderHook(() => useWebOSKeys());

	beforeEach(() => (platformBack as jest.Mock).mockClear());

	test('exits the app once, on release', () => {
		atRootView();
		fireEvent.keyDown(window, BACK);
		expect(exits()).toBe(0);
		fireEvent.keyUp(window, BACK);
		expect(exits()).toBe(1);
	});

	test('a press that closes a view never exits, even when the held key repeats at the root', () => {
		atRootView();
		const onBack = jest.fn();
		const view = renderHook(() => useWebOSKeys({onBack}));
		fireEvent.keyDown(window, BACK);
		view.unmount();
		fireEvent.keyDown(window, BACK);
		fireEvent.keyDown(window, BACK);
		fireEvent.keyUp(window, BACK);
		expect(onBack).toHaveBeenCalledTimes(1);
		expect(exits()).toBe(0);

		fireEvent.keyDown(window, BACK);
		fireEvent.keyUp(window, BACK);
		expect(exits()).toBe(1);
	});

	test('leaves Back to an open Enact popup', () => {
		atRootView();
		const layer = document.createElement('div');
		layer.id = 'floatLayer';
		const popup = layer.appendChild(document.createElement('div'));
		document.body.appendChild(layer);

		fireEvent.keyDown(window, BACK);
		popup.remove();
		fireEvent.keyUp(window, BACK);
		expect(exits()).toBe(0);

		fireEvent.keyDown(window, BACK);
		fireEvent.keyUp(window, BACK);
		expect(exits()).toBe(1);
		layer.remove();
	});

	test('does not exit over a view that opened during the press', () => {
		atRootView();
		fireEvent.keyDown(window, BACK);
		const {unmount} = renderHook(() => useWebOSKeys({onBack: jest.fn()}));
		fireEvent.keyUp(window, BACK);
		unmount();
		expect(exits()).toBe(0);
	});

	test('does not exit on the repeats of a press that began in a system prompt', () => {
		atRootView();
		fireEvent.keyDown(window, {...BACK, repeat: true});
		fireEvent.keyDown(window, {...BACK, repeat: true});
		fireEvent.keyUp(window, BACK);
		expect(exits()).toBe(0);
	});

	test('a release lost while leaving the app does not swallow the next press', () => {
		atRootView();
		const {unmount} = renderHook(() => useWebOSKeys({onBack: jest.fn()}));
		fireEvent.keyDown(window, BACK);
		unmount();
		fireEvent.blur(window);

		fireEvent.keyDown(window, BACK);
		fireEvent.keyUp(window, BACK);
		expect(exits()).toBe(1);
	});

	test('ignores Backspace while editing text and the magic-remote wheel', () => {
		atRootView();
		const input = document.body.appendChild(document.createElement('input'));
		fireEvent.keyDown(input, {key: 'Backspace', keyCode: 8});
		fireEvent.keyUp(input, {key: 'Backspace', keyCode: 8});
		input.remove();
		fireEvent.keyDown(window, {key: 'Unidentified', keyCode: 1536});
		fireEvent.keyUp(window, {key: 'Unidentified', keyCode: 1536});
		expect(exits()).toBe(0);
	});
});
