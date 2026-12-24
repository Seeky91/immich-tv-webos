import React, {useCallback} from 'react';
import {ErrorRetry} from '../../components/ErrorRetry';
import {Glyph} from '../../components/Glyph/Glyph';
import {PeopleRow} from '../../components/PeopleRow/PeopleRow';
import {useFocusOnReturn} from '../../hooks/useFocusOnReturn';
import {useFocusOnVisit} from '../../hooks/useFocusOnVisit';
import {usePeople} from '../../hooks/usePeople';
import {useT, type LabelKey} from '../../i18n';
import type {Person} from '../../domain/types';
import type {DetailView, RoutePanelProps} from '../../types/navigation';
import {isServerDown, presentError} from '../../utils/presentError';
import {SpottableDiv} from '../../utils/spotlight';
import {IDEAS} from './ideas';
import css from './SearchHome.module.less';

const NO_PEOPLE: Person[] = [];

const cardSpotlightId = (detail: DetailView): string => (detail.kind === 'person' ? `search-person-${detail.person.id}` : `search-${detail.kind}`);

const IdeaTile: React.FC<{labelKey: LabelKey; onChoose: (description: string) => void}> = ({labelKey, onChoose}) => {
	const t = useT();
	const choose = useCallback(() => onChoose(t(labelKey)), [onChoose, t, labelKey]);
	return (
		<SpottableDiv className={css.idea} role="button" onClick={choose}>
			<span className={css.ideaIcon}>
				<Glyph name="search" size={52} />
			</span>
			<span className={css.ideaLabel}>{t(labelKey)}</span>
		</SpottableDiv>
	);
};

interface SearchHomeProps extends Pick<RoutePanelProps, 'openedDetail' | 'onOpenDetail'> {
	/** None where the server does not look for photos from a description. */
	onChooseIdea: ((description: string) => void) | undefined;
	/** Where the page starts: it has the focus once a failure is over. */
	startSpotlightId: string;
}

/** What to look for, for those who would rather not type. */
export const SearchHome: React.FC<SearchHomeProps> = ({openedDetail, onOpenDetail, onChooseIdea, startSpotlightId}) => {
	const t = useT();
	const {data: people = NO_PEOPLE, isLoading, error, retry} = usePeople();
	// Nothing is said of a key that can't list people: the user can do nothing about it here.
	const failure = isServerDown(error) ? error : null;
	useFocusOnReturn(openedDetail && cardSpotlightId(openedDetail), String);
	useFocusOnVisit(!isLoading && !failure, startSpotlightId);
	return (
		<div className={css.home}>
			{!!failure && (
				<div className={css.failure}>
					<ErrorRetry message={presentError(failure)} onRetry={retry} />
				</div>
			)}
			{(isLoading || people.length > 0) && (
				<section>
					<h2 className={css.heading}>{t('people')}</h2>
					<PeopleRow people={people} onOpenDetail={onOpenDetail} spotlightIdFor={cardSpotlightId} />
				</section>
			)}
			{onChooseIdea && (
				<section>
					<h2 className={css.heading}>{t('searchIdeas')}</h2>
					<div className={css.ideas}>
						{IDEAS.map((labelKey) => (
							<IdeaTile key={labelKey} labelKey={labelKey} onChoose={onChooseIdea} />
						))}
					</div>
				</section>
			)}
		</div>
	);
};

SearchHome.displayName = 'SearchHome';
