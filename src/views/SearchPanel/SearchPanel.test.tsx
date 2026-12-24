import React, {useState} from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import {APIError} from '../../api/client';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import type {Person, PhotoSearch, Place, SearchResults, TimelineAsset} from '../../domain/types';
import {setLanguagePreference} from '../../i18n';
import {simulateScreen} from '../../testing/simulatedScreen';
import type {DetailView} from '../../types/navigation';
import {Page} from '../Page';
import SearchPanel from './SearchPanel';

// The whole page, with the real grid. Only the server, the TV's keyboard and the page geometry are simulated.
jest.setTimeout(30 * 1000);

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
let mockTyped = '';
jest.mock('@enact/sandstone/Input', () => ({
	InputPopup: ({open, value, title, subtitle, onComplete, onClose}: any) => {
		const {default: mockSpotlight} = jest.requireActual('@enact/spotlight');
		// Like the real one, it takes the focus, closes at once and gives it back to the field.
		const {useEffect, useRef} = jest.requireActual('react');
		const button = useRef(null);
		const wasOpen = useRef(false);
		useEffect(() => {
			if (open && !wasOpen.current) button.current.focus();
			if (wasOpen.current && !open) mockSpotlight.focus('search-field');
			wasOpen.current = open;
		});
		if (!open) return null;
		const complete = () => {
			onComplete({value: mockTyped});
			onClose();
		};
		return <div role="region" aria-label={title} data-value={value}>{subtitle}<button ref={button} onClick={complete}>validate</button></div>;
	},
}));

const TWO_MINUTES = 2 * 60 * 1000;
const KEYS = {GoBack: 461, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40};
const photo = (id: string, day = '2026-03-01', extra: Partial<TimelineAsset> = {}): TimelineAsset => ({id, type: 'IMAGE', ratio: 1.5, localDateTime: `${day}T12:00:00.000Z`, durationSeconds: null, ...extra});
const place = (city: string, country: string | null): Place => ({city, country, thumbnailAssetId: city, photoDate: '2026-03-01'});
const ZOE = {id: 'zoe', name: 'Zoe'};

let server: {
	photos: TimelineAsset[];
	hasMore: boolean;
	people: Person[];
	places: Place[];
	months: string[];
	knowsText: boolean;
	failure: APIError | null;
};
const search = jest.fn();
let onOpenDetail: jest.Mock;

const settle = async (ms = 100) => {
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 5));
};
const press = async (key: keyof typeof KEYS, times = 1) => {
	for (let i = 0; i < times; i++) {
		fireEvent.keyDown(document.activeElement!, {key, keyCode: KEYS[key]});
		fireEvent.keyUp(document.activeElement!, {key, keyCode: KEYS[key]});
		await settle();
	}
};
const spottable = (text: string | RegExp) => screen.getAllByText(text)[0]!.closest<HTMLElement>(`.${spottableClass}`)!;
const choose = async (target: string | HTMLElement) => {
	const element = typeof target === 'string' ? spottable(target) : target;
	act(() => void Spotlight.focus(element as never));
	fireEvent.click(element);
	await settle();
};
const field = () => document.querySelector<HTMLElement>('[data-spotlight-id="search-field"]')!;
const chip = (kind: string) => document.querySelector<HTMLElement>(`[data-spotlight-id="search-filter-${kind}"]`)!;
const searchFor = async (text: string) => {
	mockTyped = text;
	await choose(field());
	fireEvent.click(screen.getByText('validate'));
	await settle();
};
const focused = () => document.activeElement!.getAttribute('data-asset-id') ?? document.activeElement!.getAttribute('data-spotlight-id') ?? document.activeElement!.textContent;
// Icons are characters of Sandstone's own font.
const textOf = (element: Element) => element.textContent!.replace(/[\u{E0000}-\u{FFFFF}]/gu, '');
const focusedText = () => textOf(document.activeElement!);
const shown = () => Array.from(document.querySelectorAll('[data-asset-id]')).map((card) => card.getAttribute('data-asset-id'));
const headings = () => Array.from(document.querySelectorAll('.dateHeader')).map((heading) => heading.textContent);
const texts = () => document.body.textContent!.replace(/\u00A0/g, ' ');
const dialog = () => screen.queryByRole('dialog');
const options = () => within(dialog()!).getAllByRole('listbox').map((list) => within(list).getAllByRole('option').map(textOf));
const asked = () => search.mock.calls.map(([what]) => what);
const deletePhotos = (...ids: string[]) => { server.photos = server.photos.filter(({id}) => !ids.includes(id)); };

