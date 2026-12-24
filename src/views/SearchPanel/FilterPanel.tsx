import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ErrorRetry} from '../../components/ErrorRetry';
import {useNamedPeople} from '../../hooks/usePeople';
import {usePhotoMonths} from '../../hooks/usePhotoMonths';
import {usePlaces} from '../../hooks/usePlaces';
import {useSpotlightId} from '../../hooks/useSpotlightId';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useT, type LabelKey} from '../../i18n';
import type {Person} from '../../domain/types';
import {presentError} from '../../utils/presentError';
import {createSpotlightContainer, forceFocus} from '../../utils/spotlight';
import {dateOptions, filterKey, personOptions, placeOptions, typeOptions, type Filter, type FilterKind, type FilterOption} from './filters';
import {OptionList, optionSpotlightId, type Direction} from './OptionList';
import css from './FilterPanel.module.less';

const Dialog = createSpotlightContainer({enterTo: 'default-element'});

interface FilterPanelProps {
	chosen: Filter | undefined;
	/** From the left of the page, in CSS px. */
	left: number;
	onChoose: (kind: FilterKind, filter: Filter | null) => void;
	onClose: () => void;
}

interface FilterDialogProps extends FilterPanelProps {
	kind: FilterKind;
	labelKey: LabelKey;
	anyKey: LabelKey;
	/** None until they have loaded. */
	options: FilterOption[] | undefined;
	areFaces?: boolean;
	emptyText?: string;
	error?: unknown;
	onRetry?: () => void;
}

/** The choices of a filter, over the page. The first one, always there, takes the filter away. */
const FilterDialog: React.FC<FilterDialogProps> = ({kind, labelKey, anyKey, options, areFaces = false, emptyText, error, onRetry, chosen, left, onChoose, onClose}) => {
	const t = useT();
	useWebOSKeys({onBack: onClose});
	const dialogId = useSpotlightId('filter');
	const hasOptions = !!options?.length;
	const all = useMemo<FilterOption[]>(() => [{key: filterKey(null), label: t(anyKey), filter: null}, ...(options ?? [])], [options, t, anyKey]);
	const choose = useCallback((option: FilterOption) => onChoose(kind, option.filter), [onChoose, kind]);
	const label = t(labelKey);
	const failure = error ? <ErrorRetry message={presentError(error)} onRetry={onRetry!} takesLostFocus={false} /> : null;
	// Try again goes away with the focus, which goes back to the choice that had it before.
	useEffect(() => {
		if (!error && document.activeElement === document.body) forceFocus(dialogId);
	}, [error, dialogId]);
	return (
		<>
			<div className={css.scrim} onClick={onClose} />
			<Dialog
				spotlightId={dialogId}
				className={!hasOptions || all.some(({details}) => details) ? `${css.panel} ${css.split}` : css.panel}
				role="dialog"
				aria-modal="true"
				aria-label={label}
				spotlightRestrict="self-only"
				style={{left}}
			>
				<Choices key={String(hasOptions)} label={label} options={all} areFaces={areFaces && hasOptions} chosenKey={filterKey(chosen)} canGoDown={hasOptions && !!error} onChoose={choose} />
				{!hasOptions && <div className={css.message}>{failure ?? (options ? emptyText : t('loading'))}</div>}
				{hasOptions && failure && <div className={css.rest}>{failure}</div>}
			</Dialog>
		</>
	);
};

interface ChoicesProps {
	label: string;
	options: FilterOption[];
	areFaces: boolean;
	chosenKey: string;
	/** There is something under them. */
	canGoDown: boolean;
	onChoose: (option: FilterOption) => void;
}

