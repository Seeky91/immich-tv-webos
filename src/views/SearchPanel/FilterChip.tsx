import React, {useCallback} from 'react';
import {Glyph} from '../../components/Glyph/Glyph';
import {useT, type LabelKey} from '../../i18n';
import {SpottableButton} from '../../utils/spotlight';
import {filterLabel, type Filter, type FilterKind} from './filters';
import css from './FilterChip.module.less';

const CHIPS: Record<FilterKind, {icon: string; labelKey: LabelKey}> = {
	person: {icon: 'profile', labelKey: 'filterPerson'},
	place: {icon: 'location', labelKey: 'filterPlace'},
	date: {icon: 'scheduler', labelKey: 'filterDate'},
	type: {icon: 'movies', labelKey: 'filterType'},
};

export const FILTER_KINDS = Object.keys(CHIPS) as FilterKind[];

export const chipSpotlightId = (kind: FilterKind): string => `search-filter-${kind}`;

interface FilterChipProps {
	kind: FilterKind;
	filter: Filter | undefined;
	isOpen: boolean;
	onPress: (kind: FilterKind, chip: HTMLElement) => void;
}

/** A filter, by the name of what it keeps once there is a choice. */
export const FilterChip: React.FC<FilterChipProps> = ({kind, filter, isOpen, onPress}) => {
	const t = useT();
	const {icon, labelKey} = CHIPS[kind];
	const press = useCallback((event: React.MouseEvent<HTMLElement>) => onPress(kind, event.currentTarget), [kind, onPress]);
	return (
		<SpottableButton
			className={[css.chip, filter && css.chosen, isOpen && css.open].filter(Boolean).join(' ')}
			aria-haspopup="dialog"
			aria-expanded={isOpen}
			aria-label={filter && `${t(labelKey)} ${filterLabel(filter, t)}`}
			onClick={press}
			spotlightId={chipSpotlightId(kind)}
		>
			<Glyph name={icon} size={48} />
			<span className={css.label}>{filter ? filterLabel(filter, t) : t(labelKey)}</span>
			<Glyph name="arrowsmalldown" size={44} />
		</SpottableButton>
	);
};

FilterChip.displayName = 'FilterChip';
