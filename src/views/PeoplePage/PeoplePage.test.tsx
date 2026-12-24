import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {APIError} from '../../api/client';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {Person} from '../../domain/types';
import {SCREEN, simulateScreen} from '../../testing/simulatedScreen';
import {Page} from '../Page';
import PeoplePage from './PeoplePage';

// Whole journeys, on a machine that may be busy.
jest.setTimeout(30 * 1000);

const crowd = (named: number, unnamed: number): Person[] => Array.from({length: named + unnamed}, (_, i) => ({id: `p${i}`, name: i < named ? `Person ${i}` : ''}));
const KEYS = {ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40};
const onOpenDetail = jest.fn();
const onBack = jest.fn();
let everyone: Person[];
const getPeople = jest.fn();

const settle = async (ms = 100) => {
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 5));
};
const press = async (key: keyof typeof KEYS, times = 1) => {
	for (let i = 0; i < times; i++) {
		fireEvent.keyDown(document.activeElement!, {key, keyCode: KEYS[key]});
		await act(() => jest.advanceTimersByTimeAsync(20));
	}
};
const comeBack = async () => {
	act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
	await settle();
};
const focused = () => document.activeElement!.getAttribute('data-spotlight-id');
const mounted = () => Array.from(document.querySelectorAll('[data-spotlight-id^="people-p"]')).map((card) => Number(card.getAttribute('data-spotlight-id')!.slice(8)));
const scroller = () => document.querySelector<HTMLElement>('.scroller')!;

