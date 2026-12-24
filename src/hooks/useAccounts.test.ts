import {act, renderHook, waitFor} from '@testing-library/react';
import {APIError} from '../api/client';
import {AuthMethod, type AuthFormPayload, type AuthSubmitResult, type AuthenticatedUser} from '../api/types';
import type {Account} from '../utils/accountsStore';
import {useAccounts} from './useAccounts';

jest.mock('../api/ImmichRepository', () => {
	const actual = jest.requireActual('../api/ImmichRepository');
	return {
		...actual,
		validateAuth: jest.fn(async () => ({})),
	};
});

import {validateAuth} from '../api/ImmichRepository';

const mockValidate = validateAuth as jest.MockedFunction<typeof validateAuth>;

beforeEach(() => {
	localStorage.clear();
	mockValidate.mockReset();
	mockValidate.mockResolvedValue({});
});

const seed = (
	accounts: Account[],
	extra: Partial<{defaultAccountId: string; lastActiveAccountId: string}> = {},
) => {
	localStorage.setItem(
		'immich_accounts',
		JSON.stringify({
			version: 2,
			accounts,
			defaultAccountId: extra.defaultAccountId ?? null,
			lastActiveAccountId: extra.lastActiveAccountId ?? accounts[0]?.id ?? null,
		}),
	);
};

describe('useAccounts initial state', () => {
	test('exposes empty list when no store', () => {
		const {result} = renderHook(() => useAccounts());
		expect(result.current.accounts).toEqual([]);
		expect(result.current.activeAccountId).toBeNull();
	});

	test('validates the active account on mount', async () => {
		const acc: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1};
		seed([acc]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		expect(result.current.activeAccountId).toBe('a');
	});

	test('keeps activeAccountId set but repository null on 401', async () => {
		mockValidate.mockResolvedValue(null);
		const acc: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1};
		seed([acc]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		expect(result.current.repository).toBeNull();
		expect(result.current.activeAccountId).toBe('a');
	});
});

describe('removeAccount', () => {
	const a: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'ka', addedAt: 1};
	const b: Account = {id: 'b', baseUrl: 'http://b', method: AuthMethod.API_KEY, apiKey: 'kb', addedAt: 2};

	test('drops the account from the list', async () => {
		seed([a, b]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		act(() => result.current.removeAccount('b'));
		expect(result.current.accounts.map(x => x.id)).toEqual(['a']);
	});

	test('removing active account switches to next most recent', async () => {
		seed([a, b], {lastActiveAccountId: 'b'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.activeAccountId).toBe('b'));
		act(() => result.current.removeAccount('b'));
		await waitFor(() => expect(result.current.activeAccountId).toBe('a'));
	});

	test('removing the last account clears active', async () => {
		seed([a]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.activeAccountId).toBe('a'));
		act(() => result.current.removeAccount('a'));
		expect(result.current.activeAccountId).toBeNull();
		expect(result.current.repository).toBeNull();
	});
});

describe('switchTo', () => {
	const a: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'ka', addedAt: 1};
	const b: Account = {id: 'b', baseUrl: 'http://b', method: AuthMethod.API_KEY, apiKey: 'kb', addedAt: 2};

	test('changes activeAccountId and re-validates', async () => {
		seed([a, b], {lastActiveAccountId: 'a'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.activeAccountId).toBe('a'));
		act(() => result.current.switchTo('b'));
		await waitFor(() => expect(result.current.activeAccountId).toBe('b'));
		expect(result.current.repository).not.toBeNull();
	});

	test('on 401 keeps the new id but clears repository', async () => {
		seed([a, b], {lastActiveAccountId: 'a'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.activeAccountId).toBe('a'));
		mockValidate.mockResolvedValueOnce(null);
		act(() => result.current.switchTo('b'));
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		expect(result.current.activeAccountId).toBe('b');
		expect(result.current.repository).toBeNull();
	});
});

