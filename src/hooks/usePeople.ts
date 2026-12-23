import {useQueryClient} from '@tanstack/react-query';
import {useLiveRepositoryQuery} from './queryConfig';
import type {Person} from '../domain/types';

const FIRST_PEOPLE_KEY = ['people'];

/** The first people of the library, those with a name before the others. */
export const usePeople = () => useLiveRepositoryQuery(FIRST_PEOPLE_KEY, (r) => r.getPeople());

/** Everyone. The first ones show while the others are on their way. */
export const useAllPeople = () => {
	const queryClient = useQueryClient();
	return useLiveRepositoryQuery(
		['people', 'all'],
		(r) => r.getPeople({all: true}),
		() => queryClient.getQueryData<Person[]>(FIRST_PEOPLE_KEY)
	);
};