/** `known`: those Explore already shows, as the first ones of the list. */
async function open(people: Person[], known?: Person[]) {
	everyone = people;
	const queryClient = new QueryClient();
	if (known) queryClient.setQueryData(['people'], known);
	const view = render(
		<QueryClientProvider client={queryClient}>
			<RepositoryProvider repository={{getPeople, faceUrl: (id: string) => `/face/${id}`} as unknown as PhotoRepository}>
				<Page spotlightId="page-0" isOnTop>
					<PeoplePage contentWidth={1700} onBack={onBack} onOpenDetail={onOpenDetail} />
				</Page>
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle();
	return view;
}

beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	getPeople.mockImplementation(async () => everyone);
	simulateScreen();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

test('asks for everyone, those with a name first, and gives the focus to the first', async () => {
	await open([...crowd(0, 2), {id: 'p7', name: 'Zoe'}]);
	expect(getPeople).toHaveBeenCalledWith(expect.objectContaining({all: true}));
	expect(mounted()).toEqual([7, 0, 1]);
	expect(focused()).toBe('people-p7');
	expect(screen.getByText('No name')).toBeTruthy();
	fireEvent.click(document.activeElement!);
	expect(onOpenDetail).toHaveBeenCalledWith({kind: 'person', person: {id: 'p7', name: 'Zoe'}});
});

test('mounts the rows around the screen only, however far the arrows go', async () => {
	await open(crowd(19, 600));
	const most = mounted().length;
	expect(most).toBeLessThan(100);
	await press('ArrowRight', 3);
	await press('ArrowDown', 12);
	// 3 rows of people with a name, the last of which has only one, then 9 of the others from its column.
	expect(focused()).toBe(`people-p${19 + 9 * 9}`);
	expect(scroller().scrollTop).toBeGreaterThan(0);
	expect(mounted().length).toBeLessThan(130);
	expect(mounted()).not.toContain(0);
	await press('ArrowUp', 12);
	expect(focused()).toBe('people-p0');
	expect(scroller().scrollTop).toBe(0);
});

test('the person in focus stays mounted when the pointer scrolls the page away', async () => {
	await open(crowd(1000, 0));
	act(() => { scroller().scrollTop = 20 * SCREEN.height; });
	await settle();
	expect(mounted()).toContain(0);
	expect(focused()).toBe('people-p0');
	expect(mounted()).toContain(9 * Math.round((20 * SCREEN.height) / 444));
});

test('the page does not move under the pointer, neither when it comes over a row that sticks out nor when the list changes', async () => {
	await open(crowd(100, 0));
	Spotlight.setPointerMode(true);
	act(() => screen.getByText('Person 20').closest<HTMLElement>('.spottable')!.focus());
	expect(focused()).toBe('people-p20');
	expect(scroller().scrollTop).toBe(0);
	everyone = everyone.slice(1);
	await comeBack();
	expect(focused()).toBe('people-p20');
	expect(scroller().scrollTop).toBe(0);

	// The first arrow, which Spotlight has not seen yet.
	await press('ArrowRight');
	expect(focused()).toBe('people-p21');
	expect(scroller().scrollTop).toBeGreaterThan(0);
});

test('Up from the first row leads to the arrow, and Right stops at the end of a row', async () => {
	await open(crowd(12, 0));
	await press('ArrowRight', 10);
	expect(focused()).toBe('people-p8');
	await press('ArrowUp');
	expect(focused()).toMatch(/^people-back/);
});

test('people who come, go and get a name while the page is open: the focus stays on its person, or goes to who takes the place', async () => {
	await open(crowd(3, 20));
	await press('ArrowDown');
	expect(focused()).toBe('people-p3');
	everyone = everyone.map((person) => (person.id === 'p3' ? {id: 'p3', name: 'Zoe'} : person));
	await comeBack();
	expect(focused()).toBe('people-p3');
	expect(screen.getByText('Zoe').closest('[data-spotlight-id]')).toBe(document.activeElement);

	everyone = everyone.filter(({id}) => id !== 'p3');
	await comeBack();
	expect(focused()).toBe('people-p4');
});

test('says that there is no one, or that the server is down, without losing the focus', async () => {
	await open([]);
	expect(screen.getByText('No people found. Immich finds them in your photos.')).toBeTruthy();

	getPeople.mockRejectedValue(new APIError('Bad gateway', 502));
	jest.spyOn(console, 'error').mockImplementation(() => {});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={{getPeople} as unknown as PhotoRepository}>
				<Page spotlightId="page-1" isOnTop>
					<PeoplePage contentWidth={1700} onBack={onBack} onOpenDetail={onOpenDetail} />
				</Page>
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle(10000);
	expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Try again'}));
});

test('the reading of a long list stops with the page, and starts again with it', async () => {
	getPeople.mockReturnValue(new Promise(() => {}));
	const {unmount} = await open([], crowd(9, 0));
	const {signal} = getPeople.mock.calls[0]![0];
	expect(signal.aborted).toBe(false);
	unmount();
	expect(signal.aborted).toBe(true);
	await open([], crowd(9, 0));
	expect(getPeople).toHaveBeenCalledTimes(2);
});

test.each([[500, 'at once', 0], [501, 'after a while only', 5]])('coming back, %i people are read again %s', async (count, _, minutes) => {
	await open(crowd(count, 0));
	await settle(1000);
	getPeople.mockClear();
	await comeBack();
	expect(getPeople).toHaveBeenCalledTimes(minutes ? 0 : 1);
	await settle(minutes * 60 * 1000);
	await comeBack();
	expect(getPeople).toHaveBeenCalled();
});

test('the rest of a long list does not come: those already there stay, and Try again, under them, gets it', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	getPeople.mockRejectedValue(new APIError('Bad gateway', 502));
	const known = crowd(18, 9);
	await open([], known);
	expect(focused()).toBe('people-p0');
	await settle(10000);
	expect(mounted()).toHaveLength(27);
	expect(focused()).toBe('people-p0');

	await press('ArrowDown', 2);
	expect(focused()).toBe('people-p18');
	const button = () => screen.getByRole('button', {name: 'Try again'});
	act(() => button().focus());
	fireEvent.click(button());
	await settle();
	expect(screen.queryByText('Try again')).toBeNull();
	expect(focused()).toBe('people-p18');
	expect(mounted()).toHaveLength(27);

	await settle(10000);
	expect(button()).toBeTruthy();
	getPeople.mockResolvedValue([...known, {id: 'p27', name: ''}]);
	fireEvent.click(button());
	await settle();
	expect(mounted()).toHaveLength(28);
	expect(screen.queryByText('Try again')).toBeNull();
	expect(focused()).toBe('people-p18');
});
