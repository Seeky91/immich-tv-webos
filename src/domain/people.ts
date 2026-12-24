import type {Person} from './types';

/** Those with a name, or everyone as long as nobody has one. */
export function namedOrAll(people: Person[]): Person[] {
	const named = people.filter(({name}) => name);
	return named.length ? named : people;
}
