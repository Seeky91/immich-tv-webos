// Marks the page while an arrow key is held down. The cards that take the focus then drop their
// transition (see .card-focus-transition): animating one after the other repaints the screen on
// every frame, which a TV's GPU can't follow, and holds back the scroll itself.
const HELD_ATTRIBUTE = 'data-arrow-held';

let pressedKey: string | null = null;

const release = () => {
	pressedKey = null;
	document.documentElement.removeAttribute(HELD_ATTRIBUTE);
};

if (typeof window !== 'undefined') {
	window.addEventListener(
		'keydown',
		({key}) => {
			// Pressed again without a release in between: held. No need to trust the firmware to set `event.repeat`.
			if (key === pressedKey) {
				document.documentElement.setAttribute(HELD_ATTRIBUTE, '');
				return;
			}
			release();
			if (/^Arrow/.test(key)) pressedKey = key;
		},
		{capture: true}
	);
	window.addEventListener('keyup', release, {capture: true});
	// The release of a key held while leaving the app never gets here.
	window.addEventListener('blur', release);
}
