import React from 'react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {platformBack} from '@enact/webos/application';
import {APIError, unexpectedAnswer} from '../../api/client';
import {RepositoryProvider} from '../../domain/RepositoryContext';
import type {PhotoRepository} from '../../domain/PhotoRepository';
import {slideshowSettings} from '../../hooks/useSlideshowSettings';
import {setLanguagePreference} from '../../i18n';
import {reducedMotion} from '../../utils/reducedMotion';
import {hourCycle, partnerPhotos, photoDetails, thumbnailSize, videoAutoplay} from '../../utils/settings';
import SettingsPanel from './SettingsPanel';

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));

const onOpenAccount = jest.fn();
let getServerVersion: jest.Mock;

const settle = (ms = 100) => act(() => jest.advanceTimersByTimeAsync(ms));
const openSettings = () =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RepositoryProvider repository={{getServerVersion: () => getServerVersion()} as unknown as PhotoRepository}>
				<SettingsPanel onOpenAccount={onOpenAccount} />
			</RepositoryProvider>
		</QueryClientProvider>
	);
const focus = (element: HTMLElement) => act(() => void Spotlight.focus(element as never));
const openCategory = (name: string) => focus(screen.getByRole('tab', {name}));
const press = (element: HTMLElement) => {
	focus(element);
	fireEvent.click(element);
};
const pill = (row: string, label: string) => within(screen.getByRole('radiogroup', {name: row})).getByRole('radio', {name: `${row} ${label}`});
const chosen = (row: string) => within(screen.getByRole('radiogroup', {name: row})).getAllByRole('radio', {checked: true}).map((element) => element.textContent);
const options = () => screen.getByRole('tabpanel').textContent;
const pressBack = () => {
	fireEvent.keyDown(document.activeElement!, {key: 'GoBack', keyCode: 461});
	fireEvent.keyUp(document.activeElement!, {key: 'GoBack', keyCode: 461});
};

beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	getServerVersion = jest.fn(async () => '3.4.3');
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	Spotlight.setPointerMode(false);
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

describe('categories', () => {
	test('the one in focus shows its options, OK goes to them, Back returns to it, then leaves the app', () => {
		openSettings();
		expect(options()).toContain('Manage accounts');
		openCategory('Display');
		expect(options()).toContain('Thumbnail size');
		openCategory('Slideshow');
		expect(options()).toContain('Time per photo');
		expect(options()).not.toContain('Thumbnail size');
		expect(screen.getAllByRole('tab', {selected: true}).map((tab) => tab.textContent)).toEqual([expect.stringContaining('Slideshow')]);

		press(screen.getByRole('tab', {name: 'Slideshow'}));
		expect(document.activeElement!.getAttribute('role')).toBe('radio');
		pressBack();
		expect(document.activeElement).toBe(screen.getByRole('tab', {name: 'Slideshow'}));
		expect(platformBack).not.toHaveBeenCalled();
		pressBack();
		expect(platformBack).toHaveBeenCalledTimes(1);
	});

	test('Left from the first choice of a row goes to them, not to the row above', () => {
		// The categories in a column, then the rows, whose pills are on the right.
		const box = (left: number, top: number, width: number, height: number) => ({left, top, width, height, right: left + width, bottom: top + height}) as DOMRect;
		const isAt = (element: Element, role: string) => Array.from(document.querySelectorAll(`[role="${role}"]`)).indexOf(element);
		jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
			const row = Array.from(document.querySelectorAll('.row')).indexOf(this.closest('.row')!);
			switch (this.getAttribute('role')) {
				case 'tablist': return box(100, 200, 400, 800);
				case 'tab': return box(100, 200 + 100 * isAt(this, 'tab'), 400, 80);
				case 'tabpanel': return box(600, 200, 1200, 800);
				case 'radiogroup': return box(1300, 220 + 150 * row, 480, 80);
				case 'radio': return box(1300 + 160 * Array.from(this.parentElement!.children).indexOf(this), 220 + 150 * row, 150, 80);
				default: return this.matches('.row') ? box(600, 200 + 150 * row, 1200, 120) : box(0, 0, 1920, 1080);
			}
		});
		openSettings();
		openCategory('Display');
		for (const [row, label] of [['Thumbnail size', 'Small'], ['Play videos', 'Auto']] as const) {
			focus(pill(row, label));
			fireEvent.keyDown(document.activeElement!, {key: 'ArrowLeft', keyCode: 37});
			fireEvent.keyUp(document.activeElement!, {key: 'ArrowLeft', keyCode: 37});
			expect(document.activeElement!.textContent).toContain('Display');
		}
	});

	test('the cursor of a Magic Remote goes over them without opening them: it takes a click', () => {
		openSettings();
		Spotlight.setPointerMode(true);
		const display = screen.getByRole('tab', {name: 'Display'});
		fireEvent.focus(display);
		expect(options()).toContain('Manage accounts');
		fireEvent.click(display);
		expect(options()).toContain('Thumbnail size');
	});

	test('the accounts open in their own panel', () => {
		openSettings();
		press(screen.getByRole('button', {name: /^Manage accounts/}));
		expect(onOpenAccount).toHaveBeenCalledTimes(1);
	});
});

