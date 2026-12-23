import type {Person} from '../../domain/types';
import {layoutPeople, namedFirst, neighbour, rowIndexOf} from './peopleRows';

const METRICS = {top: 100, namedPitch: 20, unnamedPitch: 10, unnamedHeading: 50};
const crowd = (named: number, unnamed: number): Person[] => Array.from({length: named + unnamed}, (_, i) => ({id: `p${i}`, name: i < named ? `Person ${i}` : ''}));

test('those with a name come first, in the order of the server', () => {
	const people = [{id: 'a', name: ''}, {id: 'b', name: 'Bo'}, {id: 'c', name: ''}, {id: 'd', name: 'Al'}];
	expect(namedFirst(people).map(({id}) => id)).toEqual(['b', 'd', 'a', 'c']);
});

test('rows of nine, and a heading before those without a name, who begin a row', () => {
	const {rows, unnamedTop, height} = layoutPeople(crowd(11, 10), METRICS);
	expect(rows).toEqual([
		{start: 0, end: 9, top: 100, height: 20},
		{start: 9, end: 11, top: 120, height: 20},
		{start: 11, end: 20, top: 190, height: 10},
		{start: 20, end: 21, top: 200, height: 10},
	]);
	expect(unnamedTop).toBe(140);
	expect(height).toBe(210);
	expect(rowIndexOf(rows, 10)).toBe(1);
	expect(rowIndexOf(rows, 11)).toBe(2);
});

test('no heading when everyone has a name, nor rows when no one has', () => {
	expect(layoutPeople(crowd(3, 0), METRICS)).toMatchObject({unnamedTop: null, height: 120});
	expect(layoutPeople(crowd(0, 3), METRICS)).toMatchObject({unnamedTop: 100, rows: [{start: 0, end: 3, top: 150}]});
});

test('the arrows keep to the column, and enter a shorter row by its end', () => {
	const {rows} = layoutPeople(crowd(11, 10), METRICS);
	expect(neighbour(rows, 1, 'down')).toBe(10);
	expect(neighbour(rows, 5, 'down')).toBe(10);
	expect(neighbour(rows, 10, 'down')).toBe(12);
	expect(neighbour(rows, 14, 'up')).toBe(10);
	expect(neighbour(rows, 8, 'right')).toBeNull();
	expect(neighbour(rows, 10, 'right')).toBeNull();
	expect(neighbour(rows, 9, 'left')).toBeNull();
	expect(neighbour(rows, 2, 'up')).toBeNull();
	expect(neighbour(rows, 20, 'down')).toBeNull();
});
