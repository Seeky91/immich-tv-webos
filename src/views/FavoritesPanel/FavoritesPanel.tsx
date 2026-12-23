import React from 'react';
import {Glyph} from '../../components/Glyph/Glyph';
import {TimelinePage} from '../../components/TimelinePage';
import type {TimelineScope} from '../../domain/types';
import {useT} from '../../i18n';
import type {RoutePanelProps} from '../../types/navigation';
import css from './FavoritesPanel.module.less';

const FAVORITES: TimelineScope = {kind: 'favorites'};

const NoFavorites: React.FC = () => {
	const t = useT();
	return (
		<div className={css.empty}>
			<Glyph name="hearthollow" size={176} />
			<div className={css.emptyTitle}>{t('favoritesEmpty')}</div>
			<div>{t('favoritesEmptyHint')}</div>
		</div>
	);
};

const FavoritesPanel: React.FC<RoutePanelProps> = ({contentWidth}) => {
	const t = useT();
	return <TimelinePage scope={FAVORITES} title={t('menuFavorites')} empty={<NoFavorites />} contentWidth={contentWidth} />;
};

export default FavoritesPanel;
