import {createChoice, createPreference, createSwitch} from './preference';

const SIZES = ['small', 'medium', 'large'] as const;
const sizePreference = () => createChoice('size', SIZES, 'medium');

beforeEach(() => localStorage.clear());
afterEach(() => jest.restoreAllMocks());

describe('preference', () => {
	test('is still there at the next start', () => {
		const size = sizePreference();
		expect(size.get()).toBe('medium');
		const follower = jest.fn();
		size.subscribe(follower);
		size.set('large');
		expect(size.get()).toBe('large');
		expect(follower).toHaveBeenCalledTimes(1);
		expect(localStorage.getItem('size')).toBe('large');
		expect(sizePreference().get()).toBe('large');
	});

	test('nothing is stored until something is chosen', () => {
		sizePreference();
		expect(localStorage).toHaveLength(0);
	});

	test('starts from the default when what is stored makes no sense', () => {
		localStorage.setItem('size', 'huge');
		expect(sizePreference().get()).toBe('medium');
		localStorage.setItem('order', '{not json');
		expect(createPreference('order', (saved) => JSON.parse(saved ?? '"none"') as string).get()).toBe('none');
	});

	test('a switch is on or off, whichever it starts from', () => {
		for (const isOnAtFirst of [true, false]) {
			localStorage.clear();
			const start = () => createSwitch('switch', isOnAtFirst);
			expect(start().get()).toBe(isOnAtFirst);
			start().set(!isOnAtFirst);
			expect(start().get()).toBe(!isOnAtFirst);
			localStorage.setItem('switch', 'perhaps');
			expect(start().get()).toBe(isOnAtFirst);
		}
	});

	test('applies for the session when the storage can be neither read nor written', () => {
		const denied = () => {
			throw new Error('denied');
		};
		jest.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
		jest.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
		const size = sizePreference();
		expect(size.get()).toBe('medium');
		size.set('small');
		expect(size.get()).toBe('small');
	});
});
