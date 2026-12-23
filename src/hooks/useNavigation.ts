import {useCallback, useState} from 'react';
import type {DetailView, View} from '../types/navigation';

interface Route {
	view: View;
	details: readonly DetailView[];
	/** Counts the choices made in the menu, that of the view on screen included. */
	visit: number;
}

const NO_DETAILS: readonly DetailView[] = [];

/** Where the user is: a view of the menu, and the pages opened over it, the one on screen last. */
export function useNavigation() {
	const [{view, details, visit}, setRoute] = useState<Route>({view: 'photos', details: NO_DETAILS, visit: 1});

	// Closes the pages of the view one was in, be it the same.
	const goTo = useCallback((next: View) => setRoute((route) => ({view: next, details: NO_DETAILS, visit: route.visit + 1})), []);
	const openDetail = useCallback((detail: DetailView) => setRoute((route) => ({...route, details: [...route.details, detail]})), []);
	const closeDetail = useCallback(() => setRoute((route) => ({...route, details: route.details.slice(0, -1)})), []);

	return {view, details, visit, goTo, openDetail, closeDetail};
}
