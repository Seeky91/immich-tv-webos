import React, {useCallback} from 'react';
import {spotlightDefaultClass} from '@enact/spotlight/SpotlightContainerDecorator';
import {createSpotlightContainer, SpottableDiv} from '../../utils/spotlight';
import css from './OptionPills.module.less';

interface PillOption<T extends string> {
	value: T;
	label: string;
}

interface OptionPillsProps<T extends string> {
	ariaLabel: string;
	options: PillOption<T>[];
	value: T;
	onChange: (value: T) => void;
	/** Among the rows of Settings: the focus comes in on the choice made, and each pill says what it is about. */
	isInRow?: boolean;
}

interface PillProps<T extends string> {
	option: PillOption<T>;
	isSelected: boolean;
	isEntryPoint: boolean;
	ariaLabel?: string;
	onSelect: (value: T) => void;
}

export const SETTINGS_CATEGORIES_SPOTLIGHT_ID = 'settings-categories';
// Left of the first pill comes the category, as from the other rows: the rows above and below begin nearer.
const RowGroup = createSpotlightContainer({enterTo: 'default-element', leaveFor: {left: `@${SETTINGS_CATEGORIES_SPOTLIGHT_ID}`}});

function Pill<T extends string>({option, isSelected, isEntryPoint, ariaLabel, onSelect}: PillProps<T>) {
	const handleClick = useCallback(() => onSelect(option.value), [onSelect, option.value]);
	return (
		<SpottableDiv
			className={[css.option, isSelected && css.selected, isEntryPoint && spotlightDefaultClass].filter(Boolean).join(' ')}
			role="radio"
			aria-checked={isSelected}
			aria-label={ariaLabel}
			onClick={handleClick}
		>
			{option.label}
		</SpottableDiv>
	);
}

/** One choice among a few, all visible: a single press picks one, with no menu to open. */
export function OptionPills<T extends string>({ariaLabel, options, value, onChange, isInRow = false}: OptionPillsProps<T>) {
	const Group = isInRow ? RowGroup : 'div';
	return (
		<Group className={isInRow ? `${css.group} ${css.inRow}` : css.group} role="radiogroup" aria-label={ariaLabel}>
			{options.map((option) => (
				<Pill
					key={option.value}
					option={option}
					isSelected={option.value === value}
					isEntryPoint={isInRow && option.value === value}
					ariaLabel={isInRow ? `${ariaLabel} ${option.label}` : undefined}
					onSelect={onChange}
				/>
			))}
		</Group>
	);
}
