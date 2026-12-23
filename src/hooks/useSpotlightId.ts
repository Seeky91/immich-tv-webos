import {useId} from 'react';

/**
 * An id for Spotlight that no other component on the page has: the same view can be there twice, one hidden
 * behind the other, and Spotlight goes to the first it finds.
 */
export const useSpotlightId = (name: string): string => {
	// Spotlight only resolves ids made of [A-Za-z0-9_-].
	return `${name}-${useId().replace(/\W/g, '')}`;
};
