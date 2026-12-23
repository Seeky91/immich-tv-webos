import React, {useCallback} from 'react';
import Scroller from '@enact/sandstone/Scroller';
import ri from '@enact/ui/resolution';
import {SpottableDiv} from '../../utils/spotlight';
import {useT} from '../../i18n';
import type {Person} from '../../domain/types';
import {Face} from '../Face/Face';
import css from './PeopleRibbon.module.less';

export const personSpotlightId = (personId: string): string => `person-${personId}`;

interface PeopleRibbonProps {
	people: Person[];
	onSelectPerson: (person: Person) => void;
	isLoading: boolean;
}

interface PersonItemProps {
	person: Person;
	onSelect: (person: Person) => void;
}

const PersonItem: React.FC<PersonItemProps> = ({person, onSelect}) => {
	const t = useT();
	const handleClick = useCallback(() => onSelect(person), [person, onSelect]);
	return (
		<SpottableDiv className={css.personItem} onClick={handleClick} spotlightId={personSpotlightId(person.id)}>
			<div className={css.face}>
				<Face personId={person.id} />
			</div>
			<span className={css.name}>{person.name || t('personUnnamed')}</span>
		</SpottableDiv>
	);
};

export const PeopleRibbon: React.FC<PeopleRibbonProps> = React.memo(({people, onSelectPerson, isLoading}) => {
	if (isLoading || people.length === 0) return null;

	return (
		<div className={css.ribbonWrapper}>
			<Scroller direction="horizontal" scrollMode="native" horizontalScrollbar="hidden" style={{height: ri.scale(264)}}>
				<div className={css.ribbon} style={{paddingLeft: ri.scale(16)}}>
					{people.map((person) => (
						<PersonItem key={person.id} person={person} onSelect={onSelectPerson} />
					))}
				</div>
			</Scroller>
		</div>
	);
});

PeopleRibbon.displayName = 'PeopleRibbon';
