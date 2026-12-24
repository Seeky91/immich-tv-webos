import React, {useMemo} from 'react';
import {Face} from '../components/Face/Face';
import {TimelinePage} from '../components/TimelinePage';
import type {Person, TimelineScope} from '../domain/types';
import {useT} from '../i18n';
import type {PageProps} from '../types/navigation';

/** The photos of a person. */
const PersonPage: React.FC<PageProps & {person: Person}> = ({person, ...page}) => {
	const t = useT();
	const scope = useMemo<TimelineScope>(() => ({kind: 'person', personId: person.id}), [person.id]);
	return <TimelinePage {...page} scope={scope} title={person.name || t('personUnnamed')} portrait={<Face personId={person.id} />} hasYears empty={t('personEmpty')} />;
};

export default PersonPage;
