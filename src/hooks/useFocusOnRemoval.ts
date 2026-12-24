import {useEffect, useState} from 'react';
import {spottableClass} from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';
import {isFocusLost} from '../utils/spotlight';
import type {Visit} from './useFocusOnVisit';

const spottablesIn = (node: Node): HTMLElement[] => {
	if (!(node instanceof HTMLElement)) return [];
	return node.classList.contains(spottableClass) ? [node] : Array.from(node.querySelectorAll<HTMLElement>(`.${spottableClass}`));
};

/** What could take the focus of an element that is gone: what has come in its place or follows it, then what comes before. */
function heirsOf(gone: Node, records: MutationRecord[]): HTMLElement[] {
	const lastFirst = records.slice().reverse();
	const removalOf = (node: Node) => lastFirst.find(({removedNodes}) => Array.from(removedNodes).some((removed) => removed.contains(node)));
	let removal: MutationRecord | undefined;
	// What it was in, or after, may be gone as well: its place is then theirs.
	for (let node: Node | null = gone; node && !node.isConnected; ) {
		const found = removalOf(node);
		if (!found) break;
		removal = found;
		node = found.target.isConnected ? found.previousSibling : found.target;
	}
	if (!removal) return [];
	const siblings: Node[] = Array.from(removal.target.childNodes);
	const place = removal.previousSibling ? siblings.indexOf(removal.previousSibling) + 1 : 0;
	return [...siblings.slice(place).flatMap(spottablesIn), ...siblings.slice(0, place).flatMap(spottablesIn).reverse()];
}

/**
 * An element may go with the focus it has, as when the server no longer has the person or the album it showed: the focus
 * then goes to what comes in its place, wherever this is in the view. Views that know better move it first.
 */
export function useFocusOnRemoval(visit: Visit, isOnTop: boolean): void {
	const [heirs, setHeirs] = useState<HTMLElement[] | null>(null);

	useEffect(() => {
		const view = isOnTop && document.querySelector(`[data-spotlight-id="${visit.containerId}"]`);
		if (!view) return undefined;
		let focused = view.contains(document.activeElement) ? document.activeElement : null;
		const handleFocusIn = ({target}: Event) => {
			focused = target as Element;
		};
		// An element that is removed sends no event of its own.
		const observer = new MutationObserver((records) => {
			if (!focused || focused.isConnected) return;
			// The grid sees to its photos, which also go when they are scrolled away.
			if (!focused.hasAttribute('data-asset-id')) setHeirs(heirsOf(focused, records));
			focused = null;
		});
		view.addEventListener('focusin', handleFocusIn);
		observer.observe(view, {childList: true, subtree: true});
		return () => {
			view.removeEventListener('focusin', handleFocusIn);
			observer.disconnect();
		};
	}, [visit, isOnTop]);

	// In a render of its own, which React starts once the effects of the one that removed the element have all run.
	useEffect(() => {
		if (!heirs || visit.isFocusDue || !isFocusLost()) return;
		if (!heirs.some((heir) => Spotlight.focus(heir as never))) visit.rest();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [heirs]);
}
