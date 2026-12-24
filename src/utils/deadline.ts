/**
 * The answer to a request that nobody waits for on screen: past the time it is given, it is a failure like another.
 * `isLeft` lets it go before, if nobody wants it any more.
 */
export async function withDeadline<T>(ms: number, request: (signal: AbortSignal) => Promise<T>, isLeft?: AbortSignal): Promise<T> {
	const controller = new AbortController();
	const leave = () => controller.abort();
	isLeft?.addEventListener('abort', leave);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			reject(new Error(`No answer in ${ms} ms`));
			// Gives its connection back. Chromium 53 goes on waiting for the answer, which goes nowhere.
			controller.abort();
		}, ms);
	});
	try {
		return await Promise.race([request(controller.signal), deadline]);
	} finally {
		clearTimeout(timer);
		// What outlives many requests must not keep them all.
		isLeft?.removeEventListener('abort', leave);
	}
}
