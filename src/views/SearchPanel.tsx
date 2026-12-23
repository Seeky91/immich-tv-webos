import React, {useCallback, useMemo, useState} from 'react';
import {PeopleRibbon, personSpotlightId} from '../components/PeopleRibbon/PeopleRibbon';
import {PhotoGrid} from '../components/PhotoGrid';
import {QueryStateView} from '../components/QueryStateView';
import {SearchField} from '../components/SearchField/SearchField';
import {usePeople} from '../hooks/usePeople';
import {useSearch} from '../hooks/useSearch';
import {useTimeline} from '../hooks/useTimeline';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import type {SearchQuery} from '../hooks/useSearch';
import type {TimelineScope} from '../domain/types';
import {useT} from '../i18n';
import {isServerDown} from '../utils/presentError';
import {createSpotlightContainer, forceFocus} from '../utils/spotlight';
import type {RoutePanelProps} from '../types/navigation';
import css from './SearchPanel.module.less';

const Container = createSpotlightContainer({enterTo: 'default-element'});
const SEARCH_FIELD_SPOTLIGHT_ID = 'search-field';

type ActiveSearch = SearchQuery | {type: 'person'; value: string};

const PersonResults: React.FC<{personId: string; contentWidth: number}> = ({personId, contentWidth}) => {
	const t = useT();
	const scope = useMemo<TimelineScope>(() => ({kind: 'person', personId}), [personId]);
	const {timeline, isLoading, isError, error, refetch} = useTimeline(scope);
	return (
		<QueryStateView
			isLoading={isLoading}
			error={isError ? error : null}
			isEmpty={timeline.allBuckets.length === 0}
			onRetry={refetch}
			contentSpotlightId={personSpotlightId(personId)}
			loadingText={t('searchLoading')}
			emptyText={t('searchNoResults')}
		>
			<PhotoGrid timeline={timeline} contentWidth={contentWidth} />
		</QueryStateView>
	);
};

const SearchPanel: React.FC<RoutePanelProps> = ({contentWidth}) => {
	const t = useT();
	const [activeQuery, setActiveQuery] = useState<ActiveSearch | null>(null);
	const [inputValue, setInputValue] = useState('');
	const [isTyping, setIsTyping] = useState(false);

	const {data: people = [], isLoading: isPeopleLoading, error: peopleError, refetch: refetchPeople} = usePeople();
	const textQuery = activeQuery?.type === 'person' ? null : activeQuery;
	const {groups, isLoading: isSearchLoading, error: searchError, refetch: refetchSearch} = useSearch(textQuery);

	const handleTextSearch = useCallback((text: string) => {
		setInputValue(text);
		// Emptying the box ends a text search; it leaves a person's photos on screen.
		setActiveQuery((current) => (text ? {type: 'smart', value: text} : current?.type === 'person' ? current : null));
	}, []);

	const handlePersonSearch = useCallback((personId: string) => {
		setActiveQuery({type: 'person', value: personId});
		setInputValue('');
	}, []);

	// An empty ribbon goes without saying when the account has no people, or a key that can't list them.
	const error = textQuery ? searchError : isServerDown(peopleError) ? peopleError : null;
	const retry = useCallback(() => {
		if (textQuery) void refetchSearch();
		if (peopleError) void refetchPeople();
	}, [textQuery, refetchSearch, peopleError, refetchPeople]);

	// The focused photo unmounts with the results: move focus first.
	const leaveResults = useCallback(() => {
		forceFocus(activeQuery?.type === 'person' ? personSpotlightId(activeQuery.value) : SEARCH_FIELD_SPOTLIGHT_ID);
		setActiveQuery(null);
		setInputValue('');
	}, [activeQuery]);
	// Back undoes the search before it leaves the app. Not while typing: the popup closes itself.
	useWebOSKeys({onBack: activeQuery && !isTyping ? leaveResults : undefined});

	const selectedPersonId = activeQuery?.type === 'person' ? activeQuery.value : null;

	return (
		<Container className={css.searchPanel}>
			<div className={css.searchBar}>
				<div className={css.inputWrapper}>
					<SearchField
						value={inputValue}
						onChange={handleTextSearch}
						onTypingChange={setIsTyping}
						placeholder={t('searchPhotos')}
						spotlightId={SEARCH_FIELD_SPOTLIGHT_ID}
						popupTitle={t('searchPhotos')}
						popupHint={t('searchPhotosHint')}
					/>
				</div>
				<PeopleRibbon
					people={people}
					selectedPersonId={selectedPersonId}
					onSelectPerson={handlePersonSearch}
					isLoading={isPeopleLoading}
				/>
			</div>
			<div className={css.results}>
				{selectedPersonId ? (
					<PersonResults key={selectedPersonId} personId={selectedPersonId} contentWidth={contentWidth} />
				) : (
					<QueryStateView
						isLoading={isSearchLoading}
						error={error}
						isEmpty={!textQuery || groups.length === 0}
						onRetry={retry}
						contentSpotlightId={isPeopleLoading ? undefined : SEARCH_FIELD_SPOTLIGHT_ID}
						loadingText={t('searchLoading')}
						emptyText={t(!textQuery ? 'searchStart' : 'searchNoResults')}
					>
						<PhotoGrid groups={groups} contentWidth={contentWidth} />
					</QueryStateView>
				)}
			</div>
		</Container>
	);
};

export default SearchPanel;
