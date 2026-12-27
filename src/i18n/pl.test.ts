import {countryName, LANGUAGES, setLanguagePreference, translate, type MessageKey} from './index';
import {languageFor} from './language';

const {en, fr, pl} = LANGUAGES;
const formsOf = (message: string | {one: string; few?: string; other: string}) =>
	typeof message === 'string' ? [message] : [message.one, message.few ?? message.other, message.other];
const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

beforeEach(() => setLanguagePreference('pl'));
afterEach(() => {
	setLanguagePreference('tv');
	localStorage.clear();
});

describe('Polish', () => {
	it('is the language of a TV in Polish', () => {
		expect(languageFor('pl-PL')).toBe('pl');
	});

	it('counts with three forms', () => {
		const counts = [0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 112, 122, 1004];
		expect(counts.map((count) => translate('itemCount', {count}).replace(/^[\d\u00A0]+ /, ''))).toEqual([
			'elementów', 'element', 'elementy', 'elementy', 'elementów', 'elementów', 'elementów', 'elementów',
			'elementów', 'elementy', 'elementów', 'elementów', 'elementy', 'elementy',
		]);
	});

	it('writes dates with the month in the genitive', () => {
		const day = {weekday: 0, day: 1, month: 10, year: 2026};
		expect(pl.formatDate(day)).toBe('niedziela, 1 listopada 2026');
		expect(pl.formatDay(day, true)).toBe('niedz., 1 listopada');
	});

	it('has the parameters of the English texts', () => {
		const keys = Object.keys(en.messages) as MessageKey[];
		// The English one lets the detail speak for itself
		expect(keys.filter((key) => formsOf(pl.messages[key]).some((text) => names(text) !== names(formsOf(en.messages[key])[0]!)))).toEqual([]);
	});

	it('has the texts of Sandstone and the countries that French has', () => {
		expect(Object.keys(fr.sandstone).filter((text) => !pl.sandstone[text] || names(pl.sandstone[text]!) !== names(text))).toEqual([]);
		expect(['Germany', 'Czech Republic', 'Czechia', 'Turkey', 'Türkiye', 'Greece'].map(countryName)).toEqual(['Niemcy', 'Czechy', 'Czechy', 'Turcja', 'Turcja', 'Grecja']);
	});
});
