import {createContext, useContext, useEffect} from 'react';
import Spotlight from '@enact/spotlight';
import {NAVIGATION_RAIL_ID} from '../utils/constants';
import {isFocusLost} from '../utils/spotlight';

/** The user coming to a view from the menu, or to a page. */
export class Visit {
	private isFocusDue = true;

	constructor(readonly containerId: string) {}

	/**
	 * Moves the focus into the view, which has something to give it to: once per visit, and only from where the visit
	 * began, which is nowhere or on the view's own entry in the menu. Anywhere else, the user has moved it.
	 */
	enter(target: string | HTMLElement = this.containerId): void {
		if (!this.isFocusDue) return;
		this.isFocusDue = false;
		const isOnMenuEntry = !!document.activeElement?.closest(`#${NAVIGATION_RAIL_ID} [aria-current="page"]`);
		// Typed around ReactNode, but Spotlight deals in DOM nodes at runtime.
		if (isOnMenuEntry || isFocusLost()) Spotlight.focus(target as string);
	}

	/** The focus has been in the view: from now on it goes where the user takes it. */
	end(): void {
		this.isFocusDue = false;
	}
}

/** Given by the layout around each view and page: null for one that is behind another. */
export const VisitContext = createContext<Visit | null>(null);

/**
 * Gives the focus to a view or a page once it is ready for it: to the target if there is one, else where its container
 * leads, that is to what had it last or to the first card.
 */
export function useFocusOnVisit(isReady: boolean, target?: string): void {
	const visit = useContext(VisitContext);
	useEffect(() => {
		if (isReady) visit?.enter(target);
	}, [visit, isReady, target]);
}