describe('options', () => {
	test('start as the app was before it had settings', () => {
		openSettings();
		openCategory('Display');
		expect(chosen('Thumbnail size')).toEqual(['Medium']);
		expect(chosen('Play videos')).toEqual(['Auto']);
		expect(screen.getAllByRole('checkbox').map((row) => [row.querySelector('.rowTitle')!.textContent, row.getAttribute('aria-checked')])).toEqual([
			['Photos from partners', 'true'],
			['Date and place on the photo', 'true'],
			['Reduce motion', 'false'],
		]);
		openCategory('Slideshow');
		expect([chosen('Time per photo'), chosen('Order')]).toEqual([['10 s'], ['In order']]);
		openCategory('Language and region');
		expect([chosen('Language'), chosen('Time format')]).toEqual([['TV language'], ['24 h']]);
	});

	test('apply at once, one press each', () => {
		openSettings();
		openCategory('Display');
		press(pill('Thumbnail size', 'Large'));
		expect([thumbnailSize.get(), chosen('Thumbnail size')]).toEqual(['large', ['Large']]);
		press(pill('Play videos', 'On OK'));
		expect(videoAutoplay.get()).toBe(false);
		for (const [name, store] of [['Photos from partners', partnerPhotos], ['Date and place on the photo', photoDetails], ['Reduce motion', reducedMotion]] as const) {
			const row = screen.getByRole('checkbox', {name: new RegExp(`^${name}`)});
			const before = store.get();
			press(row);
			expect([store.get(), row.getAttribute('aria-checked')]).toEqual([!before, String(!before)]);
			press(row);
			expect(store.get()).toBe(before);
		}
		openCategory('Language and region');
		press(pill('Time format', '12 h'));
		expect(hourCycle.get()).toBe('12');

		act(() => {
			thumbnailSize.set('medium');
			videoAutoplay.set(true);
			hourCycle.set('24');
		});
	});

	test('those of the slideshow are the ones its own buttons change', () => {
		openSettings();
		openCategory('Slideshow');
		press(pill('Time per photo', '1 min'));
		press(pill('Order', 'Shuffle'));
		expect(slideshowSettings.get()).toEqual({intervalSeconds: 60, order: 'shuffle'});
		act(() => slideshowSettings.set({intervalSeconds: 10, order: 'sequential'}));
		expect([chosen('Time per photo'), chosen('Order')]).toEqual([['10 s'], ['In order']]);
	});

	test('another language applies in place: the focus stays on the choice made', () => {
		openSettings();
		openCategory('Language and region');
		const french = pill('Language', 'Français');
		press(french);
		expect(screen.getByText('Réglages')).toBeTruthy();
		expect(document.activeElement).toBe(french);
		expect(french.getAttribute('aria-label')).toBe('Langue Français');
		act(() => setLanguagePreference('tv'));
		expect(screen.getByText('Settings')).toBeTruthy();
	});
});

describe('about', () => {
	const status = () => screen.getByRole('button', {name: /^Test the connection/}).querySelector('.hint')!.textContent;
	const openAbout = async () => {
		openSettings();
		openCategory('About and help');
		await settle();
	};
	const testAgain = () => press(screen.getByRole('button', {name: /^Test the connection/}));

	test('says which server answers, and asks it again on OK', async () => {
		await openAbout();
		expect(options()).toContain('3.4.3');
		expect(status()).toMatch(/^The server answers in \d+ ms$/);
		// Read out only to who asks for it, not to who goes by.
		expect(screen.queryByRole('alert')).toBeNull();
		getServerVersion.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve('4.0.1'), 1000)));
		testAgain();
		await settle();
		expect(screen.getByRole('alert').textContent).toBe('Testing…');
		await settle(1000);
		expect(options()).toContain('4.0.1');
	});

	test.each([
		['is down', new APIError('Bad gateway', 502), 'Server unavailable. Please try again later.'],
		['is out of reach', new APIError('Network error'), 'Unable to reach the server.'],
		['is not Immich', unexpectedAnswer('No version'), 'The server answered, but not like Immich. Check the URL, and any sign-in page placed in front of Immich.'],
	])('a server that %s, then back', async (_, error, message) => {
		getServerVersion.mockRejectedValue(error);
		await openAbout();
		expect(status()).toBe(message);
		getServerVersion.mockResolvedValue('3.4.3');
		testAgain();
		await settle();
		expect(status()).toMatch(/^The server answers/);
	});

	test('OK pressed again while a slow server answers does not start over', async () => {
		await openAbout();
		getServerVersion.mockClear();
		getServerVersion.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve('4.0.1'), 3000)));
		for (let i = 0; i < 4; i++) {
			testAgain();
			await settle(800);
		}
		await settle(10 * 1000);
		expect(getServerVersion).toHaveBeenCalledTimes(1);
		expect(status()).toMatch(/^The server answers/);
	});

	test('does not wait for ever', async () => {
		getServerVersion.mockReturnValue(new Promise(() => {}));
		await openAbout();
		expect(status()).toBe('Testing…');
		await settle(10 * 1000);
		expect(status()).toBe('Unable to reach the server.');
	});
});