const App: React.FC = () => {
	const [detail, setDetail] = useState<DetailView | null>(null);
	onOpenDetail.mockImplementation(setDetail);
	return (
		<>
			<Page spotlightId="panel" isOnTop={!detail}>
				<SearchPanel contentWidth={1700} openedDetail={detail} onOpenDetail={onOpenDetail} onOpenAccount={() => {}} />
			</Page>
			{detail && <button onClick={() => setDetail(null)}>close the page</button>}
		</>
	);
};

async function openSearch(overrides: Partial<PhotoRepository> = {}) {
	const repository = {
		getPeople: async () => server.people,
		getPlaces: async () => server.places,
		getBuckets: async () => server.months.map((month) => ({timeBucket: `${month}-01`, count: 1})),
		canSearchByText: async () => server.knowsText,
		search,
		thumbnailUrl: () => '',
		previewUrl: () => '',
		faceUrl: () => '',
		...overrides,
	} as unknown as PhotoRepository;
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={repository}>
				<App />
			</RepositoryProvider>
		</QueryClientProvider>
	);
	await settle();
	return view;
}

beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	onOpenDetail = jest.fn();
	server = {
		photos: [photo('b', '2026-03-02'), photo('c', '2026-03-03'), photo('a', '2026-03-02')],
		hasMore: false,
		people: [ZOE, {id: 'max', name: 'Max'}, {id: 'x', name: ''}],
		places: [place('Florence', 'Italy'), place('Lyon', 'France'), place('Rome', 'Italy')],
		months: ['2026-03', '2026-01', '2024-12'],
		knowsText: true,
		failure: null,
	};
	search.mockImplementation(async (): Promise<SearchResults> => {
		if (server.failure) throw server.failure;
		return {assets: server.photos, hasMore: server.hasMore};
	});
	simulateScreen();
	// Of the arrows pressed in another test, on another clock.
	window.dispatchEvent(new Event('blur'));
	jest.spyOn(console, 'error').mockImplementation(() => {});
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	setLanguagePreference('tv');
	jest.restoreAllMocks();
	jest.useRealTimers();
});

describe('before a search', () => {
	test('the field has the focus, above the filters, the first people and ideas', async () => {
		server.people = Array.from({length: 12}, (_, i) => ({id: `p${i}`, name: i < 10 ? `Person ${i}` : ''}));
		await openSearch();
		expect(focused()).toBe('search-field');
		expect(screen.getAllByText(/^Person \d/)).toHaveLength(8);
		for (const text of ['Place', 'Date', 'Type', 'See all', 'Sunset', 'Family meal']) expect(screen.getByText(text)).toBeTruthy();
		expect(screen.queryByText('Best match')).toBeNull();
		expect(search).not.toHaveBeenCalled();
	});

	test('a person opens their page, and has the focus back from it', async () => {
		await openSearch();
		await choose('Max');
		expect(onOpenDetail).toHaveBeenCalledWith({kind: 'person', person: {id: 'max', name: 'Max'}});
		await choose(screen.getByText('close the page'));
		expect(focusedText()).toBe('Max');
		await choose('See all');
		expect(onOpenDetail).toHaveBeenLastCalledWith({kind: 'people'});
		await choose(screen.getByText('close the page'));
		expect(focusedText()).toBe('See all');
	});

	test('an idea shows in the language of the app, and goes to the server in English, picked or typed', async () => {
		setLanguagePreference('fr');
		await openSearch();
		await choose('Coucher de soleil');
		expect(field().textContent).toBe('Coucher de soleil');
		await searchFor('coucher de soleil');
		await searchFor('soleil couchant');
		expect(asked()).toEqual([{text: 'sunset'}, {text: 'sunset'}, {text: 'soleil couchant'}]);
	});

	test('an idea is known however the keyboard writes it', async () => {
		setLanguagePreference('fr');
		await openSearch();
		for (const typed of ['Feu d’artifice', 'feu d\'artifice', ' FEU  D‘ARTIFICE ', 'foret', 'feux']) await searchFor(typed);
		expect(asked().map(({text}) => text)).toEqual(['fireworks', 'fireworks', 'fireworks', 'forest', 'feux']);
		expect(field().textContent).toBe('feux');
	});

	test('says when the server is out of reach, and gives the focus back to the field once it answers', async () => {
		const getPeople = jest.fn().mockRejectedValue(new APIError('Bad gateway', 502));
		await openSearch({getPeople});
		await settle(5000);
		expect(screen.getByText('Server unavailable. Please try again later.')).toBeTruthy();
		expect(screen.getByText('Sunset')).toBeTruthy();
		getPeople.mockResolvedValue([ZOE]);
		await choose('Try again');
		expect(screen.queryByText('Try again')).toBeNull();
		expect(screen.getByText('Zoe')).toBeTruthy();
		expect(focused()).toBe('search-field');
	});

	test('nobody, or a key that may not list people: the rest is there all the same', async () => {
		await openSearch({getPeople: jest.fn().mockRejectedValue(new APIError('Forbidden', 403))});
		await settle(5000);
		expect(screen.queryByText('People')).toBeNull();
		expect(screen.queryByText('Try again')).toBeNull();
		expect(screen.getByText('Sunset')).toBeTruthy();
	});
});

