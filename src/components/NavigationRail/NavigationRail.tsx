import React, {useMemo} from 'react';
import {createSpotlightContainer, SpottableButton} from '../../utils/spotlight';
import {useT} from '../../i18n';
import {NAVIGATION_RAIL_ID} from '../../utils/constants';
import {VIEWS} from '../../views/viewTable';
import type {View} from '../../types/navigation';
import {Glyph} from '../Glyph/Glyph';
import css from './NavigationRail.module.less';

interface NavigationRailProps {
	activeView: View;
	onNavigate: (view: View) => void;
	onOpenAccount: () => void;
	accountLetter: string;
	accountGradient: string;
}

const RailContainer = createSpotlightContainer({enterTo: 'last-focused'});

interface RailItemProps {
	icon: React.ReactNode;
	label: string;
	isActive?: boolean;
	onClick: () => void;
}

const RailItem: React.FC<RailItemProps> = ({icon, label, isActive = false, onClick}) => (
	<SpottableButton className={isActive ? `${css.navItem} ${css.active}` : css.navItem} aria-current={isActive ? 'page' : undefined} onClick={onClick}>
		<div className={css.iconContainer}>{icon}</div>
		<span className={css.label}>{label}</span>
	</SpottableButton>
);

export const NavigationRail: React.FC<NavigationRailProps> = React.memo(({activeView, onNavigate, onOpenAccount, accountLetter, accountGradient}) => {
	const t = useT();
	const navHandlers = useMemo(
		() => Object.fromEntries(VIEWS.map(({id}) => [id, () => onNavigate(id)])),
		[onNavigate]
	);

	const renderView = ({id, icon, labelKey}: (typeof VIEWS)[number]) => (
		<RailItem key={id} icon={<Glyph name={icon} size={64} />} label={t(labelKey)} isActive={activeView === id} onClick={navHandlers[id]!} />
	);

	return (
		// Keep the DOM destination stable, but let Spotlight allocate an ID per mount. During
		// an account switch Enact registers the new rail in render before removing the old one;
		// sharing a Spotlight ID lets the old rail's cleanup unregister the replacement.
		<RailContainer className={css.rail} id={NAVIGATION_RAIL_ID}>
			{VIEWS.filter(({isAtFoot}) => !isAtFoot).map(renderView)}
			<div className={css.spacer} />
			{VIEWS.filter(({isAtFoot}) => isAtFoot).map(renderView)}
			<RailItem
				icon={
					<span className={css.avatar} style={{background: accountGradient}} aria-hidden="true">
						{accountLetter}
					</span>
				}
				label={t('menuAccount')}
				onClick={onOpenAccount}
			/>
		</RailContainer>
	);
});

NavigationRail.displayName = 'NavigationRail';
