import React, {useCallback, useEffect, useState} from 'react';
import {InputPopup} from '@enact/sandstone/Input';
import {useT} from '../../i18n';
import {forceFocus, SpottableDiv} from '../../utils/spotlight';
import css from './SearchField.module.less';

interface SearchFieldProps {
	value: string;
	onChange: (value: string) => void;
	placeholder: string;
	spotlightId: string;
	/** Heading and hint of the popup the text is typed in. */
	popupTitle: string;
	popupHint?: string;
	/** For a page of which it is the main part. */
	isLarge?: boolean;
	/** Where Left goes, when what is nearest on that side is not what it should lead to. */
	leftTarget?: string;
	onTypingChange?: (isTyping: boolean) => void;
}

const SearchGlyph = () => (
	<svg className={css.glyph} viewBox="0 0 24 24" aria-hidden="true">
		<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
		<path d="M15.5 15.5 L21 21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
	</svg>
);

const ClearGlyph = () => (
	<svg className={css.glyph} viewBox="0 0 24 24" aria-hidden="true">
		<path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
	</svg>
);

/**
 * Search box for a remote: it shows the current text, opens a popup to type in, and keeps a
 * one-press clear button beside it while there is text.
 */
export const SearchField: React.FC<SearchFieldProps> = ({value, onChange, placeholder, spotlightId, popupTitle, popupHint, isLarge, leftTarget, onTypingChange}) => {
	const t = useT();
	const [isPopupOpen, setIsPopupOpen] = useState(false);

	const setTyping = useCallback(
		(isTyping: boolean) => {
			setIsPopupOpen(isTyping);
			onTypingChange?.(isTyping);
		},
		[onTypingChange]
	);
	const openPopup = useCallback(() => setTyping(true), [setTyping]);
	const closePopup = useCallback(() => setTyping(false), [setTyping]);

	// It may go while its popup is open, which then closes without a word.
	useEffect(() => () => onTypingChange?.(false), [onTypingChange]);

	const handleComplete = useCallback((event: {value?: string}) => onChange((event.value ?? '').trim()), [onChange]);

	// The clear button unmounts with the text: move focus to the field first.
	const clear = useCallback(() => {
		forceFocus(spotlightId);
		onChange('');
	}, [onChange, spotlightId]);

	return (
		<div className={isLarge ? `${css.searchField} ${css.large}` : css.searchField}>
			<SpottableDiv className={value ? `${css.field} ${css.filled}` : css.field} role="button" onClick={openPopup} spotlightId={spotlightId} data-spot-left={leftTarget}>
				<SearchGlyph />
				<span className={css.text}>{value || placeholder}</span>
			</SpottableDiv>
			<InputPopup
				open={isPopupOpen}
				onClose={closePopup}
				onComplete={handleComplete}
				value={value}
				title={popupTitle}
				subtitle={popupHint}
				popupType="overlay"
				size="small"
			/>
			{value && (
				<SpottableDiv className={css.clear} role="button" aria-label={t('clear')} onClick={clear}>
					<ClearGlyph />
				</SpottableDiv>
			)}
		</div>
	);
};

SearchField.displayName = 'SearchField';
