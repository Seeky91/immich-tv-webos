import ilib from '@enact/i18n';
import {setResBundle} from '@enact/sandstone/internal/$L';
import {currentPack, LANGUAGES, languageFor, useLanguage} from './language';

// Sandstone is published without any translation: its components speak English whatever the TV's
// language. This stands in for the resource file it would otherwise look for.
setResBundle({getString: (text: string) => currentPack().sandstone[text] ?? text});

// Read before the app overrides it.
const tvLocale = ilib.getLocale();

/**
 * The locale Enact runs in. That of the TV as long as it leads to the same language: with a TV in
 * Japanese, the app is in English but Enact also picks the font for the names of the albums.
 */
export function useEnactLocale(): string {
	const language = useLanguage();
	return languageFor(tvLocale) === language ? tvLocale : LANGUAGES[language].locale;
}
