import {createValueStore, useStoreValue} from '../utils/valueStore';
import {en} from './en';
import {fr} from './fr';
import type {LanguagePack} from './types';

export const LANGUAGES = {en, fr};
export type Language = keyof typeof LANGUAGES;
/** 'tv' follows the TV. */
export type LanguagePreference = 'tv' | Language;

const STORAGE_KEY = 'immich_language';
const isLanguage = (value: string | null | undefined): value is Language => !!value && Object.prototype.hasOwnProperty.call(LANGUAGES, value);

/** The app's language for a tag such as "fr-CA": English when it has no translation. */
export function languageFor(tag: string): Language {
	const base = tag.toLowerCase().split(/[-_]/)[0];
	return isLanguage(base) ? base : 'en';
}

interface WebOSSystem {
	locale?: unknown;
	locales?: {UI?: unknown};
}

/** The language of the TV's menus, from the places where iLib looks for it too, then the browser's. */
function tvLanguage(): Language {
	const {webOSSystem, PalmSystem} = window as {webOSSystem?: WebOSSystem; PalmSystem?: WebOSSystem};
	const system = webOSSystem ?? PalmSystem;
	const tag = [system?.locales?.UI, system?.locale, navigator.language].find((value) => typeof value === 'string' && value !== '');
	return languageFor((tag as string | undefined) ?? '');
}

function readPreference(): LanguagePreference {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		return isLanguage(saved) ? saved : 'tv';
	} catch {
		return 'tv';
	}
}

const resolve = (preference: LanguagePreference): Language => (preference === 'tv' ? tvLanguage() : preference);

const preferenceStore = createValueStore(readPreference());
const languageStore = createValueStore(resolve(preferenceStore.get()));

const apply = () => {
	languageStore.set(resolve(preferenceStore.get()));
	document.documentElement.lang = languageStore.get();
};
apply();
// The TV's language changed while the app was open.
window.addEventListener('languagechange', apply);
document.addEventListener('webOSLocaleChange', apply);

/** Applies at once: whatever uses `useT` or `useLanguage` renders again, nothing is mounted anew. */
export function setLanguagePreference(preference: LanguagePreference): void {
	try {
		localStorage.setItem(STORAGE_KEY, preference);
	} catch {
		// Storage unavailable: the choice still applies for this session.
	}
	preferenceStore.set(preference);
	apply();
}

export const useLanguagePreference = (): LanguagePreference => useStoreValue(preferenceStore);
export const getLanguage = (): Language => languageStore.get();
/** Also for a component that shows no text but a date, a number or a country. */
export const useLanguage = (): Language => useStoreValue(languageStore);
export const currentPack = (): LanguagePack => LANGUAGES[languageStore.get()];
