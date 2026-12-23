import React, {useCallback} from 'react';
import {SpottableDiv} from '../../utils/spotlight';
import type {Person} from '../../domain/types';
import {Face} from '../Face/Face';
import css from './PersonCard.module.less';

interface PersonCardProps {
	person: Person;
	spotlightId: string;
	onSelect: (person: Person) => void;
	className?: string;
}

/** A face, with the name below for those who have one. */
export const PersonCard: React.FC<PersonCardProps> = React.memo(({person, spotlightId, onSelect, className}) => {
	const handleClick = useCallback(() => onSelect(person), [person, onSelect]);
	return (
		<SpottableDiv
			className={className ? `${css.card} ${className}` : css.card}
			role="button"
			onClick={handleClick}
			spotlightId={spotlightId}
		>
			<div className={css.face}>
				<Face personId={person.id} />
			</div>
			{person.name && <div className={css.name}>{person.name}</div>}
		</SpottableDiv>
	);
});

PersonCard.displayName = 'PersonCard';