/** On the left all the choices, on the right what the one in focus leads to. The one made so far has the focus first. */
const Choices: React.FC<ChoicesProps> = ({label, options, areFaces, chosenKey, canGoDown, onChoose}) => {
	const mainId = useSpotlightId('filter-options');
	const detailsId = useSpotlightId('filter-details');
	const chosenIndex = Math.max(0, options.findIndex(({key, details}) => key === chosenKey || !!details?.some((detail) => detail.key === chosenKey)));
	const [index, setIndex] = useState(chosenIndex);
	const [isInDetails, setIsInDetails] = useState(false);
	const {key: expandedKey, label: expandedLabel, details} = options[index]!;
	const detailIndex = Math.max(0, details?.findIndex(({key}) => key === chosenKey) ?? 0);

	const hasDetails = !!details;
	const leaveMain = useCallback(
		(direction: Direction): boolean => {
			if (direction === 'down') return !canGoDown;
			if (direction !== 'right') return true;
			if (hasDetails) forceFocus(optionSpotlightId(detailsId, detailIndex));
			return hasDetails;
		},
		[canGoDown, hasDetails, detailsId, detailIndex]
	);
	const leaveDetails = useCallback(
		(direction: Direction): boolean => {
			if (direction === 'left') forceFocus(optionSpotlightId(mainId, index));
			return true;
		},
		[mainId, index]
	);
	useEffect(() => {
		if (!leaveMain('right')) forceFocus(optionSpotlightId(mainId, index));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const handleMainFocus = useCallback((focused: number) => {
		setIndex(focused);
		setIsInDetails(false);
	}, []);
	const handleDetailsFocus = useCallback(() => setIsInDetails(true), []);

	return (
		<>
			<OptionList
				id={mainId}
				label={label}
				options={options}
				startIndex={index}
				markedKey={isInDetails ? expandedKey : options[chosenIndex]!.key}
				areFaces={areFaces}
				onFocusOption={handleMainFocus}
				onChoose={onChoose}
				onLeave={leaveMain}
			/>
			{details && (
				<div className={css.details}>
					<OptionList
						key={expandedKey}
						id={detailsId}
						label={expandedLabel}
						options={details}
						startIndex={detailIndex}
						markedKey={chosenKey}
						onFocusOption={handleDetailsFocus}
						onChoose={onChoose}
						onLeave={leaveDetails}
					/>
				</div>
			)}
		</>
	);
};

/** What came in first, for as long as the panel is open: nothing moves under the focus. */
function useFirst<T>(value: T | undefined): T | undefined {
	const [first, setFirst] = useState(value);
	if (first === undefined && value !== undefined) setFirst(value);
	return first;
}

/** What came in first, then whoever comes in later: nobody moves nor goes, as in useFirst, but a long list comes in several times. */
function useGathered(people: Person[] | undefined): Person[] | undefined {
	const [gathered, setGathered] = useState(people);
	const others = useMemo(() => {
		const known = new Set(gathered?.map(({id}) => id));
		return people?.filter(({id}) => !known.has(id));
	}, [people, gathered]);
	if (others && (others.length || !gathered)) setGathered([...(gathered ?? []), ...others]);
	return gathered;
}

const PersonPanel: React.FC<FilterPanelProps> = (props) => {
	const t = useT();
	const {data, error, retry} = useNamedPeople();
	const people = useGathered(data);
	const options = useMemo(() => people && personOptions(people), [people]);
	return <FilterDialog {...props} kind="person" labelKey="filterPerson" anyKey="filterPersonAny" options={options} areFaces emptyText={t('peopleNone')} error={error} onRetry={retry} />;
};

const PlacePanel: React.FC<FilterPanelProps> = (props) => {
	const t = useT();
	const {data, error, retry} = usePlaces();
	const places = useFirst(data);
	const options = useMemo(() => places && placeOptions(places, t), [places, t]);
	return <FilterDialog {...props} kind="place" labelKey="filterPlace" anyKey="filterPlaceAny" options={options} emptyText={t('placesNone')} error={error} onRetry={retry} />;
};

const DatePanel: React.FC<FilterPanelProps> = (props) => {
	const t = useT();
	const {data, error, retry} = usePhotoMonths();
	const months = useFirst(data);
	const options = useMemo(() => months && dateOptions(months, t), [months, t]);
	return <FilterDialog {...props} kind="date" labelKey="filterDate" anyKey="filterDateAny" options={options} emptyText={t('filterDateNone')} error={error} onRetry={retry} />;
};

const TypePanel: React.FC<FilterPanelProps> = (props) => {
	const t = useT();
	const options = useMemo(() => typeOptions(t), [t]);
	return <FilterDialog {...props} kind="type" labelKey="filterType" anyKey="filterTypeAny" options={options} />;
};

const PANELS: Record<FilterKind, React.FC<FilterPanelProps>> = {person: PersonPanel, place: PlacePanel, date: DatePanel, type: TypePanel};

export const FilterPanel: React.FC<FilterPanelProps & {kind: FilterKind}> = ({kind, ...props}) => {
	const Panel = PANELS[kind];
	return <Panel {...props} />;
};

FilterPanel.displayName = 'FilterPanel';
