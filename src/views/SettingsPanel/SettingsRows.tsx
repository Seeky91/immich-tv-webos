import React, {useCallback} from 'react';
import {OptionPills} from '../../components/OptionPills/OptionPills';
import {SpottableDiv} from '../../utils/spotlight';
import {useStoreValue, type ValueStore} from '../../utils/valueStore';
import css from './SettingsPanel.module.less';

interface RowTextProps {
	title: string;
	hint?: string;
}

const RowText: React.FC<RowTextProps & {children?: React.ReactNode}> = ({title, hint, children}) => (
	<div className={css.rowText}>
		<div className={css.rowTitle}>{title}</div>
		{hint && <div className={css.hint}>{hint}</div>}
		{children}
	</div>
);

export const SettingsGroup: React.FC<{title?: string; children: React.ReactNode}> = ({title, children}) => (
	<div className={css.group}>
		{title && <div className={css.groupTitle}>{title}</div>}
		{children}
	</div>
);

/** On or off: OK anywhere on the row switches it. */
export const SwitchRow: React.FC<RowTextProps & {store: ValueStore<boolean>}> = ({store, ...text}) => {
	const isOn = useStoreValue(store);
	const toggle = useCallback(() => store.set(!store.get()), [store]);
	return (
		<SpottableDiv className={`${css.row} ${css.pressable}`} role="checkbox" aria-checked={isOn} onClick={toggle}>
			<RowText {...text} />
			<div className={isOn ? `${css.switch} ${css.on}` : css.switch}>
				<div className={css.knob} />
			</div>
		</SpottableDiv>
	);
};

interface ChoiceRowProps<T extends string> extends RowTextProps {
	options: {value: T; label: string}[];
	value: T;
	onChange: (value: T) => void;
}

/** One choice among a few. */
export function ChoiceRow<T extends string>({options, value, onChange, ...text}: ChoiceRowProps<T>) {
	return (
		<div className={css.row}>
			<RowText {...text} />
			<OptionPills isInRow ariaLabel={text.title} options={options} value={value} onChange={onChange} />
		</div>
	);
}

interface ActionRowProps extends RowTextProps {
	status?: string;
	/** Read out as it changes: once the user has asked for it. */
	isStatusSpoken?: boolean;
	onClick: () => void;
}

/** Does something on OK. */
export const ActionRow: React.FC<ActionRowProps> = ({status, isStatusSpoken, onClick, ...text}) => (
	<SpottableDiv className={`${css.row} ${css.pressable}`} role="button" onClick={onClick}>
		<RowText {...text}>
			{status && (
				<div className={css.hint} role={isStatusSpoken ? 'alert' : undefined}>
					{status}
				</div>
			)}
		</RowText>
	</SpottableDiv>
);

/** Something to read. */
export const InfoRow: React.FC<RowTextProps & {value?: string}> = ({value, ...text}) => (
	<div className={css.info}>
		<RowText {...text} />
		{value && <div className={css.value}>{value}</div>}
	</div>
);
