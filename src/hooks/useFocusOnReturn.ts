import {useContext, useEffect, useRef} from 'react';
import {VisitContext} from './useFocusOnVisit';
import {useIsOnScreen} from './useIsOnScreen';
import {focusIfLost, forceFocus} from '../utils/spotlight';

/**
 * Re-focuses the card that opened a detail view once the user comes back to the list. The list
 * remounts when the detail view closes, so Spotlight would otherwise leave focus nowhere and
 * the next key would land on the navigation rail.
 */
export function useFocusOnReturn(openedKey: string | null, spotlightIdFor: (key: string) => string): void {
	const visit = useContext(VisitContext);
	const isOnScreen = useIsOnScreen();
	const lastOpenedRef = useRef<string | null>(null);
	useEffect(() => {
		if (openedKey) {
			lastOpenedRef.current = openedKey;
			return;
		}
		const last = lastOpenedRef.current;
		lastOpenedRef.current = null;
		// The detail view may also have closed because the user went to another view.
		if (!last || !isOnScreen) return;
		forceFocus(spotlightIdFor(last));
		// The card may have gone in the meantime.
		if (visit) focusIfLost(visit.containerId);
	}, [openedKey, spotlightIdFor, isOnScreen, visit]);
}
