import {APIError} from '../api/client';
import {presentError} from './presentError';

// Once the server has confirmed that the session is over, the account panel takes the place of the page and says so.
test('a request refused while the session goes on does not ask to sign in again', () => {
	expect(presentError(new APIError('Unauthorized', 401))).toBe('Something went wrong.');
});
