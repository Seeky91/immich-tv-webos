import {useCallback, useState} from 'react';
import type {DetailView, View} from '../types/navigation';

interface Route {
	view: View;
	details: readonly DetailView[];
}

const NO_DETAILS: readonly DetailView[] = [];

/** Where the user is: a view of the menu, and the pages opened over it, the one on screen last. */
export function useNavigation() {
	const [{view, details}, setRoute] = useState<Route>({view: 'photos', details: NO_DETAILS});

	// Leaving a view closes its pages. Choosing in the menu the view one is already in changes nothing.
	const goTo = useCallback((next: View) => setRoute((route) => (route.view === next ? route : {view: next, details: NO_DETAILS})), []);
	const openDetail = useCallback((detail: DetailView) => setRoute((route) => ({...route, details: [...route.details, detail]})), []);
	const closeDetail = useCallback(() => setRoute((route) => ({...route, details: route.details.slice(0, -1)})), []);

	return {view, details, goTo, openDetail, closeDetail};
}