describe('answers arriving out of order', () => {
	const [a, b, c] = ['a', 'b', 'c'].map((id, i): Account => ({id, baseUrl: `http://${id}`, method: AuthMethod.API_KEY, apiKey: `k${id}`, addedAt: i})) as [Account, Account, Account];
	const pendingValidation = () => {
		let settle: {resolve: (user: AuthenticatedUser | null) => void; reject: (error: Error) => void} = {resolve: () => {}, reject: () => {}};
		mockValidate.mockImplementationOnce(() => new Promise((resolve, reject) => { settle = {resolve, reject}; }));
		return {resolve: (user: AuthenticatedUser | null) => settle.resolve(user), reject: (error: Error) => settle.reject(error)};
	};
	const openOn = async (accounts: Account[]) => {
		seed(accounts);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		return result;
	};

	test('a slow failure does not undo a later switch', async () => {
		const result = await openOn([a, b, c]);
		const slow = pendingValidation();
		act(() => result.current.switchTo('b'));
		await act(async () => result.current.switchTo('c'));
		expect(result.current.activeAccountId).toBe('c');
		await act(async () => slow.reject(new Error('timeout')));
		expect(result.current.activeAccountId).toBe('c');
		expect(result.current.repository).not.toBeNull();
		expect(result.current.validationError).toBe('');
	});

	test('an expired account answering late does not throw out the one added since', async () => {
		const result = await openOn([a, b]);
		const slow = pendingValidation();
		act(() => result.current.switchTo('b'));
		await act(async () => { await result.current.addPairedAccount({baseUrl: 'http://c', email: 'c@e.fr', accessToken: 't'}); });
		const added = result.current.accounts[2]?.id;
		expect(result.current.activeAccountId).toBe(added);
		await act(async () => slow.resolve(null));
		expect(result.current.activeAccountId).toBe(added);
		expect(result.current.repository).not.toBeNull();
		expect(result.current.validationError).toBe('');
	});

	test('a slow success does not undo a later switch either', async () => {
		const result = await openOn([a, b, c]);
		const slow = pendingValidation();
		act(() => result.current.switchTo('b'));
		await act(async () => result.current.switchTo('c'));
		await act(async () => slow.resolve({}));
		expect(result.current.activeAccountId).toBe('c');
		expect(result.current.isValidating).toBe(false);
	});

	test('an account removed while its server is being asked is not opened: the one on screen stays', async () => {
		const result = await openOn([a, b, c]);
		const slow = pendingValidation();
		act(() => result.current.switchTo('b'));
		act(() => result.current.removeAccount('b'));
		await act(async () => slow.resolve({}));
		expect(result.current.activeAccountId).toBe('a');
		expect(result.current.isValidating).toBe(false);
		expect(JSON.parse(localStorage.getItem('immich_accounts')!).lastActiveAccountId).toBe('a');
	});

	test('nor when no other one is on screen', async () => {
		seed([a, b], {defaultAccountId: 'gone'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		const slow = pendingValidation();
		act(() => result.current.switchTo('b'));
		act(() => result.current.removeAccount('b'));
		await act(async () => slow.resolve({}));
		expect(result.current).toMatchObject({repository: null, isValidating: false});
	});

	test('an old answer does not end the wait for the account picked since', async () => {
		const result = await openOn([a, b, c]);
		const [first, second] = [pendingValidation(), pendingValidation()];
		act(() => result.current.switchTo('b'));
		act(() => result.current.switchTo('c'));
		await act(async () => first.resolve({}));
		expect(result.current).toMatchObject({activeAccountId: 'a', isValidating: true, isSwitching: true});
		await act(async () => second.resolve({}));
		expect(result.current).toMatchObject({activeAccountId: 'c', isValidating: false, isSwitching: false});
	});

	test('signing out closes the account at once, before the next server answers', async () => {
		const result = await openOn([a, b, c]);
		const slow = pendingValidation();
		act(() => result.current.removeAccount('a'));
		expect(result.current).toMatchObject({repository: null, activeAccountId: 'c', isValidating: true, isSwitching: false});
		// The next one is removed too, before it opens: on to the last.
		await act(async () => result.current.removeAccount('c'));
		expect(result.current.activeAccountId).toBe('b');
		const {repository} = result.current;
		expect(repository).not.toBeNull();
		await act(async () => slow.resolve({}));
		expect(result.current.repository).toBe(repository);
	});

	// The server keeps its answers until told: `answer(n)` gives the token `t<n>` to the nth sign-in.
	const pendingLogins = () => {
		const answers: Array<() => void> = [];
		global.fetch = jest.fn(() => new Promise((resolve) => {
			const body = JSON.stringify({accessToken: `t${answers.length}`, userId: 'me'});
			answers.push(() => resolve({ok: true, status: 201, statusText: '', text: async () => body} as Response));
		})) as unknown as typeof fetch;
		return {answer: (n: number) => answers[n]!()};
	};
	const mine: Account = {id: 'mine', baseUrl: 'http://home', method: AuthMethod.USER_CREDENTIALS, email: 'me@x', accessToken: 'old', addedAt: 1};
	const byPassword = {method: AuthMethod.USER_CREDENTIALS as const, baseUrl: 'http://home', email: 'me@x', password: 'p'};
	const byKey = {method: AuthMethod.API_KEY as const, baseUrl: 'http://home', apiKey: 'k'};
	const byPhone = {baseUrl: 'http://home', email: 'me@x', accessToken: 'phone'};
	const stored = () => JSON.parse(localStorage.getItem('immich_accounts')!).accounts;

	describe.each<[string, (hook: ReturnType<typeof useAccounts>) => void]>([
		['leaving the form', (hook) => hook.giveUpWaiting()],
		['removing an account', (hook) => hook.removeAccount('b')],
		['opening another account', (hook) => hook.switchTo('b')],
	])('%s gives up the sign-in that was waiting', (_, leave) => {
		test.each<[string, (hook: ReturnType<typeof useAccounts>) => Promise<AuthSubmitResult>]>([
			['by password', (hook) => hook.addAccount(byPassword)],
			['by key', (hook) => hook.addAccount(byKey)],
			['by phone', (hook) => hook.addPairedAccount(byPhone)],
		])('%s', async (way, signIn) => {
			const result = await openOn([mine, b]);
			const server = pendingLogins();
			const phone = way === 'by phone' ? pendingValidation() : null;
			let submission: Promise<AuthSubmitResult> | undefined;
			act(() => { submission = signIn(result.current); });
			await act(async () => leave(result.current));
			const {accounts, activeAccountId, repository} = result.current;
			const before = stored();
			await act(async () => {
				if (phone) phone.resolve({id: 'me'}); else server.answer(0);
				await submission;
			});
			// Not a success, which would close the form or the panel opened since, and nothing to say either.
			expect(await submission).toEqual({success: false, errorMessage: ''});
			expect(result.current).toMatchObject({accounts, activeAccountId});
			expect(result.current.repository).toBe(repository);
			expect(stored()).toEqual(before);
		});
	});

	test('signing out of the only account during a sign-in leaves none', async () => {
		const result = await openOn([mine]);
		const server = pendingLogins();
		let submission: Promise<unknown> | undefined;
		act(() => { submission = result.current.addAccount(byPassword); });
		act(() => result.current.removeAccount('mine'));
		await act(async () => { server.answer(0); await submission; });
		expect(result.current).toMatchObject({accounts: [], activeAccountId: null, repository: null});
		expect(stored()).toEqual([]);
	});

	test('the answer of an older sign-in does not take the place of the newer one', async () => {
		const result = await openOn([mine]);
		const server = pendingLogins();
		let [first, second]: Array<Promise<unknown> | undefined> = [];
		act(() => { first = result.current.addAccount(byPassword); });
		act(() => { second = result.current.addAccount(byPassword); });
		await act(async () => { server.answer(1); await second; });
		await act(async () => { server.answer(0); await first; });
		expect(stored()).toMatchObject([{id: 'mine', accessToken: 't1'}]);
		expect(result.current.activeAccountId).toBe('mine');
	});

	test('a failed sign-in given up says nothing', async () => {
		const result = await openOn([mine]);
		const phone = pendingValidation();
		jest.spyOn(console, 'error').mockImplementationOnce(() => {});
		let submission: Promise<unknown> | undefined;
		act(() => { submission = result.current.addPairedAccount(byPhone); });
		act(() => result.current.giveUpWaiting());
		await act(async () => { phone.reject(new Error('timeout')); await submission; });
		expect(await submission).toEqual({success: false, errorMessage: ''});
	});
});

describe('a stored account the server no longer accepts', () => {
	test('explains why the account list is back', async () => {
		mockValidate.mockResolvedValue(null);
		seed([{id: 'a', baseUrl: 'http://a', method: AuthMethod.USER_CREDENTIALS, email: 'a@b.c', accessToken: 'old', addedAt: 1}]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.validationError).toMatch(/session has ended/));
	});
});

describe('a server that never answers', () => {
	test('gives the account list back after a while', async () => {
		jest.useFakeTimers();
		jest.spyOn(console, 'error').mockImplementationOnce(() => {});
		mockValidate.mockReturnValueOnce(new Promise(() => {}));
		seed([{id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1}]);
		const {result} = renderHook(() => useAccounts());
		await act(async () => { await jest.advanceTimersByTimeAsync(29000); });
		expect(result.current.isValidating).toBe(true);
		await act(async () => { await jest.advanceTimersByTimeAsync(2000); });
		jest.useRealTimers();
		expect(result.current).toMatchObject({isValidating: false, repository: null, activeAccountId: 'a', refusedAccountId: null});
		expect(result.current.validationError).toMatch(/^Couldn't reach the server/);
	});

	test('does not close an account opened in time', async () => {
		jest.useFakeTimers();
		seed([{id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1}]);
		const {result} = renderHook(() => useAccounts());
		await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
		const {repository} = result.current;
		expect(repository).not.toBeNull();
		await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
		jest.useRealTimers();
		expect(result.current.repository).toBe(repository);
	});

	const waitForSilentServer = async (accounts: Account[]) => {
		jest.useFakeTimers();
		jest.spyOn(console, 'error').mockImplementationOnce(() => {});
		let answer: (user: AuthenticatedUser | null) => void = () => {};
		mockValidate.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
		seed(accounts);
		const {result} = renderHook(() => useAccounts());
		await act(async () => { await jest.advanceTimersByTimeAsync(31000); });
		jest.useRealTimers();
		expect(result.current).toMatchObject({isValidating: false, repository: null});
		return {result, answer: (user: AuthenticatedUser | null) => act(async () => answer(user))};
	};
	const [slow, other] = ['slow', 'other'].map((id): Account => ({id, baseUrl: `http://${id}`, method: AuthMethod.API_KEY, apiKey: id, addedAt: 1})) as [Account, Account];

	test('an account answered later still opens, when nothing was done meanwhile', async () => {
		const {result, answer} = await waitForSilentServer([slow]);
		await answer({});
		expect(result.current).toMatchObject({activeAccountId: 'slow', validationError: '', isValidating: false});
		expect(result.current.repository).not.toBeNull();
	});

	test('or says that it was refused', async () => {
		const {result, answer} = await waitForSilentServer([slow]);
		await answer(null);
		expect(result.current).toMatchObject({repository: null, refusedAccountId: 'slow', validationError: 'The server no longer accepts this API key.'});
	});

	test.each<[string, (hook: ReturnType<typeof useAccounts>) => void, string | null]>([
		['the sign-in form was opened', (hook) => hook.giveUpWaiting(), null],
		['another account was opened', (hook) => hook.switchTo('other'), 'other'],
	])('it no longer does once %s', async (_, act1, openId) => {
		const {result, answer} = await waitForSilentServer([slow, other]);
		await act(async () => act1(result.current));
		await answer({});
		expect(result.current.repository === null ? null : result.current.activeAccountId).toBe(openId);
	});

	test('does not close the account on screen while another one is awaited, nor when it is asked again', async () => {
		seed([other, slow]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		const {repository} = result.current;
		jest.useFakeTimers();
		mockValidate.mockReturnValue(new Promise(() => {}));
		act(() => result.current.switchTo('slow'));
		await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
		expect(result.current).toMatchObject({activeAccountId: 'other', isSwitching: true, validationError: ''});
		act(() => result.current.removeAccount('slow'));
		await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
		jest.useRealTimers();
		expect(result.current).toMatchObject({activeAccountId: 'other', validationError: ''});
		expect(result.current.repository).toBe(repository);
	});

	const login = (id: string, accessToken: string): Account => ({id, baseUrl: 'http://home', method: AuthMethod.USER_CREDENTIALS, email: 'me@x', accessToken, addedAt: 1});
	const copies = [login('mine', 'dead'), login('copy1', 't1'), login('copy2', 't2'), login('copy3', 't3')];

	test('gives it back after the same while when only the copies of the account are left without an answer', async () => {
		jest.useFakeTimers();
		jest.spyOn(console, 'error').mockImplementationOnce(() => {});
		mockValidate.mockImplementation(() => new Promise(() => {}));
		mockValidate.mockResolvedValueOnce(null);
		seed(copies);
		const {result} = renderHook(() => useAccounts());
		await act(async () => { await jest.advanceTimersByTimeAsync(31000); });
		jest.useRealTimers();
		// Its own session has ended, but one of the copies may still open it: not known.
		expect(result.current).toMatchObject({isValidating: false, repository: null, activeAccountId: 'mine', refusedAccountId: null});
		expect(result.current.validationError).toMatch(/^Couldn't reach the server/);
	});

	test('nor is the session said to have ended when the check of a copy fails', async () => {
		jest.spyOn(console, 'error').mockImplementationOnce(() => {});
		mockValidate.mockRejectedValue(new Error('offline'));
		mockValidate.mockResolvedValueOnce(null);
		seed(copies);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		expect(result.current).toMatchObject({repository: null, refusedAccountId: null});
		expect(result.current.validationError).toMatch(/^Couldn't reach the server/);
	});
});

describe('adding an account without an active one', () => {
	test('never reports a boot validation, which would unmount the form', async () => {
		mockValidate.mockRejectedValueOnce(new Error('server down'));
		seed([{id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1}]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		let release: (user: null) => void = () => {};
		mockValidate.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
		let submission: Promise<unknown> = Promise.resolve();
		act(() => {
			submission = result.current.addPairedAccount({baseUrl: 'http://b', email: 'q@e.fr', accessToken: 't'});
		});
		expect(result.current.isValidating).toBe(false);
		await act(async () => {
			release(null);
			await submission;
		});
		expect(await submission).toMatchObject({success: false});
	});
});

describe('addPairedAccount', () => {
	const paired = {baseUrl: 'http://immich.local', email: 'q@e.fr', accessToken: 'tok123'};

	test('stores the account and activates it when the token validates', async () => {
		const {result} = renderHook(() => useAccounts());
		let login;
		await act(async () => {
			login = await result.current.addPairedAccount(paired);
		});
		expect(login).toEqual({success: true});
		expect(result.current.accounts).toHaveLength(1);
		const account = result.current.accounts[0];
		expect(account?.method).toBe(AuthMethod.USER_CREDENTIALS);
		expect(account?.email).toBe('q@e.fr');
		expect(account?.accessToken).toBe('tok123');
		expect(result.current.activeAccountId).toBe(account?.id);
		expect(result.current.repository).not.toBeNull();
	});

	test('rejected token: no account stored, error returned', async () => {
		mockValidate.mockResolvedValue(null);
		const {result} = renderHook(() => useAccounts());
		let login;
		await act(async () => {
			login = await result.current.addPairedAccount(paired);
		});
		expect(login).toMatchObject({success: false});
		expect(result.current.accounts).toHaveLength(0);
		expect(result.current.repository).toBeNull();
	});

	test('validation network error: no account stored, error returned', async () => {
		mockValidate.mockRejectedValue(new Error('boom'));
		const {result} = renderHook(() => useAccounts());
		let login;
		await act(async () => {
			login = await result.current.addPairedAccount(paired);
		});
		expect(login).toMatchObject({success: false});
		expect(result.current.accounts).toHaveLength(0);
	});
});

describe('a request refused during the visit', () => {
	const a: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.USER_CREDENTIALS, email: 'q@e.fr', accessToken: 't', addedAt: 1};
	const b: Account = {id: 'b', baseUrl: 'http://b', method: AuthMethod.API_KEY, apiKey: 'kb', addedAt: 2};
	const openAndGetRefused = async (check: () => Promise<AuthenticatedUser | null>) => {
		seed([a, b]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		global.fetch = jest.fn(async () => ({ok: false, status: 401, statusText: '', text: async () => ''})) as unknown as typeof fetch;
		mockValidate.mockImplementationOnce(check);
		await act(async () => { await result.current.repository!.getAlbums().catch(() => {}); });
		return result;
	};

	test('closes the session when the server confirms it has ended', async () => {
		const result = await openAndGetRefused(async () => null);
		expect(result.current.repository).toBeNull();
		expect(result.current.activeAccountId).toBe('a');
		expect(result.current.refusedAccountId).toBe('a');
		expect(result.current.validationError).toMatch(/session has ended/);
	});

	test('leaves the session open when only that request was refused, or when the server cannot tell', async () => {
		const accepted = await openAndGetRefused(async () => ({}));
		expect(accepted.current.repository).not.toBeNull();
		const unreachable = await openAndGetRefused(async () => { throw new Error('offline'); });
		expect(unreachable.current.repository).not.toBeNull();
		expect(unreachable.current.validationError).toBe('');
	});

	test('several refusals at once make a single check; the next one, a new check', async () => {
		let answer: () => void = () => {};
		const result = await openAndGetRefused(() => new Promise((resolve) => { answer = () => resolve({}); }));
		mockValidate.mockClear();
		const getRefused = () => act(async () => { await result.current.repository!.getAlbums().catch(() => {}); });
		await getRefused();
		await getRefused();
		expect(mockValidate).not.toHaveBeenCalled();
		await act(async () => answer());

		mockValidate.mockResolvedValueOnce(null);
		await getRefused();
		expect(result.current.repository).toBeNull();
	});

	test('a check left without an answer does not hold back the next ones for ever', async () => {
		jest.useFakeTimers();
		try {
			seed([a]);
			const {result} = renderHook(() => useAccounts());
			await act(() => jest.advanceTimersByTimeAsync(10));
			global.fetch = jest.fn(async () => ({ok: false, status: 401, statusText: '', text: async () => ''})) as unknown as typeof fetch;
			const getRefused = () => act(async () => { await result.current.repository!.getAlbums().catch(() => {}); });
			mockValidate.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(null);
			await getRefused();
			expect(result.current.repository).not.toBeNull();
			await act(() => jest.advanceTimersByTimeAsync(31 * 1000));
			await getRefused();
			expect(result.current.repository).toBeNull();
			expect(result.current.refusedAccountId).toBe('a');
		} finally {
			jest.useRealTimers();
		}
	});

	test('the check ends with the account, and says nothing of the next one', async () => {
		const {validateAuth: realValidate} = jest.requireActual('../api/ImmichRepository');
		seed([a, b]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		const checks: AbortSignal[] = [];
		global.fetch = jest.fn((url: string, {signal}: {signal: AbortSignal}) => {
			if (!url.endsWith('/users/me')) return Promise.resolve({ok: false, status: 401, statusText: '', text: async () => ''});
			checks.push(signal);
			return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
		}) as unknown as typeof fetch;
		mockValidate.mockImplementationOnce(realValidate);
		await act(async () => { await Promise.all([1, 2, 3].map(() => result.current.repository!.getAlbums().catch(() => {}))); });
		expect(checks.map(({aborted}) => aborted)).toEqual([false]);
		await act(async () => result.current.switchTo('b'));
		expect(checks.map(({aborted}) => aborted)).toEqual([true]);
		expect(result.current).toMatchObject({activeAccountId: 'b', refusedAccountId: null, validationError: ''});
		expect(result.current.repository).not.toBeNull();
	});

	// Chromium holds back a request to an address it is still waiting for: that of the next account, on the same server.
	describe('with the check still under way, choosing another account', () => {
		const other: Account = {...b, baseUrl: a.baseUrl};
		let checks: {signal: AbortSignal; answer: (status: number) => void}[];
		const chooseOther = async (canInterrupt = true) => {
			const {validateAuth: realValidate} = jest.requireActual('../api/ImmichRepository');
			seed([a, other]);
			const {result} = renderHook(() => useAccounts());
			await waitFor(() => expect(result.current.repository).not.toBeNull());
			checks = [];
			global.fetch = jest.fn((url: string, {signal}: {signal: AbortSignal}) => {
				const answerWith = (status: number) => ({ok: status === 200, status, statusText: '', text: async () => '{}'});
				if (!url.endsWith('/users/me')) return Promise.resolve(answerWith(401));
				return new Promise((resolve, reject) => {
					checks.push({signal, answer: (status) => resolve(answerWith(status))});
					if (canInterrupt) signal.addEventListener('abort', () => reject(new Error('aborted')));
				});
			}) as unknown as typeof fetch;
			mockValidate.mockImplementation(realValidate);
			await getRefused(result);
			expect(checks).toHaveLength(1);
			await act(async () => result.current.switchTo('b'));
			return result;
		};
		const getRefused = (result: {current: ReturnType<typeof useAccounts>}) => act(async () => { await result.current.repository!.getAlbums().catch(() => {}); });
		const answer = (check: number, status: number) => act(async () => checks[check]!.answer(status));

		test('ends it at once, which says nothing of the account still on screen', async () => {
			const result = await chooseOther();
			expect(checks.map(({signal}) => signal.aborted)).toEqual([true, false]);
			expect(result.current).toMatchObject({activeAccountId: 'a', refusedAccountId: null, validationError: '', isSwitching: true});
			expect(result.current.repository).not.toBeNull();

			// Nor does this account ask for another one meanwhile, whose answer would count for nothing.
			await getRefused(result);
			expect(checks).toHaveLength(2);
			await answer(1, 200);
			expect(result.current).toMatchObject({activeAccountId: 'b', refusedAccountId: null, validationError: '', isSwitching: false});
		});

		test.each<[string, (hook: {current: ReturnType<typeof useAccounts>}) => Promise<void>]>([
			['the other one fails', async (hook) => {
				await answer(1, 502);
				await act(async () => hook.current.switchTo('a'));
			}],
			['the other one is removed', (hook) => act(async () => hook.current.removeAccount('b'))],
		])('then back to the first one, as %s: the end of its session is found', async (_, goBack) => {
			const result = await chooseOther();
			await goBack(result);
			expect(checks).toHaveLength(3);
			await answer(2, 401);
			expect(result.current).toMatchObject({activeAccountId: 'a', repository: null, refusedAccountId: 'a'});
			expect(result.current.validationError).toMatch(/session has ended/);
		});

		test('then back to the first one, still accepted: its next refusal is checked again', async () => {
			const result = await chooseOther();
			await act(async () => result.current.switchTo('a'));
			// Nor does what was asked about the other one hold this one back.
			expect(checks.map(({signal}) => signal.aborted)).toEqual([true, true, false]);
			await answer(2, 200);
			expect(result.current).toMatchObject({activeAccountId: 'a', refusedAccountId: null, isValidating: false});
			await getRefused(result);
			await answer(3, 401);
			expect(result.current).toMatchObject({repository: null, refusedAccountId: 'a'});
		});

		test('on webOS 4, which cannot interrupt it, its late refusal closes nothing', async () => {
			const result = await chooseOther(false);
			await answer(0, 401);
			expect(result.current).toMatchObject({activeAccountId: 'a', refusedAccountId: null, validationError: ''});
			expect(result.current.repository).not.toBeNull();
			await answer(1, 200);
			expect(result.current).toMatchObject({activeAccountId: 'b', refusedAccountId: null});
		});
	});

	test('is ignored once another account is being opened', async () => {
		let confirmEnd: () => void = () => {};
		const result = await openAndGetRefused(() => new Promise((resolve) => { confirmEnd = () => resolve(null); }));
		await act(async () => result.current.switchTo('b'));
		await act(async () => confirmEnd());
		expect(result.current.activeAccountId).toBe('b');
		expect(result.current.repository).not.toBeNull();
	});
});

describe('signing in again', () => {
	const expired: Account = {id: 'old', baseUrl: 'http://immich.local', method: AuthMethod.USER_CREDENTIALS, email: 'q@e.fr', accessToken: 'dead', addedAt: 1};
	const paired = {baseUrl: 'http://immich.local/', email: 'Q@e.fr', accessToken: 'fresh'};
	const signInAgain = async (accounts: Account[], defaultAccountId?: string) => {
		mockValidate.mockResolvedValueOnce(null);
		seed(accounts, {defaultAccountId});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		await act(async () => { await result.current.addPairedAccount(paired); });
		return result;
	};

	test('renews the stored account and opens a new session on it', async () => {
		const result = await signInAgain([expired], 'old');
		expect(result.current.accounts).toEqual([{...expired, accessToken: 'fresh'}]);
		expect(result.current.activeAccountId).toBe('old');
		expect(result.current.repository).not.toBeNull();
		const {sessionId} = result.current;
		await act(async () => { await result.current.addPairedAccount({...paired, accessToken: 'fresher'}); });
		expect(result.current.activeAccountId).toBe('old');
		expect(result.current.sessionId).not.toBe(sessionId);
	});

	test('the next launch opens the default account again', async () => {
		await signInAgain([expired], 'old');
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		expect(result.current.activeAccountId).toBe('old');
	});

	describe('with a key', () => {
		const SERVER = 'http://immich.local';
		const key = (id: string, apiKey: string, userId?: string): Account => ({id, baseUrl: SERVER, method: AuthMethod.API_KEY, apiKey, userId, addedAt: 1});
		const mum = {id: 'mum-id', email: 'Mum@x'};
		const enterKeyFor = async (account: Account, owner: AuthenticatedUser) => {
			mockValidate.mockResolvedValueOnce(null);
			seed([account], {defaultAccountId: account.id});
			global.fetch = jest.fn(async () => ({ok: true, status: 200, text: async () => JSON.stringify(owner)})) as unknown as typeof fetch;
			const {result} = renderHook(() => useAccounts());
			await waitFor(() => expect(result.current.isValidating).toBe(false));
			await act(async () => { await result.current.addAccount({method: AuthMethod.API_KEY, baseUrl: SERVER, apiKey: 'new'}, account.id); });
			expect(result.current.repository).not.toBeNull();
			return result.current;
		};

		test.each([
			['key of the same user', key('card', 'dead', 'mum-id'), {apiKey: 'new', userId: 'mum-id'}],
			['password account of the same user, not opened since 1.7.3', {...expired, id: 'card', email: 'mum@x'}, {email: 'mum@x', apiKey: 'new', userId: 'mum-id'}],
		])('%s: takes the place of the dead sign-in', async (_, account, expected) => {
			const {accounts, activeAccountId, defaultAccountId} = await enterKeyFor(account, mum);
			expect(accounts).toHaveLength(1);
			expect(defaultAccountId).toBe('card');
			expect(accounts[0]).toMatchObject({id: 'card', method: AuthMethod.API_KEY, ...expected});
			expect(activeAccountId).toBe('card');
		});

		test.each([
			['key of somebody else', key('card', 'dead', 'dad-id'), mum, true],
			['password account of somebody else', {...expired, id: 'card', email: 'dad@x'}, mum, true],
			// The next launch would be refused again.
			['key whose user was never known', key('card', 'dead'), mum, false],
			['user the server does not tell', key('card', 'dead', 'mum-id'), {}, true],
		])('%s: one more account, the card is left as it was', async (_, account, owner, isStillDefault) => {
			const {accounts, activeAccountId, defaultAccountId} = await enterKeyFor(account, owner);
			expect(defaultAccountId).toBe(isStillDefault ? 'card' : accounts[1]!.id);
			expect(accounts).toHaveLength(2);
			expect(JSON.stringify(accounts[0])).toBe(JSON.stringify(account));
			expect(accounts[1]).toMatchObject({apiKey: 'new'});
			expect(activeAccountId).toBe(accounts[1]!.id);
		});

		test('a password sign-in keeps the user the server names, for the key entered later', async () => {
			global.fetch = jest.fn(async () => ({ok: true, status: 201, text: async () => '{"accessToken":"t","userId":"mum-id"}'})) as unknown as typeof fetch;
			const {result} = renderHook(() => useAccounts());
			await act(async () => { await result.current.addAccount({method: AuthMethod.USER_CREDENTIALS, baseUrl: SERVER, email: 'mum@x', password: 'p'}); });
			expect(result.current.accounts).toMatchObject([{email: 'mum@x', accessToken: 't', userId: 'mum-id'}]);
		});

		test('the user of an account is learnt when it opens, once, and not at the cost of opening it', async () => {
			mockValidate.mockResolvedValue(mum);
			seed([key('card', 'k')]);
			const open = async () => {
				const {result, unmount} = renderHook(() => useAccounts());
				await waitFor(() => expect(result.current.repository).not.toBeNull());
				unmount();
				return JSON.parse(localStorage.getItem('immich_accounts')!).accounts;
			};
			const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('QuotaExceededError'); });
			jest.spyOn(console, 'error').mockImplementationOnce(() => {});
			expect(await open()).toEqual([key('card', 'k')]);
			expect(await open()).toEqual([key('card', 'k', 'mum-id')]);
			await open();
			expect(write).toHaveBeenCalledTimes(2);
			write.mockRestore();
		});
	});
});

describe('copies of an account left by versions before 1.7.3', () => {
	const copy = (id: string, accessToken: string, email = 'q@e.fr'): Account => ({id, baseUrl: 'http://immich.local', method: AuthMethod.USER_CREDENTIALS, email, accessToken, addedAt: 1});
	const launch = async (accounts: Account[]) => {
		mockValidate.mockImplementation(async (client) => (JSON.stringify(client).indexOf('live') >= 0 ? {} : null));
		seed(accounts, {defaultAccountId: 'default'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		return result;
	};

	test('the default one, expired, opens with the session of the one signed in since', async () => {
		const result = await launch([copy('default', 'dead'), copy('second', 'dead too'), copy('third', 'live')]);
		expect(result.current.repository).not.toBeNull();
		expect(result.current.activeAccountId).toBe('default');
		expect(result.current.validationError).toBe('');
		expect(result.current.accounts).toEqual([copy('default', 'live'), copy('second', 'live'), copy('third', 'live')]);
	});

	test('one removed while the others are tried is left alone', async () => {
		let answer: (user: null) => void = () => {};
		mockValidate.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; })).mockResolvedValue(null);
		seed([copy('default', 'dead default'), copy('third', 'dead third'), copy('second', 'dead second')], {defaultAccountId: 'default'});
		const {result} = renderHook(() => useAccounts());
		act(() => result.current.removeAccount('third'));
		await act(async () => answer(null));
		const tokens = mockValidate.mock.calls.map(([client]) => /dead (\w+)/.exec(JSON.stringify(client))?.[1]);
		expect(tokens).toEqual(['default', 'second']);
	});

	test('the session of somebody else on the same server is not borrowed', async () => {
		const accounts = [copy('default', 'dead'), copy('other', 'live', 'you@e.fr')];
		const result = await launch(accounts);
		expect(result.current.repository).toBeNull();
		expect(result.current.validationError).toMatch(/session has ended/);
		expect(result.current.accounts).toEqual(accounts);
	});

	test.each([
		['the copy says so', 'dad-id', {}],
		['the server says so', undefined, {id: 'dad-id'}],
	])('nor is the one of somebody given the same email since: %s', async (_, userId, owner) => {
		const accounts = [{...copy('default', 'dead'), userId: 'mum-id'}, {...copy('other', 'live'), userId}];
		mockValidate.mockImplementation(async (client) => (JSON.stringify(client).indexOf('live') >= 0 ? owner : null));
		seed(accounts, {defaultAccountId: 'default'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		expect(result.current.repository).toBeNull();
		expect(result.current.validationError).toMatch(/session has ended/);
		expect(JSON.stringify(result.current.accounts)).toBe(JSON.stringify(accounts));
	});
});

describe('when the TV cannot store the accounts', () => {
	const a: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'ka', addedAt: 1};
	const b: Account = {id: 'b', baseUrl: 'http://b', method: AuthMethod.API_KEY, apiKey: 'kb', addedAt: 2};
	let write: jest.SpyInstance;
	beforeEach(() => {
		jest.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => jest.restoreAllMocks());
	const openOn = async (accounts: Account[]) => {
		seed(accounts);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.repository).not.toBeNull());
		write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
		return result;
	};

	test('signing out closes the account all the same', async () => {
		const result = await openOn([a]);
		act(() => result.current.removeAccount('a'));
		expect(write).toHaveBeenCalled();
		expect(result.current).toMatchObject({accounts: [], activeAccountId: null, repository: null});
	});

	test('and the next one opens, the closed one being gone for this visit', async () => {
		const result = await openOn([a, b]);
		await act(async () => result.current.removeAccount('a'));
		expect(result.current).toMatchObject({accounts: [b], activeAccountId: 'b'});
		expect(result.current.repository).not.toBeNull();
		act(() => result.current.setAsDefault('b'));
		expect(result.current.accounts).toEqual([b]);
	});

	test('a new account opens and stays in the list for this visit', async () => {
		const result = await openOn([a]);
		await act(async () => { await result.current.addPairedAccount({baseUrl: 'http://c', email: 'c@x', accessToken: 't'}); });
		const added = result.current.accounts[1]!.id;
		expect(result.current.activeAccountId).toBe(added);
		await act(async () => result.current.switchTo('a'));
		await act(async () => result.current.switchTo(added));
		expect(result.current.activeAccountId).toBe(added);
		expect(result.current.repository).not.toBeNull();
	});
});

describe('what a failed sign-in tells', () => {
	const byPassword = {method: AuthMethod.USER_CREDENTIALS as const, baseUrl: 'http://immich.local', email: 'q@e.fr', password: 'p'};
	const byKey = {method: AuthMethod.API_KEY as const, baseUrl: 'http://immich.local', apiKey: 'k'};
	const answers = (status: number, body: string) => async () => ({ok: status < 400, status, statusText: '', text: async () => body});
	const noAnswer = async () => { throw new TypeError('Failed to fetch'); };
	const message = async (input: AuthFormPayload, server: () => Promise<unknown>) => {
		global.fetch = jest.fn(server) as unknown as typeof fetch;
		const {result} = renderHook(() => useAccounts());
		let outcome: AuthSubmitResult | undefined;
		await act(async () => { outcome = await result.current.addAccount(input); });
		expect(result.current.accounts).toHaveLength(0);
		return (outcome as {errorMessage?: string}).errorMessage;
	};

	// The bodies are the ones Immich 2.7.5 and 4.0.1 send.
	test.each<[string, AuthFormPayload, () => Promise<unknown>, RegExp]>([
		['wrong password', byPassword, answers(401, '{"message":"Incorrect email or password"}'), /^Invalid email or password$/],
		['password sign-in turned off', byPassword, answers(401, '{"message":"Password login has been disabled"}'), /doesn't accept passwords.*API key/],
		['malformed email', byPassword, answers(400, '{"message":["email must be an email"]}'), /^Server returned 400\. Check the email address/],
		['wrong key', byKey, answers(401, '{"message":"Invalid API key"}'), /^Invalid API key$/],
		['key without a permission', byKey, answers(403, '{"message":"Missing required permission: user.read"}'), /^Server returned 403: Missing required permission: user\.read$/],
		['error page of a proxy', byKey, answers(502, '<html>Bad gateway</html>'), /^Server returned 502$/],
		['web page instead of Immich', byKey, answers(200, '<!doctype html><title>Sign in</title>'), /answered, but not like Immich/],
		['web page instead of Immich, by password', byPassword, answers(200, '<!doctype html>'), /answered, but not like Immich/],
		['sign-in without a token', byPassword, answers(200, '{}'), /answered, but not like Immich/],
		['no answer', byKey, noAnswer, /^Couldn't reach the server.*\(CORS\)\.$/],
		['no answer over https', {...byKey, baseUrl: 'https://immich.local'}, noAnswer, /certificate \(not self-signed\).*\(CORS\)\.$/],
	])('%s', async (_, input, server, expected) => {
		expect(await message(input, server)).toMatch(expected);
	});

	test('a stored account whose server is down does not blame CORS', async () => {
		mockValidate.mockRejectedValue(new APIError('Network error'));
		seed([{id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1}]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.validationError).toMatch(/^Couldn't reach the server\. Check that it is running/));
		expect(result.current.validationError).not.toMatch(/CORS/);
	});
});

describe('setAsDefault', () => {
	const a: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'ka', addedAt: 1};
	const b: Account = {id: 'b', baseUrl: 'http://b', method: AuthMethod.API_KEY, apiKey: 'kb', addedAt: 2};

	test('updates defaultAccountId', async () => {
		seed([a, b]);
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.isValidating).toBe(false));
		act(() => result.current.setAsDefault('b'));
		expect(result.current.defaultAccountId).toBe('b');
	});

	test('clears defaultAccountId with null', async () => {
		seed([a], {defaultAccountId: 'a'});
		const {result} = renderHook(() => useAccounts());
		await waitFor(() => expect(result.current.defaultAccountId).toBe('a'));
		act(() => result.current.setAsDefault(null));
		expect(result.current.defaultAccountId).toBeNull();
	});
});
