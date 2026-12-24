import React, {useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import Button from '@enact/sandstone/Button';
import Spotlight from '@enact/spotlight';
import {SlideshowButton} from '../../components/HeaderButton/HeaderButton';
import {OptionPills} from '../../components/OptionPills/OptionPills';
import {PhotoGrid, type PhotoGridHandle} from '../../components/PhotoGrid';
import {QueryStateView} from '../../components/QueryStateView';
import {SearchField} from '../../components/SearchField/SearchField';
import {groupAssetsByDay, newestFirst, UNDATED} from '../../domain/transforms';
import type {DayGroup, TimelineAsset} from '../../domain/types';
import {VisitContext} from '../../hooks/useFocusOnVisit';
import {textSearchProblem, useCanSearchByText, useSearchResults} from '../../hooks/useSearch';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useT} from '../../i18n';
import type {RoutePanelProps} from '../../types/navigation';
import {NAVIGATION_RAIL_ID} from '../../utils/constants';
import {createSpotlightContainer, focusIfLost, forceFocus} from '../../utils/spotlight';
import {chipSpotlightId, FILTER_KINDS, FilterChip} from './FilterChip';
import {FilterPanel} from './FilterPanel';
import {filterKey, filterLabel, toPhotoSearch, withFilter, type Filter, type FilterKind} from './filters';
import {toServerWords} from './ideas';
import {SearchHome} from './SearchHome';
import css from './SearchPanel.module.less';

const FIELD_ID = 'search-field';
const REMOVE_FILTER_ID = 'search-remove-filter';
const ResultsContainer = createSpotlightContainer({enterTo: 'last-focused'});

type Sort = 'relevance' | 'date';

interface Criteria {
	text: string;
	/** In the order they were chosen. */
	filters: readonly Filter[];
	/** Of the search they make, never the same twice. */
	number: number;
}

let searches = 0;
const nextNumber = () => ++searches;
const NOTHING = {text: '', filters: []};
const NO_ASSETS: TimelineAsset[] = [];
const NO_GROUPS: DayGroup[] = [];