describe('the photos found', () => {
	test('from the closest to the description, without dates, then by day when asked to', async () => {
		await openSearch();
		await searchFor('snow');
		expect(asked()).toEqual([{text: 'snow'}]);
		expect(shown()).toEqual(['b', 'c', 'a']);
		expect(headings()).toEqual([]);
		expect(screen.getByText('3 results')).toBeTruthy();
		expect(focused()).toBe('b');

		server.photos = [photo('b', '2026-03-02', {localDateTime: '2026-03-02T08:00:00.000Z'}), photo('c', '2026-03-03'), photo('a', '2026-03-02')];
		await searchFor('snow');
		await choose(within(screen.getByRole('radiogroup')).getByText('Date'));
		expect(shown()).toEqual(['c', 'a', 'b']);
		expect(headings()).toHaveLength(2);
		// It is the one just pressed that keeps the focus.
		expect(focusedText()).toBe('Date');
		expect(asked()).toHaveLength(2);
	});

	test('from filters alone, by day, with nothing to put in order', async () => {
		await openSearch();
		await choose(chip('type'));
		await choose('Videos');
		expect(asked()).toEqual([{type: 'VIDEO'}]);
		expect(headings()).toHaveLength(2);
		expect(screen.queryByText('Best match')).toBeNull();
	});

	test('are in the order of relevance again once the description is cleared, as after Back', async () => {
		await openSearch();
		for (const clear of [() => choose(screen.getByRole('button', {name: 'Clear'})), () => press('GoBack')]) {
			await searchFor('snow');
			expect(shown()).toEqual(['b', 'c', 'a']);
			await choose('Date');
			expect(shown()).toEqual(['c', 'b', 'a']);
			await clear();
			expect(focused()).toBe('search-field');
		}
	});

	test('are said to be the first ones when the server has more', async () => {
		server.photos = Array.from({length: 1200}, (_, i) => photo(`p${i}`));
		server.hasMore = true;
		await openSearch();
		await searchFor('snow');
		expect(screen.getByText('First 1,200 results')).toBeTruthy();
	});

	test('a photo opens on the whole screen, among the others in the same order, and has the focus back', async () => {
		await openSearch();
		await searchFor('snow');
		await press('ArrowRight');
		expect(focused()).toBe('c');
		fireEvent.click(document.activeElement!);
		await settle();
		expect(document.querySelector('[data-asset-id="c"]')!.closest('[aria-hidden]')).toBeNull();
		await press('ArrowRight');
		await press('GoBack');
		expect(focused()).toBe('a');
		expect(field().textContent).toBe('snow');
		expect(asked()).toHaveLength(1);
	});

	test('no slideshow for videos, which it leaves out', async () => {
		await openSearch();
		await searchFor('snow');
		expect(screen.getByRole('button', {name: 'Slideshow'})).toBeTruthy();
		server.photos = [photo('v', '2026-03-01', {type: 'VIDEO'})];
		await searchFor('rain');
		expect(screen.getByText('1 result')).toBeTruthy();
		expect(screen.queryByRole('button', {name: 'Slideshow'})).toBeNull();
	});

	test('Back leaves them for the start of the page, then the app', async () => {
		await openSearch();
		await searchFor('snow');
		await choose(chip('type'));
		await choose('Photos');
		await press('GoBack');
		expect(shown()).toEqual([]);
		expect(screen.getByText('Describe a photo')).toBeTruthy();
		expect(textOf(chip('type'))).toBe('Type');
		expect(screen.getByText('Sunset')).toBeTruthy();
		expect(focused()).toBe('search-field');
		expect(platformBack).not.toHaveBeenCalled();
		await press('GoBack');
		expect(platformBack).toHaveBeenCalledTimes(1);
	});

	test('Back while typing over them is for the keyboard', async () => {
		await openSearch();
		await searchFor('snow');
		await choose(field());
		expect(screen.getByRole('region', {name: 'Describe a photo'}).getAttribute('data-value')).toBe('snow');
		await press('GoBack');
		expect(shown()).toHaveLength(3);
	});
});

