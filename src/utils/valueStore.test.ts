import {act, renderHook} from '@testing-library/react';
import {createValueStore, useStoreValue} from './valueStore';

describe('valueStore', () => {
	test('re-renders its followers when the value changes, and only then', () => {
		const store = createValueStore(0);
		let renders = 0;
		const {result} = renderHook(() => {
			renders++;
			return useStoreValue(store);
		});
		expect(result.current).toBe(0);

		act(() => store.set(2));
		expect(result.current).toBe(2);
		expect(renders).toBe(2);

		act(() => store.set(2));
		expect(renders).toBe(2);
	});

	test('stops notifying a follower that went away', () => {
		const store = createValueStore('a');
		const listener = jest.fn();
		const unsubscribe = store.subscribe(listener);
		store.set('b');
		unsubscribe();
		store.set('c');
		expect(listener).toHaveBeenCalledTimes(1);
		expect(store.get()).toBe('c');
	});
});
