import {currentPack, LANGUAGES, useLanguage, type Language} from './language';
import type {LanguagePack, MessageKey, Translate} from './types';

export {LANGUAGES, LANGUAGE_PREFERENCES, getLanguage, setLanguagePreference, useLanguage, useLanguagePreference} from './language';
export type {Language, LanguagePreference} from './language';
export type {LabelKey, MessageKey, Translate} from './types';

const groupThousands = (value: number, {thousandsSeparator}: LanguagePack): string =>
	String(value).replace(/\B(?=(\d{3})+$)/g, thousandsSeparator);

interface CountedText {
	one: string;
	few?: string;
	other: string;
}

function countedForm(pack: LanguagePack, {one, few, other}: CountedText, count: number): string {
	if (pack.isSingular(count)) return one;
	return few !== undefined && pack.isFew?.(count) ? few : other;
}

function write(pack: LanguagePack, key: MessageKey, params?: Record<string, string | number>): string {
	const message: string | CountedText = pack.messages[key];
	const text = typeof message === 'string' ? message : countedForm(pack, message, Number(params?.count));
	if (!params) return text;
	return text.replace(/\{(\w+)\}/g, (_match, name: string) => {
		const value = params[name];
		return typeof value === 'number' ? groupThousands(value, pack) : String(value);
	});
}

// One function per language, always the same: it can be a dependency of a hook.
const translators: Record<Language, Translate> = {
	en: (key, ...[params]) => write(LANGUAGES.en, key, params),
	fr: (key, ...[params]) => write(LANGUAGES.fr, key, params),
	pl: (key, ...[params]) => write(LANGUAGES.pl, key, params),
};

/**
 * The texts of the app in its current language: `const t = useT(); t('albumCount', {count: 3})`.
 * A number gets its thousands separators: pass a year or a code as a string.
 */
export const useT = (): Translate => translators[useLanguage()];

/** Same, outside components. The text doesn't follow a later change of language. */
export const translate: Translate = (key, ...[params]) => write(currentPack(), key, params);

/** A whole number: "1,248", "1 248". */
export const formatNumber = (value: number): string => groupThousands(value, currentPack());

/** With one digit after the point at most: "19.1", "19,1", "8". */
export const formatDecimal = (value: number): string => String(Math.round(value * 10) / 10).replace('.', currentPack().decimalSeparator);

/** The name to show for a country as Immich writes it, in English. Requests keep Immich's name. */
export const countryName = (country: string): string => currentPack().countries[country] ?? country;

/**
 * The same for all the names Immich gives to one country, which changed between its versions: 'Turkey' and 'Türkiye'.
 * To tell countries apart, not to be shown.
 */
export const countryKey = (country: string): string => LANGUAGES.fr.countries[country] ?? country;