describe('the focus as photos come in', () => {
	const answers: (() => void)[] = [];
	beforeEach(() => {
		answers.length = 0;
		search.mockImplementation(() => new Promise((resolve) => answers.push(() => resolve({assets: server.photos, hasMore: false}))));
	});
	const answer = async (index = 0) => {
		await act(async () => answers[index]!());
		await settle();
	};

	test('waits on the field, then goes to the first photo', async () => {
		await openSearch();
		await choose('Snow');
		expect(screen.getByText('Searching…')).toBeTruthy();
		expect(focused()).toBe('search-field');
		await answer();
		expect(focused()).toBe('b');
	});

	test('typed with the pointer: the first photo has it all the same', async () => {
		await openSearch();
		mockTyped = 'snow';
		fireEvent.click(field());
		Spotlight.setPointerMode(true);
		fireEvent.click(screen.getByText('validate'));
		await answer();
		expect(focused()).toBe('b');
	});

	test('stays where the user has taken it meanwhile', async () => {
		await openSearch();
		await choose('Snow');
		act(() => chip('date').focus());
		await answer();
		expect(shown()).toHaveLength(3);
		expect(focused()).toBe('search-filter-date');
		// Even if it comes back to the field later on.
		act(() => field().focus());
		await settle(TWO_MINUTES);
		await answer(1);
		expect(focused()).toBe('search-field');
	});

	test('stays in the panel of a filter opened meanwhile', async () => {
		await openSearch();
		await choose('Snow');
		await choose(chip('type'));
		expect(focusedText()).toBe('All');
		await answer();
		expect(focusedText()).toBe('All');
		await press('GoBack');
		expect(focused()).toBe('search-filter-type');
	});

	test('clearing the description leaves it on the field, whatever the filters still find', async () => {
		await openSearch();
		await choose(chip('type'));
		await choose('Photos');
		await answer();
		expect(focused()).toBe('c');
		await searchFor('snow');
		await answer(1);
		await choose(screen.getByRole('button', {name: 'Clear'}));
		await answer(2);
		expect(asked()).toEqual([{type: 'IMAGE'}, {type: 'IMAGE', text: 'snow'}, {type: 'IMAGE'}]);
		expect(shown()).toHaveLength(3);
		expect(focused()).toBe('search-field');

		// Even before it had an answer.
		await searchFor('beach');
		await choose(screen.getByRole('button', {name: 'Clear'}));
		await answer(4);
		expect(shown()).toHaveLength(3);
		expect(focused()).toBe('search-field');
	});

	test('a search replaced or left is interrupted, and nothing of it comes in late', async () => {
		const [first, second] = [[photo('first')], [photo('second')]];
		await openSearch();
		await choose('Snow');
		await searchFor('beach');
		expect(search.mock.calls.map(([, signal]) => signal.aborted)).toEqual([true, false]);
		server.photos = second;
		await answer(1);
		// Chromium 53 can't interrupt a request: its answer still comes.
		server.photos = first;
		await answer(0);
		expect(shown()).toEqual(['second']);

		// A check of what is already there stops as well.
		await settle(TWO_MINUTES);
		expect(search.mock.calls[2]![1].aborted).toBe(false);
		await searchFor('cat');
		expect(search.mock.calls[2]![1].aborted).toBe(true);
		await press('GoBack');
		expect(search.mock.calls[3]![1].aborted).toBe(true);
		await answer(3);
		expect(shown()).toEqual([]);
		expect(screen.getByText('Sunset')).toBeTruthy();
		expect(focused()).toBe('search-field');
	});
});

