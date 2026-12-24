import {fold} from '../../domain/albumList';
import {LANGUAGES, type LabelKey, type Translate} from '../../i18n';

export const IDEAS = ['ideaSunset', 'ideaBeach', 'ideaSnow', 'ideaBirthday', 'ideaCat', 'ideaForest', 'ideaFireworks', 'ideaFamilyMeal'] as const satisfies readonly LabelKey[];

/** The same however a keyboard writes it: capitals, accents, spaces, straight or curly apostrophe. */
const looseForm = (text: string) => fold(text).replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();

/**
 * The words to send for a description: in English for an idea, picked or typed. All the models Immich compares photos
 * with understand it, and the one it came with up to v3 hardly knows any other language.
 */
export function toServerWords(description: string, t: Translate): string {
	const typed = looseForm(description);
	const idea = IDEAS.find((key) => looseForm(t(key)) === typed);
	return idea ? LANGUAGES.en.messages[idea].toLowerCase() : description;
}
