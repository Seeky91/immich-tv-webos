import type * as LanguageModule from './language';

/** The module as the app loads it on a TV that says this about itself. */
const start = (tv: {webOSSystem?: unknown; PalmSystem?: unknown; browser?: string}): typeof LanguageModule => {
	Object.assign(window, {webOSSystem: tv.webOSSystem, PalmSystem: tv.PalmSystem});
	jest.spyOn(navigator, 'language', 'get').mockReturnValue(tv.browser ?? 'en-US');
	let loaded: typeof LanguageModule | undefined;
	jest.isolateModules(() => {
		loaded = require('./language');
	});
	return loaded!;
};

afterEach(() => {
	jest.restoreAllMocks();
	localStorage.clear();
	Object.assign(window, {webOSSystem: undefined, PalmSystem: undefined});
});

describe('language of the TV', () => {
	it('comes from webOS, or else from the browser', () => {
		expect(start({webOSSystem: {locales: {UI: 'fr-FR'}, locale: 'en-US'}}).getLanguage()).toBe('fr');
		expect(start({PalmSystem: {locale: 'fr-CA'}}).getLanguage()).toBe('fr');
		expect(start({webOSSystem: {locales: {}, locale: ''}, browser: 'fr'}).getLanguage()).toBe('fr');
		expect(start({browser: 'fr-BE'}).getLanguage()).toBe('fr');
	});

	it('gives English when the app has no translation, or the TV says nothing', () => {
		expect(start({webOSSystem: {locale: 'de-DE'}, browser: 'fr-FR'}).getLanguage()).toBe('en');
		expect(start({browser: 'constructor'}).getLanguage()).toBe('en');
		expect(start({browser: ''}).getLanguage()).toBe('en');
	});

	it('is followed when it changes while the app is open', () => {
		const system = {locale: 'en-US'};
		const {getLanguage} = start({webOSSystem: system});
		system.locale = 'fr-FR';
		document.dispatchEvent(new Event('webOSLocaleChange'));
		expect(getLanguage()).toBe('fr');
	});
});

describe('language chosen in the app', () => {
	it('goes before that of the TV, and is still there at the next start', () => {
		start({browser: 'fr-FR'}).setLanguagePreference('en');
		const {getLanguage, setLanguagePreference} = start({browser: 'fr-FR'});
		expect(getLanguage()).toBe('en');
		setLanguagePreference('tv');
		expect(getLanguage()).toBe('fr');
		expect(start({browser: 'fr-FR'}).getLanguage()).toBe('fr');
	});

	it('survives a storage that can be neither read nor written, or that holds something else', () => {
		localStorage.setItem('immich_language', 'xx');
		expect(start({browser: 'fr-FR'}).getLanguage()).toBe('fr');
		jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('denied');
		});
		jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('denied');
		});
		const {getLanguage, setLanguagePreference} = start({browser: 'fr-FR'});
		expect(getLanguage()).toBe('fr');
		setLanguagePreference('en');
		expect(getLanguage()).toBe('en');
	});
});