describe('a filter', () => {
	test('opens on what is chosen; arrows go from countries to cities and back; OK keeps the photos of one', async () => {
		await openSearch();
		await choose(chip('place'));
		// Neither shown nor read out, the number of its cities: it would be taken for that of its photos.
		expect(options()).toEqual([['All places', 'France', 'Italy']]);
		expect(within(dialog()!).getAllByRole('option', {name: 'Italy'})).toHaveLength(1);
		expect(focusedText()).toBe('All places');
		await press('ArrowDown', 2);
		expect(options()[1]).toEqual(['Whole country', 'Florence', 'Rome']);
		await press('ArrowRight');
		expect(focusedText()).toBe('Whole country');
		await press('ArrowDown', 2);
		await press('ArrowLeft');
		expect(focusedText()).toBe('Italy');
		await press('ArrowRight');
		await press('ArrowDown', 9);
		expect(focusedText()).toBe('Rome');
		fireEvent.click(document.activeElement!);
		await settle();
		expect(dialog()).toBeNull();
		expect(textOf(chip('place'))).toBe('Rome');
		expect(asked()).toEqual([{city: 'Rome'}]);
		expect(focused()).toBe('c');

		await choose(chip('place'));
		expect(focusedText()).toBe('Rome');
		await press('ArrowLeft');
		fireEvent.click(document.activeElement!);
		await settle();
		expect(textOf(chip('place'))).toBe('Italy');
		expect(asked()[1]).toEqual({countries: ['Italy']});
	});

	test('Back closes it without a change, and so does the choice already made', async () => {
		await openSearch();
		await choose(chip('date'));
		await press('ArrowDown');
		await press('GoBack');
		expect(dialog()).toBeNull();
		expect(focused()).toBe('search-filter-date');
		await choose(chip('date'));
		await choose('Any date');
		expect(dialog()).toBeNull();
		expect(search).not.toHaveBeenCalled();
		expect(screen.getByText('Sunset')).toBeTruthy();
		expect(focused()).toBe('search-filter-date');
	});

	test('nothing outside of it can be reached', async () => {
		await openSearch();
		await choose(chip('type'));
		expect(options()).toEqual([['All', 'Photos', 'Videos']]);
		for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowRight'] as const) {
			await press(key);
			expect(focusedText()).toBe('All');
		}
		await press('ArrowDown', 5);
		expect(focusedText()).toBe('Videos');
	});

	test('dates: the years, then their months, the last ones first', async () => {
		await openSearch();
		await choose(chip('date'));
		await press('ArrowDown');
		expect(options()).toEqual([['Any date', '2026', '2024'], ['Whole year', 'Mar 2026', 'Jan 2026']]);
		await choose('Jan 2026');
		await choose(chip('date'));
		await choose('2024');
		expect(asked()).toEqual([{taken: '2026-01'}, {taken: '2024'}]);
		expect(textOf(chip('date'))).toBe('2024');
	});

	test('people: those with a name, by their face; with none, everyone', async () => {
		const {unmount} = await openSearch();
		await choose(chip('person'));
		expect(options()).toEqual([['Everyone', 'Zoe', 'Max']]);
		await press('ArrowRight');
		fireEvent.click(document.activeElement!);
		await settle();
		expect(asked()).toEqual([{personId: 'zoe'}]);
		expect(textOf(chip('person'))).toBe('Zoe');
		unmount();

		server.people = [{id: 'x', name: ''}];
		await openSearch();
		await choose(chip('person'));
		await press('ArrowRight');
		expect(document.activeElement!.getAttribute('aria-label')).toBe('No name');
		fireEvent.click(document.activeElement!);
		await settle();
		expect(textOf(chip('person'))).toBe('No name');
	});

	describe('people, more of them than the server gives at once', () => {
		const crowd = (first: number, count: number): Person[] => Array.from({length: count}, (_, i) => ({id: `p${first + i}`, name: `Person ${first + i}`}));
		const openPeople = async (everyone: () => Promise<Person[]>) => {
			const getPeople = jest.fn((which?: {all: boolean; signal?: AbortSignal}) => (which?.all ? everyone() : Promise.resolve(crowd(0, 7))));
			await openSearch({getPeople: getPeople as PhotoRepository['getPeople']});
			await choose(chip('person'));
			return getPeople.mock.calls.filter(([which]) => which?.all).map(([which]) => which!.signal!);
		};
		const names = () => options()[0]!.slice(1);

		test('the others go after the first ones, which stay where they are', async () => {
			let answer: (people: Person[]) => void = () => {};
			await openPeople(() => new Promise((resolve) => { answer = resolve; }));
			await press('ArrowRight', 2);
			expect(names()).toHaveLength(7);
			// The first one is hidden meanwhile, and there is someone new before the others.
			await act(async () => answer([{id: 'new', name: 'Ada'}, ...crowd(1, 9)]));
			await settle();
			expect(names()).toEqual([...crowd(0, 7).map(({name}) => name), 'Ada', 'Person 7', 'Person 8', 'Person 9']);
			expect(focusedText()).toBe('Person 1');
		});

		test('they don’t come: Try again is under the first ones, and leads back to the one who had the focus', async () => {
			let everyone = (): Promise<Person[]> => Promise.reject(new APIError('Bad gateway', 502));
			await openPeople(() => everyone());
			await press('ArrowRight', 2);
			await settle(10000);
			expect(names()).toHaveLength(7);
			expect(focusedText()).toBe('Person 1');
			everyone = async () => crowd(0, 9);
			await choose(within(dialog()!).getByText('Try again').closest<HTMLElement>(`.${spottableClass}`)!);
			expect(names()).toHaveLength(9);
			expect(screen.queryByText('Try again')).toBeNull();
			expect(focusedText()).toBe('Person 1');
		});

		test('a favorite without a name, whom the server puts before those who have one, hides none of them', async () => {
			const getPeople = jest.fn(async (which?: {all: boolean}) => [{id: 'favorite', name: ''}, ...crowd(0, which?.all ? 9 : 6)]);
			await openSearch({getPeople});
			await choose(chip('person'));
			expect(names()).toEqual(crowd(0, 9).map(({name}) => name));
		});

		test('nobody waits for them any more once the panel is closed', async () => {
			const [signal] = await openPeople(() => new Promise(() => {}));
			expect(signal!.aborted).toBe(false);
			await press('GoBack');
			expect(signal!.aborted).toBe(true);
		});

		test('not asked for when the first ones hold all those with a name', async () => {
			const getPeople = jest.fn(async () => server.people);
			await openSearch({getPeople});
			getPeople.mockClear();
			await choose(chip('person'));
			expect(getPeople.mock.calls).toEqual([[]]);
		});
	});

	test('a country is there once, whatever names the server gives it', async () => {
		server.places = [place('Bodrum', 'Türkiye'), place('Izmir', 'Turkey'), place('Kars', 'Turkey'), place('Atlantis', null)];
		await openSearch();
		await choose(chip('place'));
		expect(options()).toEqual([['All places', 'Turkey', 'Atlantis']]);
		await press('ArrowDown');
		expect(options()[1]).toEqual(['Whole country', 'Bodrum', 'Izmir', 'Kars']);
		fireEvent.click(document.activeElement!);
		await settle();
		expect(asked()).toEqual([{countries: ['Türkiye', 'Turkey']}]);
		await choose(chip('place'));
		expect(focusedText()).toBe('Whole country');
		await choose('Atlantis');
		expect(asked()[1]).toEqual({city: 'Atlantis'});
	});

	test('in French, countries are in the order of their French names', async () => {
		setLanguagePreference('fr');
		server.places = [place('Ghent', 'Belgium'), place('Cairo', 'Egypt'), place('Berlin', 'Germany'), place('Madrid', 'Spain')];
		await openSearch();
		await choose(chip('place'));
		expect(options()[0]).toEqual(['Tous les lieux', 'Allemagne', 'Belgique', 'Égypte', 'Espagne']);
	});

	test('filters add up, and the last one chosen is taken away in one press when nothing matches', async () => {
		await openSearch();
		await searchFor('snow');
		await choose(chip('type'));
		await choose('Videos');
		search.mockImplementation(async (what: PhotoSearch) => ({assets: what.personId ? [] : server.photos, hasMore: false}));
		await choose(chip('person'));
		await choose('Zoe');
		expect(asked()[2]).toEqual({text: 'snow', type: 'VIDEO', personId: 'zoe'});
		expect(screen.getByText('No results found.')).toBeTruthy();
		expect(focusedText()).toBe('Remove “Zoe”');
		fireEvent.click(document.activeElement!);
		await settle();
		expect(textOf(chip('person'))).toBe('Person');
		expect(textOf(chip('type'))).toBe('Videos');
		expect(focused()).toBe('b');
	});

	test('its first choice takes it away: with nothing left to look for, the page is as at the start', async () => {
		await openSearch();
		await choose(chip('type'));
		await choose('Videos');
		await choose(chip('type'));
		expect(focusedText()).toBe('Videos');
		await choose('All');
		expect(screen.getByText('Sunset')).toBeTruthy();
		expect(focused()).toBe('search-filter-type');
	});

	test('while its choices load, or if they can’t, the panel says so and still closes', async () => {
		let answer: (places: Place[]) => void = () => {};
		const getPlaces = jest.fn().mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
		await openSearch({getPlaces});
		await choose(chip('place'));
		expect(focusedText()).toBe('All places');
		expect(within(dialog()!).getByText('Loading…')).toBeTruthy();
		await act(async () => answer(server.places));
		await settle();
		expect(options()[0]).toHaveLength(3);
		expect(focusedText()).toBe('All places');
		await press('GoBack');

		getPlaces.mockResolvedValueOnce([]);
		await settle(TWO_MINUTES);
		await choose(chip('place'));
		await press('GoBack');
		await choose(chip('place'));
		expect(texts()).toContain('No places found.');
		await press('GoBack');
		expect(focused()).toBe('search-filter-place');
	});

	test('Try again in its panel can be reached, and loads what was missing', async () => {
		const getBuckets = jest.fn().mockRejectedValue(new APIError('Bad gateway', 502));
		await openSearch({getBuckets});
		await choose(chip('date'));
		await settle(5000);
		expect(focusedText()).toBe('Any date');
		getBuckets.mockResolvedValue([{timeBucket: '2026-03-01', count: 1}]);
		await choose(within(dialog()!).getByText('Try again').closest<HTMLElement>(`.${spottableClass}`)!);
		expect(options()[0]).toEqual(['Any date', '2026']);
		expect(focusedText()).toBe('Any date');
	});

	test('nothing moves in its panel while it is open', async () => {
		await openSearch();
		await choose(chip('place'));
		await press('ArrowDown');
		server.places = [place('Aachen', 'Belgium'), ...server.places];
		await settle(2 * TWO_MINUTES);
		expect(options()[0]).toEqual(['All places', 'France', 'Italy']);
		expect(focusedText()).toBe('France');
	});

	test('hundreds of choices: only those around the screen are mounted, and the one in focus is in view', async () => {
		server.places = Array.from({length: 300}, (_, i) => place(`City ${i}`, 'Italy'));
		await openSearch();
		await choose(chip('place'));
		await press('ArrowDown');
		await press('ArrowRight');
		expect(options()[1]!.length).toBeLessThan(20);
		for (let i = 0; i < 40; i++) fireEvent.keyDown(document.activeElement!, {key: 'ArrowDown', keyCode: KEYS.ArrowDown});
		await settle();
		expect(focusedText()).toBe('City 39');
		expect(options()[1]!.length).toBeLessThan(20);
		fireEvent.click(document.activeElement!);
		await settle();
		await choose(chip('place'));
		expect(focusedText()).toBe('City 39');
	});
});

