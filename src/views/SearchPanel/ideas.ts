import {LANGUAGES, type LabelKey, type Translate} from '../../i18n';

export const IDEAS = ['ideaSunset', 'ideaBeach', 'ideaSnow', 'ideaBirthday', 'ideaCat', 'ideaForest', 'ideaFireworks', 'ideaFamilyMeal'] as const satisfies readonly LabelKey[];

/**
 * The words to send for a description: in English for an idea, picked or typed. All the models Immich compares photos
 * with understand it, and the one it came with up to v3 hardly knows any other language.
 */
export function toServerWords(description: string, t: Translate): string {
	const typed = description.toLowerCase();
	const idea = IDEAS.find((key) => t(key).toLowerCase() === typed);
	return idea ? LANGUAGES.en.messages[idea].toLowerCase() : description;
}
