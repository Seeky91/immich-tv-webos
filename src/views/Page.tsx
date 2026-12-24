import React, {useCallback, useMemo} from 'react';
import {useFocusOnRemoval} from '../hooks/useFocusOnRemoval';
import {Visit, VisitContext} from '../hooks/useFocusOnVisit';
import {OnScreenContext} from '../hooks/useIsOnScreen';
import {createSpotlightContainer} from '../utils/spotlight';
import css from './Page.module.less';

const PageContainer = createSpotlightContainer({enterTo: 'last-focused'});

interface PageProps {
	spotlightId: string;
	/** False while another view or page covers it, which leaves it mounted. */
	isOnTop: boolean;
	/** The accounts are over it: it stays on screen, and waits for its turn to have the focus. */
	isBehindAccounts?: boolean;
	/** For a view, changes each time the user comes to it from the menu. */
	visit?: number;
	children: React.ReactNode;
}

/** What surrounds each view and each page opened over it: its place on the screen, and what it needs to know of it. */
export const Page: React.FC<PageProps> = ({spotlightId, isOnTop, isBehindAccounts = false, visit, children}) => {
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const currentVisit = useMemo(() => new Visit(spotlightId, visit === undefined), [spotlightId, visit]);
	const handleFocus = useCallback(({target}: React.FocusEvent) => currentVisit.hold(target), [currentVisit]);
	const canHaveFocus = isOnTop && !isBehindAccounts;
	useFocusOnRemoval(currentVisit, canHaveFocus);
	return (
		<PageContainer spotlightId={spotlightId} className={isOnTop ? css.onTop : css.behind} onFocus={handleFocus}>
			<OnScreenContext.Provider value={isOnTop}>
				<VisitContext.Provider value={canHaveFocus ? currentVisit : null}>{children}</VisitContext.Provider>
			</OnScreenContext.Provider>
		</PageContainer>
	);
};

Page.displayName = 'Page';
