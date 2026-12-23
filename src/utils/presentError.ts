import {APIError} from '../api/client';
import {translate} from '../i18n';

/** The server did not answer, or something in front of it answered in its place. */
export const isServerDown = (err: unknown): boolean => err instanceof APIError && (!err.status || err.status >= 500);

export function presentError(err: unknown): string {
	if (err instanceof APIError) {
		if (err.status === 401) return translate('errorSignInAgain');
		if (err.status === 403) return translate('errorDenied');
		if (err.status === 404) return translate('errorNotFound');
		if (err.status && err.status >= 500) return translate('errorServerDown');
		if (!err.status) return translate('errorNoAnswer');
	}
	return translate('errorUnknown');
}
