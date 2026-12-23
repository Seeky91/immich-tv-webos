import {createSwitch} from './preference';

// Marks the page: see .motion and .focus-growth in styles/_mixins.less.
const REDUCED_ATTRIBUTE = 'data-reduced-motion';

// The TV has the first word. (Chromium 74 and newer: before, it doesn't say.)
const tvReducesMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

export const reducedMotion = createSwitch('immich_reduced_motion', tvReducesMotion());

const apply = () => {
	const page = document.documentElement;
	if (reducedMotion.get()) page.setAttribute(REDUCED_ATTRIBUTE, '');
	else page.removeAttribute(REDUCED_ATTRIBUTE);
};

apply();
reducedMotion.subscribe(apply);
