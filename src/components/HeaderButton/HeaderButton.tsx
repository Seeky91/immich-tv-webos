import React from 'react';
import {SpottableButton} from '../../utils/spotlight';
import {useT} from '../../i18n';
import {Glyph} from '../Glyph/Glyph';
import css from './HeaderButton.module.less';

type HeaderButtonProps = Omit<React.ComponentProps<typeof SpottableButton>, 'className' | 'children'> & {
	[link in 'data-spot-left' | 'data-spot-right' | 'data-spot-down']?: string;
};

/** The arrow before the title of a page, which leaves it as Back does. The focus only waits there while the page loads (see Visit). */
export const BackButton: React.FC<HeaderButtonProps> = (props) => {
	const t = useT();
	return (
		<SpottableButton {...props} className={css.back} aria-label={t('back')} data-leaves-page="">
			<Glyph name="arrowlargeleft" size={64} />
		</SpottableButton>
	);
};

export const SlideshowButton: React.FC<HeaderButtonProps & {isSmall?: boolean}> = ({isSmall, ...props}) => {
	const t = useT();
	return (
		<SpottableButton {...props} className={isSmall ? `${css.pill} ${css.small}` : css.pill}>
			<Glyph name="play" size={56} />
			<span className={css.label}>{t('slideshow')}</span>
		</SpottableButton>
	);
};
