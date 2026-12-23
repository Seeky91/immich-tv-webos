import React, {useMemo} from 'react';
import Icon from '@enact/sandstone/Icon';
import {createSpotlightContainer, SpottableButton} from '../../utils/spotlight';
import {useT} from '../../i18n';
import {NAVIGATION_RAIL_ID} from '../../utils/constants';
import {VIEWS} from '../../views/viewTable';
import type {View} from '../../types/navigation';
import css from './NavigationRail.module.less';

interface NavigationRailProps {
	activeView: View;
	onNavigate: (view: View) => void;
	onOpenAccount: () => void;
	accountLetter: string;
	accountGradient: string;
}

const RailContainer = createSpotlightContainer({enterTo: 'last-focused'});

export const NavigationRail: React.FC<NavigationRailProps> = React.memo(({activeView, onNavigate, onOpenAccount, accountLetter, accountGradient}) => {
	const t = useT();
	const navHandlers = useMemo(
		() => Object.fromEntries(VIEWS.map(({id}) => [id, () => onNavigate(id)])),
		[onNavigate]
	);

	return (
		// Keep the DOM destination stable, but let Spotlight allocate an ID per mount. During
		// an account switch Enact registers the new rail in render before removing the old one;
		// sharing a Spotlight ID lets the old rail's cleanup unregister the replacement.
		<RailContainer className={css.rail} id={NAVIGATION_RAIL_ID}>
			{VIEWS.map(({id, icon, labelKey}) => (
				<SpottableButton
					key={id}
					className={[css.navItem, activeView === id ? css.active : ''].filter(Boolean).join(' ')}
					onClick={navHandlers[id]}
				>
					<div className={css.iconContainer}>
						<Icon size="tiny">{icon}</Icon>
					</div>
					<span className={css.label}>{t(labelKey)}</span>
				</SpottableButton>
			))}
			<div className={css.spacer} />
			<div className={css.divider} />
			<SpottableButton className={css.navItem} onClick={onOpenAccount}>
				<div className={css.iconContainer}>
					<span className={css.avatar} style={{background: accountGradient}}>
						{accountLetter}
					</span>
				</div>
				<span className={css.label}>{t('menuAccount')}</span>
			</SpottableButton>
		</RailContainer>
	);
});

NavigationRail.displayName = 'NavigationRail';
