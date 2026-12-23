import React, {useCallback, useState} from 'react';
import Scroller from '@enact/sandstone/Scroller';
import ri from '@enact/ui/resolution';
import {SpottableDiv} from '../../utils/spotlight';
import {useRepository} from '../../domain/RepositoryContext';
import {useT} from '../../i18n';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {Person} from '../../domain/types';
import css from './PeopleRibbon.module.less';

export const personSpotlightId = (personId: string): string => `person-${personId}`;

interface PeopleRibbonProps {
	people: Person[];
	selectedPersonId: string | null;
	onSelectPerson: (personId: string) => void;
	isLoading: boolean;
}

interface PersonItemProps {
	person: Person;
	repository: PhotoRepository;
	isSelected: boolean;
	onSelect: (personId: string) => void;
}

const PersonItem: React.FC<PersonItemProps> = ({person, repository, isSelected, onSelect}) => {
	const t = useT();
	const handleClick = useCallback(() => onSelect(person.id), [person.id, onSelect]);
	// Immich v4 sends Cross-Origin-Resource-Policy: same-origin with faces, which blocks a plain
	// <img> from Chrome 73 on. A CORS request is exempt, and allowed wherever the API calls are.
	const [attempt, setAttempt] = useState<'plain' | 'cors' | 'unavailable'>('plain');
	const handleError = useCallback(() => setAttempt((current) => (current === 'plain' ? 'cors' : 'unavailable')), []);
	return (
		<SpottableDiv
			className={`${css.personItem}${isSelected ? ` ${css.selected}` : ''}`}
			onClick={handleClick}
			spotlightId={personSpotlightId(person.id)}
		>
			{attempt === 'unavailable' ? (
				<div className={css.face} />
			) : (
				<img
					key={attempt}
					crossOrigin={attempt === 'cors' ? 'anonymous' : undefined}
					src={repository.faceUrl(person.id)}
					className={css.face}
					alt=""
					onError={handleError}
				/>
			)}
			<span className={css.name}>{person.name || t('personUnnamed')}</span>
		</SpottableDiv>
	);
};

export const PeopleRibbon: React.FC<PeopleRibbonProps> = React.memo(({people, selectedPersonId, onSelectPerson, isLoading}) => {
	const repository = useRepository();
	if (isLoading || people.length === 0) return null;

	return (
		<div className={css.ribbonWrapper}>
			<Scroller direction="horizontal" scrollMode="native" horizontalScrollbar="hidden" style={{height: ri.scale(264)}}>
				<div className={css.ribbon} style={{paddingLeft: ri.scale(16)}}>
					{people.map((person) => (
						<PersonItem
							key={person.id}
							person={person}
							repository={repository}
							isSelected={person.id === selectedPersonId}
							onSelect={onSelectPerson}
						/>
					))}
				</div>
			</Scroller>
		</div>
	);
});

PeopleRibbon.displayName = 'PeopleRibbon';
