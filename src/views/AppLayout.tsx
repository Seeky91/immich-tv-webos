import React, {useEffect, useState} from 'react';
import {SIDEBAR_WIDTH} from '../utils/constants';
import {createSpotlightContainer} from '../utils/spotlight';
import {NavigationRail} from '../components/NavigationRail/NavigationRail';
import {DetailPage} from './DetailPage';
import {VIEWS} from './viewTable';
import {useNavigation} from '../hooks/useNavigation';
import css from './AppLayout.module.less';

interface AppLayoutProps {
	onOpenAccount: () => void;
	accountLetter: string;
	accountGradient: string;
}

const ViewContainer = createSpotlightContainer({enterTo: 'last-focused'});

const AppLayout: React.FC<AppLayoutProps> = ({onOpenAccount, accountLetter, accountGradient}) => {
	const {view: activeView, details, goTo, openDetail, closeDetail} = useNavigation();
	const [contentWidth, setContentWidth] = useState(window.innerWidth - SIDEBAR_WIDTH);

	useEffect(() => {
		const handleResize = () => setContentWidth(window.innerWidth - SIDEBAR_WIDTH);
		window.addEventListener('resize', handleResize);
		return () => window.removeEventListener('resize', handleResize);
	}, []);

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
							<Panel contentWidth={contentWidth} openedDetail={openedDetail} onOpenDetail={openDetail} />
						</div>
					);
				})}
				{/* No page opens another one yet. Before one does: the page beneath has to take focus back when
				    the other closes, and two grids of the same kind may not share their Spotlight ids. */}
				{details.map((detail, level) => (
					<div key={level} className={level === details.length - 1 ? css.panelActive : css.panelHidden}>
						<DetailPage detail={detail} onBack={closeDetail} contentWidth={contentWidth} />
					</div>
				))}
			</ViewContainer>
		</div>
	);
};

export default AppLayout;