describe('a server that does not go by descriptions', () => {
	test('turned off: neither the field nor the ideas, the page says why, and filters work', async () => {
		server.knowsText = false;
		await openSearch();
		expect(field()).toBeNull();
		expect(screen.queryByText('Sunset')).toBeNull();
		expect(texts()).toContain('Searching by description is turned off on this server.');
		expect(focused()).toBe('search-filter-person');
		await choose(chip('type'));
		await choose('Photos');
		expect(shown()).toHaveLength(3);
		await press('GoBack');
		expect(focused()).toBe('search-filter-person');
	});

	describe('and says so late', () => {
		const openWaiting = async () => {
			let say = (_: boolean) => {};
			await openSearch({canSearchByText: () => new Promise<boolean>((resolve) => { say = resolve; })});
			return async () => {
				say(false);
				await settle();
				expect(field()).toBeNull();
			};
		};

		test('with the keyboard open: it closes, the focus goes to the filters, and Back leaves the photos they find', async () => {
			const turnOff = await openWaiting();
			await choose(field());
			await turnOff();
			expect(screen.queryByRole('region')).toBeNull();
			expect(focused()).toBe('search-filter-person');
			await choose(chip('type'));
			await choose('Photos');
			expect(shown()).toHaveLength(3);
			await press('GoBack');
			expect(shown()).toEqual([]);
			expect(platformBack).not.toHaveBeenCalled();
		});

		test('over a photo on the whole screen: Back closes the photo, then leaves the search', async () => {
			const turnOff = await openWaiting();
			await choose(chip('type'));
			await choose('Photos');
			fireEvent.click(document.activeElement!);
			await settle();
			await turnOff();
			await press('GoBack');
			expect(shown()).toHaveLength(3);
			expect(focused()).toBe('c');
			await press('GoBack');
			expect(shown()).toEqual([]);
			expect(platformBack).not.toHaveBeenCalled();
		});
	});

	test('that says nothing of it is taken to do so', async () => {
		await openSearch({canSearchByText: jest.fn().mockRejectedValue(new APIError('Not found', 404))});
		await settle(5000);
		expect(field()).toBeTruthy();
	});

	test.each([
		['its recognition service is down', new APIError('Internal server error', 500, 'Internal server error'), 'The server’s image recognition isn’t answering.'],
		['turned off since', new APIError('Bad request', 400, 'Smart search is not enabled'), 'Searching by description is turned off on this server.'],
	])('%s: the page says so at once, and Try again works', async (_, failure, message) => {
		server.failure = failure;
		await openSearch();
		await searchFor('snow');
		expect(texts()).toContain(message);
		expect(search).toHaveBeenCalledTimes(1);
		server.failure = null;
		await choose('Try again');
		expect(focused()).toBe('b');
	});

	test('an error of the server is only blamed on recognition when there is a description', async () => {
		server.failure = new APIError('Internal server error', 500);
		await openSearch();
		await choose(chip('type'));
		await choose('Photos');
		await settle(5000);
		expect(search.mock.calls.length).toBeGreaterThan(1);
		expect(texts()).toContain('Server unavailable.');
	});
});

