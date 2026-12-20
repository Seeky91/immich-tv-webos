import React from 'react';
import Icon from '@enact/sandstone/Icon';
import {spotlightDefaultClass} from '@enact/spotlight/SpotlightContainerDecorator';
import {SpottableDiv} from '../utils/spotlight';
import css from './ThumbnailCard.module.less';

interface ThumbnailCardProps {
	thumbnailUrl: string | null;
	title: string;
	secondaryLine?: React.ReactNode;
	/** Right-aligned on the secondary line. */
	secondaryTrailing?: React.ReactNode;
	onClick: () => void;
	spotlightId?: string;
	/** Where focus lands when it enters the view, whatever precedes the card in the page. */
	isEntryPoint?: boolean;
	/** Points the card out without focusing it. */
	isMarked?: boolean;
	/** Out of the page and of D-pad reach, but still mounted with its cover loaded. */
	isHidden?: boolean;
}

/** Square poster card with its caption below, focusable via D-pad. */
export const ThumbnailCard: React.FC<ThumbnailCardProps> = React.memo(({thumbnailUrl, title, secondaryLine, secondaryTrailing, onClick, spotlightId, isEntryPoint, isMarked, isHidden}) => (
	<SpottableDiv
		className={[css.card, isEntryPoint && spotlightDefaultClass, isMarked && css.marked, isHidden && css.hidden].filter(Boolean).join(' ')}
		onClick={onClick}
		spotlightId={spotlightId}
	>
		<div className={css.cover}>
			{thumbnailUrl ? (
				<img src={thumbnailUrl} alt="" className={css.thumbnail} loading="lazy" />
			) : (
				<Icon size="large" className={css.placeholderIcon}>
					picture
				</Icon>
			)}
		</div>
		<div className={css.title}>{title}</div>
		{secondaryLine && (
			<div className={css.secondaryRow}>
				<div className={css.secondary}>{secondaryLine}</div>
				{secondaryTrailing && <div className={css.secondaryTrailing}>{secondaryTrailing}</div>}
			</div>
		)}
	</SpottableDiv>
));

ThumbnailCard.displayName = 'ThumbnailCard';
