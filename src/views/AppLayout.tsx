import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {SIDEBAR_WIDTH} from '../utils/constants';
import {createSpotlightContainer, forceFocus} from '../utils/spotlight';
import {NavigationRail} from '../components/NavigationRail/NavigationRail';
import {DetailPage} from './DetailPage';
import {Page} from './Page';
import {VIEWS} from './viewTable';
import {useNavigation} from '../hooks/useNavigation';
import {useSpotlightId} from '../hooks/useSpotlightId';
import css from './AppLayout.module.less';

interface AppLayoutProps {
	/** The accounts are over it. */
	isCovered: boolean;
	onOpenAccount: () => void;
	accountLetter: string;
	accountGradient: string;
}

const ViewContainer = createSpotlightContainer({enterTo: 'last-focused'});

const AppLayout: React.FC<AppLayoutProps> = ({isCovered, onOpenAccount, accountLetter, accountGradient}) => {
	const {view: activeView, details, visit, goTo, openDetail, closeDetail} = useNavigation();
	// Of this layout alone: after a change of account, Spotlight knows the pages of the new one before it forgets those of
	// the old one.
	const pagesId = useSpotlightId('page');
	const [contentWidth, setContentWidth] = useState(window.innerWidth - SIDEBAR_WIDTH);

	useEffect(() => {
		const handleResize = () => setContentWidth(window.innerWidth - SIDEBAR_WIDTH);
		window.addEventListener('resize', handleResize);
		return () => window.removeEventListener('resize', handleResize);
	}, []);

	// A page takes the focus as it opens, as long as nothing has it: what it covers lets go of it at once,
	// where browsers wait for the next frame. The page beneath gets it back where it was. One that had not
	// taken it yet does so once it has something to show; the panel takes it back by itself, since it may
	// have rendered nothing meanwhile.
	const lastLevel = details.length - 1;
	const previousLevelRef = useRef(lastLevel);
	const levelsWithFocusRef = useRef(new Set<number>());
	useLayoutEffect(() => {
		const previousLevel = previousLevelRef.current;
		const levelsWithFocus = levelsWithFocusRef.current;
		previousLevelRef.current = lastLevel;
		if (lastLevel > previousLevel) {
			const focused = document.activeElement as HTMLElement | null;
			if (focused?.closest(`[data-spotlight-id="${pagesId}-${previousLevel}"]`)) levelsWithFocus.add(previousLevel);
			else levelsWithFocus.delete(previousLevel);
			focused?.blur();
		} else if (lastLevel < previousLevel && levelsWithFocus.has(lastLevel)) forceFocus(`${pagesId}-${lastLevel}`);
	}, [lastLevel, pagesId]);

	return (
		<div className={css.layout}>
			<NavigationRail
				activeView={activeView}
				onNavigate={goTo}
				onOpenAccount={onOpenAccount}
				accountLetter={accountLetter}
				accountGradient={accountGradient}
			/>
			<ViewContainer className={css.viewContainer}>
				{VIEWS.map(({id, Panel, staysMounted}) => {
					const isActive = id === activeView;
					const openedDetail = isActive ? details[0] ?? null : null;
					return (isActive || staysMounted) && (
						<Page key={id} spotlightId={`${pagesId}-${id}`} isOnTop={isActive && !openedDetail} isBehindAccounts={isCovered} visit={visit}>
							<Panel contentWidth={contentWidth} openedDetail={openedDetail} onOpenDetail={openDetail} onOpenAccount={onOpenAccount} />
						</Page>
					);
				})}
				{details.map((detail, level) => (
					<Page key={level} spotlightId={`${pagesId}-${level}`} isOnTop={level === lastLevel} isBehindAccounts={isCovered}>
						<DetailPage detail={detail} onBack={closeDetail} onOpenDetail={openDetail} contentWidth={contentWidth} />
					</Page>
				))}
			</ViewContainer>
		</div>
	);
};

export default AppLayout;
