import type React from 'react';
import Spottable from '@enact/spotlight/Spottable';
import type {SpottableProps} from '@enact/spotlight/Spottable';
import SpotlightContainerDecorator from '@enact/spotlight/SpotlightContainerDecorator';
import Spotlight from '@enact/spotlight';

type DivProps = React.HTMLAttributes<HTMLDivElement>;
type SpottableDivProps = DivProps & SpottableProps;
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;
type SpottableButtonProps = ButtonProps & SpottableProps;

export const SpottableDiv = Spottable('div') as React.ComponentType<SpottableDivProps>;
export const SpottableButton = Spottable('button') as React.ComponentType<SpottableButtonProps>;

interface SpotlightContainerOptions {
	enterTo?: 'last-focused' | 'default-element' | 'topmost';
	// Content scrolls inside the container: Spotlight focuses without native scroll-into-view
	// and only enters on elements visible within the container's bounds.
	overflow?: boolean;
	// Where an arrow that finds nothing more inside goes: a selector, or '' for nowhere. By default, what is nearest on the page.
	leaveFor?: {left?: string; right?: string; up?: string; down?: string};
}

interface SpotlightContainerProps extends DivProps {
	spotlightId?: string;
	spotlightRestrict?: 'none' | 'self-first' | 'self-only';
	spotlightDisabled?: boolean;
	spotlightMuted?: boolean;
}

// Spotlight.focus is a no-op while the Magic Remote cursor shows (pointer mode). Needed when a
// handler consumes the D-pad key that would have left pointer mode, or when an overlay opened by
// a pointer click must pull focus away from the element behind it.
export function forceFocus(spotlightId: string): void {
	Spotlight.setPointerMode(false);
	Spotlight.focus(spotlightId);
}

// Nothing has focus, and no modal is about to claim it.
export function isFocusLost(): boolean {
	return !Spotlight.getCurrent() && !document.querySelector('[aria-modal="true"]');
}

/** Gives focus to a target when nothing has it, never taking it from where the user has put it. */
export function focusIfLost(target: string | HTMLElement): void {
	// Typed around ReactNode, but Spotlight deals in DOM nodes at runtime.
	if (isFocusLost()) Spotlight.focus(target as string);
}

export function createSpotlightContainer(options: SpotlightContainerOptions = {}): React.ComponentType<SpotlightContainerProps> {
	return SpotlightContainerDecorator(options, 'div' as unknown as React.ComponentType<SpotlightContainerProps>);
}
