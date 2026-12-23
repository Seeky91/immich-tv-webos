import type {Person} from '../../domain/types';

export const PEOPLE_PER_ROW = 9;

/** Lengths of the page, all in the same unit. */
export interface PeopleMetrics {
	/** Top of the first row. */
	top: number;
	/** From one row to the next, with a name below the faces and without. */
	namedPitch: number;
	unnamedPitch: number;
	/** Height of what comes between the people with a name and the others. */
	unnamedHeading: number;
}

/** People [start, end) of the list, side by side. */
export interface PeopleRow {
	start: number;
	end: number;
	top: number;
	height: number;
}

export interface PeopleLayout {
	rows: PeopleRow[];
	/** Where the people without a name begin, heading included. Null: everyone has one. */
	unnamedTop: number | null;
	height: number;
}

/** Those with a name first, each in the order they came in. */
export const namedFirst = (people: Person[]): Person[] => [...people.filter(({name}) => name), ...people.filter(({name}) => !name)];

/** Sets out people sorted by `namedFirst`. */
export function layoutPeople(people: Person[], metrics: PeopleMetrics): PeopleLayout {
	const firstUnnamed = people.findIndex(({name}) => !name);
	const namedCount = firstUnnamed < 0 ? people.length : firstUnnamed;
	const rows: PeopleRow[] = [];
	let {top} = metrics;
	const addRows = (from: number, to: number, height: number) => {
		for (let start = from; start < to; start += PEOPLE_PER_ROW) {
			rows.push({start, end: Math.min(start + PEOPLE_PER_ROW, to), top, height});
			top += height;
		}
	};
	addRows(0, namedCount, metrics.namedPitch);
	const unnamedTop = namedCount < people.length ? top : null;
	if (unnamedTop !== null) {
		top += metrics.unnamedHeading;
		addRows(namedCount, people.length, metrics.unnamedPitch);
	}
	return {rows, unnamedTop, height: top};
}

export const rowIndexOf = (rows: PeopleRow[], person: number): number => rows.findIndex(({end}) => person < end);

/** Who is next in a direction; null at the edge of the page. A shorter row is entered by its end. */
export function neighbour(rows: PeopleRow[], person: number, direction: 'left' | 'right' | 'up' | 'down'): number | null {
	const at = rowIndexOf(rows, person);
	const row = rows[at];
	if (!row) return null;
	if (direction === 'left') return person > row.start ? person - 1 : null;
	if (direction === 'right') return person + 1 < row.end ? person + 1 : null;
	const next = rows[direction === 'down' ? at + 1 : at - 1];
	return next ? Math.min(next.start + person - row.start, next.end - 1) : null;
}
