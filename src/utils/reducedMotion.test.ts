type Module = typeof import('./reducedMotion');

/** The app starts, on a TV that asks for less motion or not. */
const start = (tvReducesMotion: boolean) => {
	window.matchMedia = jest.fn(() => ({matches: tvReducesMotion})) as never;
	let module: Module;
	jest.isolateModules(() => { module = require('./reducedMotion'); });
	return module!.reducedMotion;
};
const isReduced = () => document.documentElement.hasAttribute('data-reduced-motion');

beforeEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute('data-reduced-motion');
});

test('follows the TV until the user chooses', () => {
	expect(start(true).get()).toBe(true);
	expect(isReduced()).toBe(true);
	expect(start(false).get()).toBe(false);
	expect(isReduced()).toBe(false);
	expect(localStorage).toHaveLength(0);
});

test('the choice of the user applies at once, and wins over the TV from then on', () => {
	const {set} = start(false);
	set(true);
	expect(isReduced()).toBe(true);
	start(false);
	expect(isReduced()).toBe(true);

	start(true).set(false);
	expect(isReduced()).toBe(false);
	start(true);
	expect(isReduced()).toBe(false);
});
