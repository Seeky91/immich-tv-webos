import React, {useCallback} from 'react';
import {SpottableDiv} from '../../utils/spotlight';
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
}

interface PillProps<T extends string> {
	option: PillOption<T>;
	isSelected: boolean;
	onSelect: (value: T) => void;
}

function Pill<T extends string>({option, isSelected, onSelect}: PillProps<T>) {
	const handleClick = useCallback(() => onSelect(option.value), [onSelect, option.value]);
	return (
		<SpottableDiv
			className={isSelected ? `${css.option} ${css.selected}` : css.option}
			role="radio"
			aria-checked={isSelected}
			onClick={handleClick}
		>
			{option.label}
		</SpottableDiv>
	);
}

/** One choice among a few, all visible: a single press picks one, with no menu to open. */
export function OptionPills<T extends string>({ariaLabel, options, value, onChange}: OptionPillsProps<T>) {
	return (
		<div className={css.group} role="radiogroup" aria-label={ariaLabel}>
			{options.map((option) => (
				<Pill key={option.value} option={option} isSelected={option.value === value} onSelect={onChange} />
			))}
		</div>
	);
}
