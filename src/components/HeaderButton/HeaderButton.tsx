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

type PillButtonProps = HeaderButtonProps & {isSmall?: boolean};

export const PillButton: React.FC<PillButtonProps & {icon: string; label: string}> = ({icon, label, isSmall, ...props}) => (
	<SpottableButton {...props} className={isSmall ? `${css.pill} ${css.small}` : css.pill}>
		<Glyph name={icon} size={56} />
		<span className={css.label}>{label}</span>
	</SpottableButton>
);

export const SlideshowButton: React.FC<PillButtonProps> = (props) => <PillButton {...props} icon="play" label={useT()('slideshow')} />;
