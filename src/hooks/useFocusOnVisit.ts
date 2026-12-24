import {createContext, useContext, useEffect} from 'react';
import Spotlight from '@enact/spotlight';
import {NAVIGATION_RAIL_ID} from '../utils/constants';
import {focusIfLost, isFocusLost} from '../utils/spotlight';

const MENU = `#${NAVIGATION_RAIL_ID}`;
const MENU_ENTRY = `${MENU} [aria-current="page"]`;
const BACK_BUTTON = '[data-leaves-page]';

/**
 * The user coming to a view from the menu, or to a page opened over one. The focus is due to what the view or the page
 * has to show, as soon as it is there: once per visit, and again after a failure.
 */
export class Visit {
	private isDue = true;
	private hasHeldFocus = false;
	/** What keeps the focus until the content comes, if anything does. */
	private starterId: string | null = null;

	constructor(readonly containerId: string, private readonly isOverView: boolean) {}

	get isFocusDue(): boolean {
		return this.isDue;
	}

	/** Moves the focus into the view, which has something to give it to, unless the user has taken it elsewhere. */
	enter(target: string | HTMLElement = this.containerId): void {
		if (!this.isDue) return;
		const isWaiting = isFocusLost() || this.isFocusWaiting();
		this.stay();
		// Typed around ReactNode, but Spotlight deals in DOM nodes at runtime.
		if (isWaiting) Spotlight.focus(target as string);
	}

	/**
	 * Nothing has the focus while a page loads, and Spotlight chooses where the first arrow goes: to the button that leaves
	 * the page, or to the menu. Finding it there is not the user's choice, unless it was in the page before. A view starts
	 * from its own entry in the menu; from another one, the user is on the way to another view.
	 */
	private isFocusWaiting(): boolean {
		const focused = document.activeElement;
		if (this.starterId) return this.isStarter(focused);
		if (focused?.matches(BACK_BUTTON)) return true;
		return this.isOverView ? !this.hasHeldFocus && !!focused?.closest(MENU) : !!focused?.closest(MENU_ENTRY);
	}

	/** The focus is in the view. On anything but the way out, it goes where the user takes it from now on. */
	hold(focused: Element): void {
		this.hasHeldFocus = true;
		if (!focused.matches(BACK_BUTTON) && !this.isStarter(focused)) this.stay();
	}

	private isStarter(element: Element | null): boolean {
		return !!this.starterId && element?.getAttribute('data-spotlight-id') === this.starterId;
	}

	/**
	 * What is on its way is due the focus: what had it made way for a new try, or keeps it meanwhile if it is given here.
	 * From there, wherever it goes is the user's choice.
	 */
	waitForContent(starterId: string | null = null): void {
		this.isDue = true;
		this.hasHeldFocus = false;
		this.starterId = starterId;
	}

	/** The focus is where the user wants it: nothing that comes in takes it. */
	stay(): void {
		this.isDue = false;
		this.starterId = null;
	}

	/** Gives the focus to what is left in the view if nothing has it, or to the menu for want of anything. */
	rest(): void {
		focusIfLost(this.containerId);
		// Spotlight looks no further than the part of the page that had it last, which may have nothing left.
		focusIfLost(`[data-spotlight-id="${this.containerId}"] ${BACK_BUTTON}`);
		focusIfLost(MENU_ENTRY);
	}
}

/** Given by the layout around each view and page: null for one that is behind another, or behind the accounts. */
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
