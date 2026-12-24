import {withDeadline} from './deadline';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a request without an answer in time fails, and is let go', async () => {
	let signal: AbortSignal | undefined;
	const answer = withDeadline(1000, (given) => {
		signal = given;
		return new Promise(() => {});
	});
	const failure = answer.catch((error: Error) => error.message);
	await jest.advanceTimersByTimeAsync(999);
	expect(signal!.aborted).toBe(false);
	await jest.advanceTimersByTimeAsync(1);
	expect(await failure).toBe('No answer in 1000 ms');
	expect(signal!.aborted).toBe(true);
});

test('one that answers or fails in time does so as it would alone', async () => {
	await expect(withDeadline(1000, () => Promise.resolve('answer'))).resolves.toBe('answer');
	await expect(withDeadline(1000, () => Promise.reject(new Error('Bad gateway')))).rejects.toThrow('Bad gateway');
	expect(jest.getTimerCount()).toBe(0);
});

test('one that nobody wants any more is let go at once', () => {
	const page = new AbortController();
	let signal: AbortSignal | undefined;
	void withDeadline(1000, (given) => {
		signal = given;
		return new Promise(() => {});
	}, page.signal);
	expect(signal!.aborted).toBe(false);
	page.abort();
	expect(signal!.aborted).toBe(true);
});

test('one that is over is not held by what may still leave', async () => {
	const page = new AbortController();
	let signal: AbortSignal | undefined;
	await withDeadline(1000, (given) => {
		signal = given;
		return Promise.resolve();
	}, page.signal);
	page.abort();
	expect(signal!.aborted).toBe(false);
});
