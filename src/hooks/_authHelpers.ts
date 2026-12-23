import {APIError} from '../api/client';
import {AuthMethod} from '../api/types';
import {translate} from '../i18n';

interface Attempt {
	method: AuthMethod;
	baseUrl: string;
	// The account signed in before, so its address and the server's CORS settings were right.
	isStored?: boolean;
}

// The browser doesn't say why a request got no answer: name the possible causes, never one for certain.
// The sign-in form has room for a single line.
const makeNoAnswerMessage = ({baseUrl, isStored}: Attempt): string => {
	const isHttps = /^\s*https:/i.test(baseUrl);
	if (isStored) return translate(isHttps ? 'authNoAnswerKnownHttps' : 'authNoAnswerKnown');
	return translate(isHttps ? 'authNoAnswerHttps' : 'authNoAnswer');
};

export function makeAuthErrorMessage(error: unknown, attempt: Attempt): string {
	if (!(error instanceof APIError)) return makeNoAnswerMessage(attempt);
	const {status, detail, isUnexpectedAnswer} = error;
	const isPassword = attempt.method === AuthMethod.USER_CREDENTIALS;
	if (isUnexpectedAnswer) return translate('authNotImmich');
	if (status === 401) {
		if (!isPassword) return translate('authBadKey');
		// Same check as the phone sign-in (service/lib/immich.js).
		return translate(/password login/i.test(detail ?? '') ? 'authNoPasswords' : 'authBadPassword');
	}
	if (status === 400 && isPassword) return translate('authBadRequest');
	if (status) return detail ? translate('authStatusDetail', {status, detail}) : translate('authStatus', {status});
	return makeNoAnswerMessage(attempt);
}
