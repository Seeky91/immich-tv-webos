import React, {useCallback, useMemo} from 'react';
import {namedOrAll} from '../../domain/people';
import type {Person} from '../../domain/types';
import {useT} from '../../i18n';
import type {DetailView} from '../../types/navigation';
import {SpottableDiv} from '../../utils/spotlight';
import {Glyph} from '../Glyph/Glyph';
import {PersonCard} from '../PersonCard/PersonCard';
import css from './PeopleRow.module.less';

const PEOPLE_SHOWN = 8;

type PeopleDetail = Extract<DetailView, {kind: 'person' | 'people'}>;

interface PeopleRowProps {
	people: Person[];
	onOpenDetail: (detail: PeopleDetail) => void;
	/** The id of what opens a page, which gets the focus back from it. */
	spotlightIdFor: (detail: PeopleDetail) => string;
}

/** The first people, across the page, then the way to everyone. Its height is the same while there is nobody yet. */
export const PeopleRow: React.FC<PeopleRowProps> = ({people, onOpenDetail, spotlightIdFor}) => {
	const t = useT();
	const shown = useMemo(() => namedOrAll(people).slice(0, PEOPLE_SHOWN), [people]);
	const openPerson = useCallback((person: Person) => onOpenDetail({kind: 'person', person}), [onOpenDetail]);
	const openPeople = useCallback(() => onOpenDetail({kind: 'people'}), [onOpenDetail]);
	return (
		<div className={css.people}>
			{shown.map((person) => (
				<PersonCard key={person.id} person={person} spotlightId={spotlightIdFor({kind: 'person', person})} onSelect={openPerson} className={css.person} />
			))}
			{people.length > 0 && (
				<SpottableDiv className={css.allPeople} role="button" onClick={openPeople} spotlightId={spotlightIdFor({kind: 'people'})}>
					<div className={css.allPeopleDisc}>
						<Glyph name="arrowsmallright" size={144} />
					</div>
					<div className={css.allPeopleLabel}>{t('seeAll')}</div>
				</SpottableDiv>
			)}
		</div>
	);
};

PeopleRow.displayName = 'PeopleRow';
