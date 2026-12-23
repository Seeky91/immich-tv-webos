import {useLayoutEffect, useRef} from 'react';
import {NAVIGATION_RAIL_ID} from '../utils/constants';
import {focusIfLost} from '../utils/spotlight';
import {useIsOnScreen} from './useIsOnScreen';

/**
 * A card that goes because the server no longer has what it shows takes the focus with it. The one that comes in its
 * place gets it, else the given target, else the entry of the view in the menu.
 */
export function useFocusOnRemoval(ids: ReadonlySet<string>, spotlightIdFor: (id: string) => string, elseTarget: string): void {
	const isOnScreen = useIsOnScreen();
	const previousRef = useRef(ids);
	useLayoutEffect(() => {
		const previous = previousRef.current;
		previousRef.current = ids;
		if (!isOnScreen || previous === ids) return;
		const removed = Array.from(previous).findIndex((id) => !ids.has(id));
		if (removed < 0) return;
		const heir = Array.from(ids)[Math.min(removed, ids.size - 1)];
		focusIfLost(heir ? spotlightIdFor(heir) : elseTarget);
		focusIfLost(`#${NAVIGATION_RAIL_ID} [aria-current="page"]`);
	}, [ids, spotlightIdFor, elseTarget, isOnScreen]);
}
