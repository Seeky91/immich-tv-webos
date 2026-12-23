import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {SIDEBAR_WIDTH} from '../utils/constants';
import {createSpotlightContainer, forceFocus} from '../utils/spotlight';
import {NavigationRail} from '../components/NavigationRail/NavigationRail';
import {DetailPage} from './DetailPage';
import {VIEWS} from './viewTable';
import {OnScreenContext} from '../hooks/useIsOnScreen';
import {useNavigation} from '../hooks/useNavigation';
import css from './AppLayout.module.less';

interface AppLayoutProps {
	onOpenAccount: () => void;
	accountLetter: string;
	accountGradient: string;
}

const ViewContainer = createSpotlightContainer({enterTo: 'last-focused'});
const PageContainer = createSpotlightContainer({enterTo: 'last-focused'});

const pageSpotlightId = (level: number): string => `page-${level}`;

const AppLayout: React.FC<AppLayoutProps> = ({onOpenAccount, accountLetter, accountGradient}) => {
	const {view: activeView, details, goTo, openDetail, closeDetail} = useNavigation();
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
			if (focused?.closest(`[data-spotlight-id="${pageSpotlightId(previousLevel)}"]`)) levelsWithFocus.add(previousLevel);
			else levelsWithFocus.delete(previousLevel);
			focused?.blur();
		} else if (lastLevel < previousLevel && levelsWithFocus.has(lastLevel)) forceFocus(pageSpotlightId(lastLevel));
	}, [lastLevel]);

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
						<div key={id} className={isActive && !openedDetail ? css.panelActive : css.panelHidden}>
							<OnScreenContext.Provider value={isActive && !openedDetail}>
								<Panel contentWidth={contentWidth} openedDetail={openedDetail} onOpenDetail={openDetail} />
							</OnScreenContext.Provider>
						</div>
					);
				})}
				{details.map((detail, level) => (
					<PageContainer key={level} spotlightId={pageSpotlightId(level)} className={level === lastLevel ? css.panelActive : css.panelHidden}>
						<OnScreenContext.Provider value={level === lastLevel}>
							<DetailPage detail={detail} onBack={closeDetail} contentWidth={contentWidth} />
						</OnScreenContext.Provider>
					</PageContainer>
				))}
			</ViewContainer>
		</div>
	);
};

export default AppLayout;
