import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {countryKey, countryName, formatNumber, LANGUAGES, setLanguagePreference, translate, useT, type MessageKey} from './index';
import type {Messages} from './types';

const NBSP = '\u00A0';

afterEach(() => {
	setLanguagePreference('tv');
	localStorage.clear();
});

// Checked by `npm run typecheck`: each of these lines has to be an error.
export const mistakes = () => {
	const {fr} = LANGUAGES;
	// @ts-expect-error: no such text
	translate('noSuchText');
	// @ts-expect-error: parameter left out
	translate('accountRemoveConfirm');
	// @ts-expect-error: parameter misspelt
	translate('accountRemoveConfirm', {acount: 'Louis'});
	// @ts-expect-error: a count is a number
	translate('itemCount', {count: '3'});
	// @ts-expect-error: parameter that the text doesn't have
	translate('cancel', {count: 3});
	// @ts-expect-error: text missing from a language
	const missing: Messages = {cancel: 'Annuler'};
	// @ts-expect-error: parameter lost in the translation
	const parameterLost: Messages = {...fr.messages, albumNoMatch: 'Aucun album ne correspond'};
	// @ts-expect-error: one of the two parameters lost
	const oneOfTwoLost: Messages = {...fr.messages, authStatusDetail: 'Le serveur a répondu {status}'};
	// @ts-expect-error: singular left out
	const singularMissing: Messages = {...fr.messages, itemCount: {other: '{count} éléments'}};
	return [missing, parameterLost, oneOfTwoLost, singularMissing];
};

describe('translate', () => {
	it('counts as each language does: 0 is singular in French', () => {
		const counts = [0, 1, 2, 1248];
		setLanguagePreference('en');
		expect(counts.map((count) => translate('itemCount', {count}))).toEqual(['0 items', '1 item', '2 items', '1,248 items']);
		setLanguagePreference('fr');
		expect(counts.map((count) => translate('itemCount', {count}))).toEqual(['0 élément', '1 élément', '2 éléments', `1${NBSP}248 éléments`]);
	});

	it('takes parameters as they are', () => {
		setLanguagePreference('en');
		expect(translate('albumNoMatch', {query: '$& {query}'})).toBe('No album matches “$& {query}”');
	});

	it('groups thousands only', () => {
		setLanguagePreference('en');
		expect([0, 999, 1000, 32932, 1234567].map(formatNumber)).toEqual(['0', '999', '1,000', '32,932', '1,234,567']);
	});
});

describe('changing the language', () => {
	it('reaches a memoized component without mounting it anew', () => {
		setLanguagePreference('en');
		const onMount = jest.fn();
		const Button = React.memo(() => {
			const t = useT();
			React.useEffect(() => onMount(), []);
			return <button>{t('tryAgain')}</button>;
		});
		Button.displayName = 'Button';
		render(<Button />);
		const button = screen.getByText('Try again');
		act(() => setLanguagePreference('fr'));
		expect(button.textContent).toBe('Réessayer');
		expect(onMount).toHaveBeenCalledTimes(1);
		expect(document.documentElement.lang).toBe('fr');
	});
});

describe('countryName', () => {
	it('translates the names of every Immich version, and leaves an unknown one as it is', () => {
		setLanguagePreference('fr');
		// v2, then v3 and v4
		expect(['United States of America', 'United States', 'Czech Republic', 'Czechia', "Cote d'Ivoire", 'Ivory Coast'].map(countryName)).toEqual([
			'États-Unis',
			'États-Unis',
			'République tchèque',
			'République tchèque',
			'Côte d’Ivoire',
			'Côte d’Ivoire',
		]);
		expect(['France', 'Atlantis'].map(countryName)).toEqual(['France', 'Atlantis']);
		setLanguagePreference('en');
		expect(countryName('Czechia')).toBe('Czechia');
	});
});

test.each(['en', 'fr'] as const)('countryKey tells countries apart, whichever name Immich gave them, in %s', (language) => {
	setLanguagePreference(language);
	for (const names of [['Turkey', 'Türkiye'], ['Czech Republic', 'Czechia'], ["Cote d'Ivoire", 'Ivory Coast'], ['United States of America', 'United States']]) {
		expect(new Set(names.map(countryKey)).size).toBe(1);
	}
	expect(new Set(['Congo', 'Democratic Republic of the Congo', 'France', 'Atlantis'].map(countryKey)).size).toBe(4);
});

describe('French texts', () => {
	const {messages, sandstone, countries} = LANGUAGES.fr;
	const formsOf = (message: string | {one: string; other: string}) => (typeof message === 'string' ? [message] : [message.one, message.other]);
	const texts = [...Object.values(messages).flatMap(formsOf), ...Object.values(sandstone), ...Object.values(countries)];

	it('have curly apostrophes, and non-breaking spaces where a line must not break', () => {
		// The app's font has no narrow non-breaking space (U+202F).
		expect(texts.filter((text) => /'|\u202F| [:;!?»]|« |[^\s\u00A0][;!?»]|«[^\u00A0]/.test(text))).toEqual([]);
	});

	it('have no parameter that the English ones lack', () => {
		const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
		const keys = Object.keys(messages) as MessageKey[];
		const differing = keys.filter((key) => {
			const english = formsOf(LANGUAGES.en.messages[key]).map(names);
			return formsOf(messages[key]).some((text, form) => names(text) !== english[form]);
		});
		expect(differing).toEqual([]);
		expect(Object.keys(sandstone).filter((text) => names(text) !== names(sandstone[text]!))).toEqual([]);
	});
});
