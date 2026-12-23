// jsdom's Node has flatMap: the replacement only installs itself where it is missing.
const native = Array.prototype.flatMap;

const withReplacement = <T,>(run: () => T): T => {
	delete (Array.prototype as any).flatMap;
	try {
		jest.isolateModules(() => require('./polyfills'));
		expect(Array.prototype.flatMap).not.toBe(native);
		return run();
	} finally {
		// eslint-disable-next-line no-extend-native
		Object.defineProperty(Array.prototype, 'flatMap', {value: native, configurable: true, writable: true});
	}
};

describe('flatMap replacement (webOS 4 and 5)', () => {
	const months = new Map([
		['a', [{assets: [1, 2]}, {assets: []}]],
		['c', [{assets: [3]}]],
	]);

	test.each<[string, () => unknown]>([
		['days of the loaded months', () => ['a', 'b', 'c'].flatMap((month) => months.get(month) ?? [])],
		['photos of the days', () => [{assets: [1, 2]}, {assets: []}, {assets: [3]}].flatMap((day) => day.assets)],
		['items kept or left out', () => [1, 2, 3].flatMap((n) => (n === 2 ? [] : [{n}]))],
		['one level only', () => [1, 2].flatMap((n) => [[n], n] as unknown[])],
		['values that are not arrays', () => [1, 2].flatMap((n) => (n === 1 ? 'one' : undefined))],
		['holes', () => [1, , 3].flatMap((n) => [n, , n])], // eslint-disable-line no-sparse-arrays
		['nothing', () => [].flatMap(() => [1])],
	])('gives the native result: %s', (_, run) => {
		expect(withReplacement(run)).toEqual(run());
	});

	test('hands the callback the item, its index, the array and `this`', () => {
		const items = ['x', 'y'];
		const self = {};
		const calls: unknown[][] = [];
		withReplacement(() =>
			items.flatMap(function record(this: unknown, ...args) {
				calls.push([this, ...args]);
				return [];
			}, self)
		);
		expect(calls).toEqual([[self, 'x', 0, items], [self, 'y', 1, items]]);
	});

	// Copying the result for each item takes seconds here, appending to it a few milliseconds.
	test('stays quick on a large library', () => {
		const days = Array.from({length: 60000}, (_, i) => [i]);
		const elapsed = withReplacement(() => {
			const start = performance.now();
			expect(days.flatMap((day) => day)).toHaveLength(days.length);
			return performance.now() - start;
		});
		expect(elapsed).toBeLessThan(1000);
	});
});
