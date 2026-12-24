import React, {useCallback, useMemo, useState} from 'react';
import {PeopleRibbon, personSpotlightId} from '../components/PeopleRibbon/PeopleRibbon';
import {PhotoGrid} from '../components/PhotoGrid';
import {QueryStateView} from '../components/QueryStateView';
import {SearchField} from '../components/SearchField/SearchField';
import {useFocusOnReturn} from '../hooks/useFocusOnReturn';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {usePeople} from '../hooks/usePeople';
import {useSearch} from '../hooks/useSearch';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import type {SearchQuery} from '../hooks/useSearch';
import type {Person} from '../domain/types';
import {useT} from '../i18n';
import {isServerDown} from '../utils/presentError';
import {createSpotlightContainer, forceFocus} from '../utils/spotlight';
import type {RoutePanelProps} from '../types/navigation';
import css from './SearchPanel.module.less';

const Container = createSpotlightContainer({enterTo: 'default-element'});
const SEARCH_FIELD_SPOTLIGHT_ID = 'search-field';

const PEOPLE_SHOWN = 50;
const NO_PEOPLE: Person[] = [];

const SearchPanel: React.FC<RoutePanelProps> = ({contentWidth, openedDetail, onOpenDetail}) => {
	const t = useT();
	const [textQuery, setTextQuery] = useState<SearchQuery | null>(null);
	const [inputValue, setInputValue] = useState('');
	const [isTyping, setIsTyping] = useState(false);

	const {data: everyone = NO_PEOPLE, isLoading: isPeopleLoading, error: peopleError, retry: retryPeople} = usePeople();
	const people = useMemo(() => everyone.slice(0, PEOPLE_SHOWN), [everyone]);
	const {groups, isLoading: isSearchLoading, error: searchError, refetch: refetchSearch} = useSearch(textQuery);

	const handleTextSearch = useCallback((text: string) => {
		setInputValue(text);
		setTextQuery(text ? {type: 'smart', value: text} : null);
	}, []);

	const openPerson = useCallback((person: Person) => onOpenDetail({kind: 'person', person}), [onOpenDetail]);
	useFocusOnReturn(openedDetail?.kind === 'person' ? openedDetail.person.id : null, personSpotlightId);

	// An empty ribbon goes without saying when the account has no people, or a key that can't list them.
	const error = textQuery ? searchError : isServerDown(peopleError) ? peopleError : null;
	useFocusOnVisit(true);
	// Again after a failure, once there is an answer: it may be another one.
	useFocusOnVisit(!error && !isPeopleLoading && !isSearchLoading);
	const retry = useCallback(() => {
		if (textQuery) void refetchSearch();
		if (peopleError) retryPeople();
	}, [textQuery, refetchSearch, peopleError, retryPeople]);

	// The focused photo unmounts with the results: move focus first.
	const leaveResults = useCallback(() => {
		forceFocus(SEARCH_FIELD_SPOTLIGHT_ID);
		setTextQuery(null);
		setInputValue('');
	}, []);
	// Back undoes the search before it leaves the app. Not while typing: the popup closes itself.
	useWebOSKeys({onBack: textQuery && !isTyping && !openedDetail ? leaveResults : undefined});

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
					onSelectPerson={openPerson}
					isLoading={isPeopleLoading}
				/>
			</div>
			<div className={css.results}>
				<QueryStateView
					isLoading={isSearchLoading}
					error={error}
					isEmpty={!textQuery || groups.length === 0}
					onRetry={retry}
					loadingText={t('searchLoading')}
					emptyText={t(!textQuery ? 'searchStart' : 'searchNoResults')}
					isWholePage={false}
				>
					<PhotoGrid groups={groups} contentWidth={contentWidth} />
				</QueryStateView>
			</div>
		</Container>
	);
};

export default SearchPanel;