describe('photos deleted on the server while the app is open', () => {
	test('leave the page within two minutes; the others stay where they are, and new ones wait for the next search', async () => {
		await openSearch();
		await searchFor('snow');
		await press('ArrowRight');
		expect(focused()).toBe('c');
		server.photos = [photo('new', '2026-03-05'), photo('a', '2026-03-02'), photo('c', '2026-03-03')];
		await settle(TWO_MINUTES);
		expect(shown()).toEqual(['c', 'a']);
		expect(screen.getByText('2 results')).toBeTruthy();
		expect(focused()).toBe('c');

		deletePhotos('c');
		await settle(TWO_MINUTES);
		expect(focused()).toBe('a');
		await searchFor('snow');
		expect(shown()).toEqual(['new', 'a']);
	});

	test('leave it as the app comes back to the foreground', async () => {
		await openSearch();
		await searchFor('snow');
		deletePhotos('b');
		act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
		await settle();
		expect(shown()).toEqual(['c', 'a']);
		expect(focused()).toBe('c');
	});

	test('all of them: the page says that nothing is left, with somewhere to go', async () => {
		await openSearch();
		await searchFor('snow');
		server.photos = [];
		await settle(TWO_MINUTES);
		expect(screen.getByText('No results found.')).toBeTruthy();
		expect(focused()).toBe('search-field');
	});

	test('leave it although the user has left the app during a check, which the arrows held back, and is soon back', async () => {
		const setForeground = async (isForeground: boolean) => {
			jest.spyOn(document, 'visibilityState', 'get').mockReturnValue(isForeground ? 'visible' : 'hidden');
			act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
			await settle();
		};
		await openSearch();
		await searchFor('snow');
		await press('ArrowRight');
		await setForeground(false);
		await setForeground(true);
		expect(search).toHaveBeenCalledTimes(2);
		await setForeground(false);
		deletePhotos('b');
		await setForeground(true);
		await settle(3000);
		expect(shown()).toEqual(['c', 'a']);
		expect(focused()).toBe('c');
	});

	test.each([
		['the start of the page', false, 'search-field'],
		['the way to look further', true, 'search-remove-filter'],
	])('all of them, while one is on the whole screen: it stays there, and Back leads to %s', async (_, hasFilter, target) => {
		await openSearch();
		if (hasFilter) {
			await choose(chip('type'));
			await choose('Photos');
		} else await searchFor('snow');
		fireEvent.click(document.activeElement!);
		await settle();
		const viewer = () => document.querySelector('[data-spotlight-id="media-viewer-stage"]');
		server.photos = [];
		await settle(2 * TWO_MINUTES);
		expect(viewer()).toBeTruthy();
		expect(texts()).not.toContain('No results found.');
		await press('GoBack');
		expect(viewer()).toBeNull();
		expect(screen.getByText('No results found.')).toBeTruthy();
		expect(focused()).toBe(target);
	});

	test('many photos, which take several answers: the server is asked every five minutes only', async () => {
		server.photos = Array.from({length: 1001}, (_, i) => photo(`p${i}`));
		await openSearch();
		await choose(chip('type'));
		await choose('Photos');
		search.mockClear();
		await settle(2 * TWO_MINUTES);
		act(() => void document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
		await settle();
		expect(search).not.toHaveBeenCalled();
		deletePhotos('p0');
		await settle(TWO_MINUTES);
		expect(search).toHaveBeenCalledTimes(1);
		expect(texts()).toContain('1,000 results');
	});

	test('a check that fails changes nothing', async () => {
		await openSearch();
		await searchFor('snow');
		server.failure = new APIError('Bad gateway', 502);
		await settle(2 * TWO_MINUTES);
		expect(shown()).toEqual(['b', 'c', 'a']);
		expect(focused()).toBe('b');
	});

	test('while one of them is on the whole screen, the photos around it are still those that were', async () => {
		await openSearch();
		await searchFor('snow');
		await press('ArrowRight');
		fireEvent.click(document.activeElement!);
		await settle();
		deletePhotos('c');
		await settle(TWO_MINUTES);
		await press('ArrowRight');
		await press('GoBack');
		expect(shown()).toEqual(['b', 'a']);
		expect(focused()).toBe('a');
	});
});