/** Photos found from a description, from filters or from both. Without either, ideas of what to look for. */
const SearchPanel: React.FC<RoutePanelProps> = ({contentWidth, openedDetail, onOpenDetail}) => {
	const t = useT();
	const [{text, filters, number}, setCriteria] = useState<Criteria>(() => ({...NOTHING, number: nextNumber()}));
	const [sort, setSort] = useState<Sort>('relevance');
	const [isTyping, setIsTyping] = useState(false);
	const [openFilter, setOpenFilter] = useState<{kind: FilterKind; left: number} | null>(null);
	const canSearchByText = useCanSearchByText();
	const startId = canSearchByText ? FIELD_ID : chipSpotlightId(FILTER_KINDS[0]!);

	const search = useMemo(() => toPhotoSearch(text && toServerWords(text, t), filters), [text, filters, t]);
	const {data, isLoading, error, retry} = useSearchResults(search, number);
	const assets = data?.assets ?? NO_ASSETS;
	const isByRelevance = !!search?.text && sort === 'relevance';
	const groups = useMemo(() => {
		if (!assets.length) return NO_GROUPS;
		return isByRelevance ? [{timeBucket: UNDATED, assets, count: assets.length}] : groupAssetsByDay(assets.slice().sort(newestFirst));
	}, [assets, isByRelevance]);
	const resultsId = `search-results-${number}-${sort}`;

	const visit = useContext(VisitContext);
	// What there is to go to: the start of the page, or the photos found once they are there. Then what is left, if these
	// all go, or if the field does: the server may say later that it is of no use.
	const focusTarget = !search ? startId : isLoading || error ? null : groups.length ? resultsId : filters.length ? REMOVE_FILTER_ID : startId;
	useEffect(() => {
		if (!visit || !focusTarget) return;
		visit.enter(focusTarget);
		focusIfLost(focusTarget);
	}, [visit, focusTarget]);

	const describe = useCallback(
		(description: string) => {
			// Typed with the pointer, which would keep the focus from the photos.
			Spotlight.setPointerMode(false);
			if (description) visit?.waitForContent(FIELD_ID);
			else setSort('relevance');
			setCriteria((current) => ({...current, text: description, number: nextNumber()}));
		},
		[visit]
	);
	const chooseIdea = useCallback(
		(description: string) => {
			forceFocus(FIELD_ID);
			describe(description);
		},
		[describe]
	);

	const pressChip = useCallback((kind: FilterKind, chip: HTMLElement) => setOpenFilter((opened) => (opened ? null : {kind, left: chip.offsetLeft})), []);
	const closeFilter = useCallback(() => {
		if (openFilter) forceFocus(chipSpotlightId(openFilter.kind));
		setOpenFilter(null);
	}, [openFilter]);
	// What has the focus goes away: it moves to the filter first.
	const applyFilter = useCallback(
		(kind: FilterKind, filter: Filter | null) => {
			forceFocus(chipSpotlightId(kind));
			setOpenFilter(null);
			if (filterKey(filter) === filterKey(filters.find((other) => other.kind === kind))) return;
			const next = withFilter(filters, kind, filter);
			if (text || next.length) visit?.waitForContent(chipSpotlightId(kind));
			setCriteria((current) => ({...current, filters: next, number: nextNumber()}));
		},
		[text, filters, visit]
	);
	const lastFilter = filters[filters.length - 1];
	const removeLastFilter = useCallback(() => lastFilter && applyFilter(lastFilter.kind, null), [applyFilter, lastFilter]);

	// Back undoes the search before it leaves the app. Not while typing: the popup closes itself.
	const leaveResults = useCallback(() => {
		forceFocus(startId);
		setCriteria({...NOTHING, number: nextNumber()});
		setSort('relevance');
	}, [startId]);
	// Try again goes away with the focus.
	const tryAgain = useCallback(() => {
		forceFocus(startId);
		visit?.waitForContent(startId);
		retry();
	}, [startId, visit, retry]);
	useWebOSKeys({onBack: search && !isTyping && !openFilter && !openedDetail ? leaveResults : undefined});

	const gridRef = useRef<PhotoGridHandle>(null);
	const startSlideshow = useCallback(() => gridRef.current?.startSlideshow(), []);
	const hasPictures = useMemo(() => assets.some(({type}) => type === 'IMAGE'), [assets]);
	const sorts = useMemo(() => [{value: 'relevance' as const, label: t('searchSortRelevance')}, {value: 'date' as const, label: t('searchSortDate')}], [t]);
	const problem = search?.text ? textSearchProblem(error) : null;
	const count = assets.length;

	return (
		<div className={css.page}>
			<div className={css.header}>
				<h1 className={css.title}>{t('menuSearch')}</h1>
				{canSearchByText ? (
					<SearchField
						value={text}
						onChange={describe}
						onTypingChange={setIsTyping}
						placeholder={t('searchDescribe')}
						spotlightId={FIELD_ID}
						popupTitle={t('searchDescribe')}
						popupHint={t('searchDescribeHint')}
						isLarge
						leftTarget={`#${NAVIGATION_RAIL_ID}`}
					/>
				) : (
					<div className={css.notice}>{t('searchTextOff')}</div>
				)}
				{text && (
					<div className={css.sort}>
						<OptionPills ariaLabel={t('searchSort')} options={sorts} value={sort} onChange={setSort} />
					</div>
				)}
			</div>
			<div className={css.filters}>
				{FILTER_KINDS.map((kind) => (
					<FilterChip key={kind} kind={kind} filter={filters.find((filter) => filter.kind === kind)} isOpen={openFilter?.kind === kind} onPress={pressChip} />
				))}
				{count > 0 && (
					<div className={css.summary}>
						{hasPictures && <SlideshowButton isSmall onClick={startSlideshow} />}
						<div className={css.count}>{data?.hasMore ? t('resultCountFirst', {count}) : t('resultCount', {count})}</div>
					</div>
				)}
			</div>
			{search ? (
				<div className={css.results}>
					<QueryStateView
						isLoading={isLoading}
						error={error}
						isEmpty={!count}
						onRetry={tryAgain}
						loadingText={t('searchLoading')}
						errorText={problem ? t(problem === 'off' ? 'searchTextOff' : 'searchTextFailed') : undefined}
						emptyText={
							<div className={css.empty}>
								<div>{t('searchNoResults')}</div>
								{lastFilter && (
									<Button size="small" onClick={removeLastFilter} spotlightId={REMOVE_FILTER_ID}>
										{t('searchRemoveFilter', {filter: filterLabel(lastFilter, t)})}
									</Button>
								)}
							</div>
						}
						isWholePage={false}
					>
						<ResultsContainer key={resultsId} spotlightId={resultsId} className={css.photos}>
							<PhotoGrid ref={gridRef} groups={groups} contentWidth={contentWidth} />
						</ResultsContainer>
					</QueryStateView>
				</div>
			) : (
				<SearchHome openedDetail={openedDetail} onOpenDetail={onOpenDetail} onChooseIdea={canSearchByText ? chooseIdea : undefined} startSpotlightId={startId} />
			)}
			{openFilter && (
				<FilterPanel
					kind={openFilter.kind}
					chosen={filters.find(({kind}) => kind === openFilter.kind)}
					left={openFilter.left}
					onChoose={applyFilter}
					onClose={closeFilter}
				/>
			)}
		</div>
	);
};

export default SearchPanel;
