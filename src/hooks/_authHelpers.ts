import {APIError} from '../api/client';
import {AuthMethod} from '../api/types';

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
	if (isStored) {
		return `Couldn't reach the server. Check that it is running${isHttps ? ', that its certificate is valid' : ''} and that this TV is online.`;
	}
	return isHttps
		? "Couldn't reach the server. Verify the URL, its certificate (not self-signed) and that Immich allows this app (CORS)."
		: "Couldn't reach the server. Verify the URL and that your Immich server allows requests from this app (CORS).";
};

export function makeAuthErrorMessage(error: unknown, attempt: Attempt): string {
	if (!(error instanceof APIError)) return makeNoAnswerMessage(attempt);
	const {status, detail, isUnexpectedAnswer} = error;
	const isPassword = attempt.method === AuthMethod.USER_CREDENTIALS;
	if (isUnexpectedAnswer) {
		return 'The server answered, but not like Immich. Check the URL, and any sign-in page placed in front of Immich.';
	}
	if (status === 401) {
		if (!isPassword) return 'Invalid API key';
		// Same check as the phone sign-in (service/lib/immich.js).
		return /password login/i.test(detail ?? '')
			? "This server doesn't accept passwords. Create an API key in Immich, then use the API Key tab."
			: 'Invalid email or password';
	}
	if (status === 400 && isPassword) return 'Server returned 400. Check the email address and the server URL.';
	if (status) return detail ? `Server returned ${status}: ${detail}` : `Server returned ${status}`;
	return makeNoAnswerMessage(attempt);
}
