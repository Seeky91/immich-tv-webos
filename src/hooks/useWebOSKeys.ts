import {useEffect, useRef} from 'react';
import {platformBack} from '@enact/webos/application';

interface UseWebOSKeysOptions {
	onBack?: () => void;
	onArrowLeft?: () => void;
	onArrowRight?: () => void;
	onArrowUp?: () => void;
	onArrowDown?: () => void;
}

// LG remote Back fires a different keyCode depending on the webOS / WAM version. We support
// all the ones we've observed plus Escape for dev mode in a desktop browser:
//   - 461   : VK_BACK on older webOS (matches Enact's ThemeDecorator default of cancel: 461)
//   - 1536  : observed on webOS 10.x via Chrome/120 WAM (ares-inspect capture on Quentin's TV)
//   - 8     : Backspace fallback (some firmwares re-map Back to it) — gated on text-editing focus, see below
//   - 10009 : Tizen-style back (Tizen TVs and a handful of LG firmwares)
//   - 27    : Escape, for dev browsers
// key === 'GoBack' is also accepted directly: it's the semantic webOS Back regardless of code.
const BACK_KEYCODES = new Set([461, 1536, 8, 10009, 27]);
const BACKSPACE_KEYCODE = 8;
const WHEEL_KEYCODE = 1536;

// The LG magic-remote scroll WHEEL emits keyCode 1536 with key 'Unidentified' while scrolling in
// 5-way mode — the same numeric code webOS 10.x uses for Back. That exact pair is the wheel, not a
// Back press: treating it as Back makes a scroll spuriously pop the current view (the album/viewer
// exits mid-scroll — reproduced on device). The real Back button always carries a meaningful key
// ('GoBack'), so we filter out only the 1536 + 'Unidentified' signature and honor everything else.
function isBackKey(event: KeyboardEvent): boolean {
	if (event.keyCode === WHEEL_KEYCODE && event.key === 'Unidentified') return false;
	return BACK_KEYCODES.has(event.keyCode) || event.key === 'GoBack';
}

// Backspace is overloaded: it's the on-remote Back on a few firmwares AND the
// delete-previous-character key on any input (USB keyboard or webOS virtual keyboard).
// When the user is editing text we let the native editor handle it; everywhere else we
// keep the Back fallback behavior.
function isEditableElement(el: EventTarget | null): boolean {
	if (!(el instanceof HTMLElement)) return false;
	if (el.isContentEditable) return true;
	const tag = el.tagName;
	return tag === 'INPUT' || tag === 'TEXTAREA';
}

// Check the focused element as well as the event target. On webOS the virtual keyboard's
// Backspace arrives as a keyCode-8 keydown whose target is the document body, not the
// <input> being edited (Sandstone Input types into an <input> inside a FloatingLayer popup).
// Looking only at event.target would miss that case, so the capture handler below would
// swallow the keystroke as a Back press and the character would never be deleted.
// document.activeElement still points at the popup's <input> while typing.
function isEditingText(target: EventTarget | null): boolean {
	return isEditableElement(target) || isEditableElement(document.activeElement);
}

// Back handlers are tracked in a stack so the most recently mounted hook wins. This lets
// nested screens (e.g. AlbumView → MediaViewer) coexist: opening the viewer pushes its
// onClose to the top, closing it pops it, then the album-level back becomes active again.
const backStack: Array<() => void> = [];

function fireTopBack(): boolean {
	const top = backStack[backStack.length - 1];
	if (!top) return false;
	top();
	return true;
}

// Nothing left for Back to close. Enact mounts its open popups (the Search input) in #floatLayer
// and closes them itself on the keyup of Back.
const isAtRoot = (): boolean => !backStack.length && !document.getElementById('floatLayer')?.childElementCount;

let bridgeInstalled = false;
// Decided by the first keydown of a Back press, null between presses. A held key repeats its
// keydown: the repeats that follow the closing of a view, or of a system prompt, must not go on
// to exit the app.
let exitOnRelease: boolean | null = null;

// Installs the global Back key listeners once per app. appinfo.json sets disableBackHistoryAPI,
// so webOS hands every Back press over as a plain DOM key event and does nothing by itself:
// with no handler on the back-stack (a root view), the app has to ask for its own exit.
// platformBack() then shows the system exit prompt on webOS 6+, and the Home screen before that.
function ensureBridgeInstalled(): void {
	if (bridgeInstalled || typeof window === 'undefined') return;
	bridgeInstalled = true;

	window.addEventListener(
		'keydown',
		(event: KeyboardEvent) => {
			if (!isBackKey(event)) return;
			if (event.keyCode === BACKSPACE_KEYCODE && isEditingText(event.target)) return;
			// Held, the key closes one level only.
			if (event.repeat ? backStack.length : fireTopBack()) {
				exitOnRelease = false;
				event.preventDefault();
				// stopImmediatePropagation (not stopPropagation) so sibling window-level listeners
				// don't all fire the same back action — otherwise an album-and-viewer combo would
				// pop both layers on a single press.
				event.stopImmediatePropagation();
			} else {
				exitOnRelease ??= !event.repeat && isAtRoot();
			}
		},
		{capture: true}
	);

	window.addEventListener(
		'keyup',
		(event: KeyboardEvent) => {
			if (!isBackKey(event)) return;
			if (exitOnRelease && isAtRoot()) platformBack();
			exitOnRelease = null;
		},
		{capture: true}
	);

	// The release of a key held while leaving the app never gets here.
	window.addEventListener('blur', () => {
		exitOnRelease = null;
	});
}

export const useWebOSKeys = ({onBack, onArrowLeft, onArrowRight, onArrowUp, onArrowDown}: UseWebOSKeysOptions = {}) => {
	const backRef = useRef(onBack);
	useEffect(() => {
		backRef.current = onBack;
	}, [onBack]);
	// A handler that changes keeps its place in the stack: what has opened over it since still comes first.
	const hasBack = !!onBack;
	useEffect(() => {
		ensureBridgeInstalled();
		if (!hasBack) return undefined;
		const goBack = () => backRef.current?.();
		backStack.push(goBack);
		return () => {
			backStack.splice(backStack.lastIndexOf(goBack), 1);
		};
	}, [hasBack]);

	useEffect(() => {
		const handleArrowKeys = (event: KeyboardEvent) => {
			let handler: (() => void) | undefined;
			if (event.key === 'ArrowLeft') handler = onArrowLeft;
			else if (event.key === 'ArrowRight') handler = onArrowRight;
			else if (event.key === 'ArrowUp') handler = onArrowUp;
			else if (event.key === 'ArrowDown') handler = onArrowDown;
			if (!handler) return;
			event.preventDefault();
			// A handler must be the sole consumer of the key: Spotlight (bubble) and Sandstone
			// (e.g. VideoPlayer seek) listen to the same keydown.
			event.stopImmediatePropagation();
			handler();
		};
		const needsArrowListener = !!(onArrowLeft || onArrowRight || onArrowUp || onArrowDown);
		if (needsArrowListener) {
			window.addEventListener('keydown', handleArrowKeys, {capture: true});
		}

		return () => {
			if (needsArrowListener) {
				window.removeEventListener('keydown', handleArrowKeys, {capture: true});
			}
		};
	}, [onArrowLeft, onArrowRight, onArrowUp, onArrowDown]);
};
