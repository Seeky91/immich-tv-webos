import React from 'react';
import {act, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {NAVIGATION_RAIL_ID} from '../utils/constants';
import {simulateSizes} from '../testing/simulatedScreen';
import {SpottableDiv} from '../utils/spotlight';
import {Page} from '../views/Page';

interface ListProps {
	cards: string[];
	hidden?: string[];
	children?: React.ReactNode;
	isOnTop?: boolean;
}

// The cards two by two, each in a box of its own, under the tools of the page.
const List: React.FC<ListProps> = ({cards, hidden = [], children, isOnTop = true}) => (
	<>
		<nav id={NAVIGATION_RAIL_ID}><SpottableDiv aria-current="page">menu</SpottableDiv></nav>
		<Page spotlightId="page" isOnTop={isOnTop}>
			{children}
			<section>
				{cards.map((card) => (
					<div key={card} className={hidden.includes(card) ? 'hidden' : undefined}><SpottableDiv>{card}</SpottableDiv></div>
				))}
			</section>
			<footer>{cards.length > 0 && <SpottableDiv>all</SpottableDiv>}</footer>
		</Page>
	</>
);
const focus = (text: string) => act(() => void Spotlight.focus(screen.getByText(text) as never));
// The page is told of what is gone after the render.
const settle = () => act(async () => void (await Promise.resolve()));
const focused = () => (document.activeElement === document.body ? 'nothing' : document.activeElement!.textContent);

beforeEach(() => {
	simulateSizes();
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
});

test.each<[string, ListProps, string, ListProps, string]>([
	['the next one takes its place', {cards: ['a', 'b', 'c']}, 'b', {cards: ['a', 'c']}, 'c'],
	['another comes in its place', {cards: ['a', 'b']}, 'b', {cards: ['a', 'c']}, 'c'],
	['it was the last one', {cards: ['a', 'b', 'c']}, 'c', {cards: ['a', 'b']}, 'b'],
	['with those around it', {cards: ['a', 'b', 'c', 'd', 'e']}, 'c', {cards: ['a', 'e']}, 'e'],
	['with all those before it', {cards: ['a', 'b', 'c']}, 'b', {cards: ['c']}, 'c'],
	['the next one is hidden', {cards: ['a', 'b', 'c', 'd'], hidden: ['c']}, 'b', {cards: ['a', 'c', 'd'], hidden: ['c']}, 'd'],
	['only hidden ones are left', {cards: ['a', 'b'], hidden: ['a'], children: <SpottableDiv>filter</SpottableDiv>}, 'b', {cards: ['a'], hidden: ['a'], children: <SpottableDiv>filter</SpottableDiv>}, 'filter'],
	['nothing is left but the way out', {cards: ['a'], children: <SpottableDiv data-leaves-page="">back</SpottableDiv>}, 'a', {cards: [], children: <SpottableDiv data-leaves-page="">back</SpottableDiv>}, 'back'],
	['nothing at all is left', {cards: ['a']}, 'a', {cards: []}, 'menu'],
])('what has the focus goes: %s', async (_, before, name, after, heir) => {
	const {rerender} = render(<List {...before} />);
	focus(name);
	rerender(<List {...after} />);
	await settle();
	expect(focused()).toBe(heir);
});

test('the focus is elsewhere: it stays there', async () => {
	const {rerender} = render(<List cards={['a', 'b']} />);
	focus('a');
	focus('menu');
	rerender(<List cards={['b']} />);
	await settle();
	expect(focused()).toBe('menu');
});

test('a page behind another does not take it', async () => {
	const {rerender} = render(<List cards={['a', 'b']} />);
	focus('a');
	act(() => (document.activeElement as HTMLElement).blur());
	rerender(<List cards={['a', 'b']} isOnTop={false} />);
	rerender(<List cards={['b']} isOnTop={false} />);
	await settle();
	expect(focused()).toBe('nothing');
});
