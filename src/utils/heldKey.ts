// Marks the page while an arrow key is held down. The cards that take the focus then drop their
// transition (see .card-focus-transition): animating one after the other repaints the screen on
// every frame, which a TV's GPU can't follow, and holds back the scroll itself.
const HELD_ATTRIBUTE = 'data-arrow-held';
// Longer than a remote takes to repeat a key it holds.
const REST_MS = 1000;

let pressedKey: string | null = null;
let lastArrowAt = -Infinity;

const release = () => {
	pressedKey = null;
	document.documentElement.removeAttribute(HELD_ATTRIBUTE);
};

export const isArrowHeld = (): boolean => document.documentElement.hasAttribute(HELD_ATTRIBUTE);

/** Resolves once no arrow has been pressed for a moment: work that can wait must not hold back the focus. */
export async function arrowsAtRest(): Promise<void> {
	for (;;) {
		const left = lastArrowAt + REST_MS - performance.now();
		if (left <= 0) return;
		await new Promise((resolve) => setTimeout(resolve, left));
	}
}

if (typeof window !== 'undefined') {
	window.addEventListener(
		'keydown',
		({key}) => {
			const isArrow = /^Arrow/.test(key);
			if (isArrow) lastArrowAt = performance.now();
			// Pressed again without a release in between: held. No need to trust the firmware to set `event.repeat`.
			if (key === pressedKey) {
				document.documentElement.setAttribute(HELD_ATTRIBUTE, '');
				return;
			}
			release();
			if (isArrow) pressedKey = key;
		},
		{capture: true}
	);
	window.addEventListener('keyup', release, {capture: true});
	// The release of a key held while leaving the app never gets here.
	window.addEventListener('blur', () => {
		release();
		lastArrowAt = -Infinity;
	});
}
