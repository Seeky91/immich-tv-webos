import {AuthMethod} from '../api/types';
import {
	readAccountsStore,
	writeAccountsStore,
	storeSignIn,
	removeAccountFromStore,
	setDefaultInStore,
	setLastActiveInStore,
	type AccountsStore,
	type Account,
} from './accountsStore';

const ACCOUNTS_KEY = 'immich_accounts';
const LEGACY_KEY = 'immich_auth_config';

beforeEach(() => {
	localStorage.clear();
});

describe('readAccountsStore', () => {
	test('returns empty store when nothing in localStorage', () => {
		const store = readAccountsStore();
		expect(store).toEqual({version: 2, accounts: [], defaultAccountId: null, lastActiveAccountId: null});
	});

	test('returns the parsed store when present and valid', () => {
		const acc: Account = {
			id: 'abc',
			baseUrl: 'http://x',
			method: AuthMethod.API_KEY,
			apiKey: 'k',
			addedAt: 123,
		};
		localStorage.setItem(
			ACCOUNTS_KEY,
			JSON.stringify({version: 2, accounts: [acc], defaultAccountId: null, lastActiveAccountId: 'abc'}),
		);
		expect(readAccountsStore()).toEqual({
			version: 2,
			accounts: [acc],
			defaultAccountId: null,
			lastActiveAccountId: 'abc',
		});
	});

	test('migrates legacy USER_CREDENTIALS singleton into a one-account store', () => {
		localStorage.setItem(
			LEGACY_KEY,
			JSON.stringify({
				baseUrl: 'http://legacy',
				method: AuthMethod.USER_CREDENTIALS,
				email: 'old@example.com',
				accessToken: 'tok',
			}),
		);
		const store = readAccountsStore();
		expect(store.accounts).toHaveLength(1);
		const migrated = store.accounts[0];
		if (!migrated) throw new Error('expected migrated account');
		expect(migrated.baseUrl).toBe('http://legacy');
		expect(migrated.email).toBe('old@example.com');
		expect(migrated.accessToken).toBe('tok');
		expect(migrated.method).toBe(AuthMethod.USER_CREDENTIALS);
		expect(typeof migrated.id).toBe('string');
		expect(store.defaultAccountId).toBe(migrated.id);
		expect(store.lastActiveAccountId).toBe(migrated.id);
		expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
		expect(localStorage.getItem(ACCOUNTS_KEY)).not.toBeNull();
	});

	test('migrates legacy API_KEY singleton into a one-account store', () => {
		localStorage.setItem(
			LEGACY_KEY,
			JSON.stringify({baseUrl: 'http://k', method: AuthMethod.API_KEY, apiKey: 'kk'}),
		);
		const store = readAccountsStore();
		expect(store.accounts).toHaveLength(1);
		const first = store.accounts[0];
		if (!first) throw new Error('expected migrated account');
		expect(first.apiKey).toBe('kk');
		expect(first.method).toBe(AuthMethod.API_KEY);
	});

	test('discards invalid legacy entry and returns empty store', () => {
		localStorage.setItem(LEGACY_KEY, '{not json');
		const store = readAccountsStore();
		expect(store.accounts).toEqual([]);
	});

	test('discards valid-but-incomplete legacy entry (no baseUrl) and returns empty store', () => {
		localStorage.setItem(LEGACY_KEY, JSON.stringify({method: AuthMethod.API_KEY}));
		const store = readAccountsStore();
		expect(store.accounts).toEqual([]);
		expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
	});

	test('keeps legacy key when writeAccountsStore throws (e.g. QuotaExceededError)', () => {
		localStorage.setItem(
			LEGACY_KEY,
			JSON.stringify({baseUrl: 'http://k', method: AuthMethod.API_KEY, apiKey: 'kk'}),
		);
		const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
			throw new Error('QuotaExceededError');
		});
		try {
			const store = readAccountsStore();
			// In-memory migration still returns the migrated store so the current session can proceed.
			expect(store.accounts).toHaveLength(1);
			// Legacy key MUST still be present for the next boot to retry.
			expect(localStorage.getItem(LEGACY_KEY)).not.toBeNull();
		} finally {
			spy.mockRestore();
		}
	});
});

describe('mutators', () => {
	const base: AccountsStore = {version: 2, accounts: [], defaultAccountId: null, lastActiveAccountId: null};
	const a: Account = {id: 'a', baseUrl: 'http://a', method: AuthMethod.API_KEY, apiKey: 'ka', addedAt: 1};
	const b: Account = {id: 'b', baseUrl: 'http://b', method: AuthMethod.API_KEY, apiKey: 'kb', addedAt: 2};

	test('storeSignIn appends a new account and sets lastActive', () => {
		const next = storeSignIn(base, a);
		expect(next.accounts).toEqual([a]);
		expect(next.lastActiveAccountId).toBe('a');
		expect(next.defaultAccountId).toBeNull();
	});

	test('storeSignIn preserves existing default', () => {
		const initial = {...base, accounts: [a], defaultAccountId: 'a', lastActiveAccountId: 'a'};
		const next = storeSignIn(initial, b);
		expect(next.defaultAccountId).toBe('a');
		expect(next.lastActiveAccountId).toBe('b');
	});

	describe('storeSignIn on a server already in the list', () => {
		const SERVER = 'http://immich.local:2283';
		const login = (id: string, email: string, accessToken: string, baseUrl = SERVER): Account => ({
			id,
			baseUrl,
			method: AuthMethod.USER_CREDENTIALS,
			email,
			accessToken,
			addedAt: 1,
		});
		const key = (id: string, apiKey: string, baseUrl = SERVER): Account => ({id, baseUrl, method: AuthMethod.API_KEY, apiKey, addedAt: 1});
		const of = (accounts: Account[], defaultAccountId: string | null = null): AccountsStore => ({...base, accounts, defaultAccountId, lastActiveAccountId: accounts[0]!.id});

		test('same email: renews the entry in place, however the address was typed', () => {
			const next = storeSignIn(of([login('old', 'me@x', 'dead'), a], 'old'), login('new', 'Me@X', 'fresh', 'HTTP://Immich.local:2283/api/'));
			expect(next).toEqual({...of([login('old', 'me@x', 'fresh'), a], 'old'), lastActiveAccountId: 'old'});
		});

		test('copies left by older versions are all renewed and none is removed', () => {
			const next = storeSignIn(of([login('copy1', 'me@x', 'dead'), login('copy2', 'me@x', 'valid')], 'copy2'), login('new', 'me@x', 'fresh'), 'copy2');
			expect(next.accounts).toEqual([login('copy1', 'me@x', 'fresh'), login('copy2', 'me@x', 'fresh')]);
			expect(next.lastActiveAccountId).toBe('copy2');
		});

		test.each([
			['another person on the same server', login('new', 'you@x', 't')],
			['another server', login('new', 'me@x', 't', 'http://other.local')],
			['another port', login('new', 'me@x', 't', 'http://immich.local')],
			['a key for another server', key('new', 'k', 'http://other.local')],
		])('%s gets its own entry, even from the form of a listed account', (_, account) => {
			const next = storeSignIn(of([login('old', 'me@x', 'dead')], 'old'), account, 'old');
			expect(next.accounts).toEqual([login('old', 'me@x', 'dead'), account]);
			expect(next.defaultAccountId).toBe('old');
			expect(next.lastActiveAccountId).toBe('new');
		});

		test('the path of an address is case-sensitive', () => {
			const next = storeSignIn(of([login('old', 'me@x', 'dead', `${SERVER}/Home`)]), login('new', 'me@x', 't', `${SERVER}/home`));
			expect(next.accounts).toHaveLength(2);
		});

		test('a new key replaces the one of the account it was entered for, when it is the same person', () => {
			const mine = {...key('mine', 'dead'), userId: 'me'};
			const next = storeSignIn(of([mine, key('yours', 'k2')], 'mine'), {...key('new', 'k'), userId: 'me'}, 'mine');
			expect(next).toEqual({...of([{...mine, apiKey: 'k'}, key('yours', 'k2')], 'mine'), lastActiveAccountId: 'mine'});
		});

		test.each([
			['somebody else', 'mum', 'dad', 'card'],
			['a card whose user is unknown', undefined, 'me', 'new'],
			['a key whose user is unknown', 'me', undefined, 'card'],
			['both unknown', undefined, undefined, 'new'],
		])('a new key of %s is one more account', (_, cardUser, keyUser, defaultId) => {
			const card = {...key('card', 'dead'), userId: cardUser};
			const added = {...key('new', 'k'), userId: keyUser};
			const next = storeSignIn(of([card], 'card'), added, 'card');
			expect(next).toEqual({...of([card, added], defaultId), lastActiveAccountId: 'new'});
		});

		test.each([
			['it is not the default one', key('new', 'k'), 'card', 'other'],
			['the key is for another server', key('new', 'k', 'http://other.local'), 'card', 'card'],
			['the key is entered as another account', key('new', 'k'), null, 'card'],
		])('a refused card of unknown user leaves the default alone when %s', (_, added, renewedId, defaultId) => {
			const cards = [key('card', 'dead'), key('other', 'k2')];
			expect(storeSignIn(of(cards, defaultId), added, renewedId).defaultAccountId).toBe(defaultId);
		});

		test('a new key added as another account leaves the listed ones alone', () => {
			const next = storeSignIn(of([key('old', 'dead')], 'old'), key('new', 'k'));
			expect(next.accounts).toEqual([key('old', 'dead'), key('new', 'k')]);
			expect(next.defaultAccountId).toBe('old');
		});

		test('an account can move from a password to a key and back, under the same name', () => {
			const withKey = storeSignIn(of([login('me', 'me@x', 'dead')], 'me'), {...key('new', 'k'), userId: 'u'}, 'me', 'Me@x');
			expect(withKey.accounts).toEqual([{...key('me', 'k'), email: 'me@x', userId: 'u'}]);
			expect(storeSignIn(withKey, login('new', 'me@x', 'fresh'), 'me').accounts).toEqual([login('me', 'me@x', 'fresh')]);
		});

		test('an email changed on the server is still the same person', () => {
			const next = storeSignIn(of([{...login('me', 'old@x', 'dead'), userId: 'u'}], 'me'), {...login('new', 'new@x', 'fresh'), userId: 'u'}, 'me');
			expect(next.accounts).toEqual([{...login('me', 'new@x', 'fresh'), userId: 'u'}]);
		});

		test('the same email given to somebody else since is another account, even from the form of the first', () => {
			const mum = {...login('mum', 'me@x', 'dead'), userId: 'mum'};
			const dad = {...login('new', 'me@x', 't'), userId: 'dad'};
			expect(storeSignIn(of([mum], 'mum'), dad, 'mum').accounts).toEqual([mum, dad]);
			const dadsKey = {...key('new', 'k'), userId: 'dad'};
			expect(storeSignIn(of([mum], 'mum'), dadsKey, 'mum', 'me@x').accounts).toEqual([mum, dadsKey]);
		});

		test('same API key: no second entry', () => {
			const next = storeSignIn(of([key('old', 'k')]), key('new', 'k'));
			expect(next.accounts).toEqual([key('old', 'k')]);
			expect(next.lastActiveAccountId).toBe('old');
		});
	});

	test('removeAccountFromStore drops the account and clears defaults pointing at it', () => {
		const initial: AccountsStore = {
			version: 2,
			accounts: [a, b],
			defaultAccountId: 'a',
			lastActiveAccountId: 'a',
		};
		const next = removeAccountFromStore(initial, 'a');
		expect(next.accounts).toEqual([b]);
		expect(next.defaultAccountId).toBeNull();
		expect(next.lastActiveAccountId).toBe('b');
	});

	test('removeAccountFromStore on empty list leaves both ids null', () => {
		const initial: AccountsStore = {version: 2, accounts: [a], defaultAccountId: 'a', lastActiveAccountId: 'a'};
		const next = removeAccountFromStore(initial, 'a');
		expect(next.accounts).toEqual([]);
		expect(next.defaultAccountId).toBeNull();
		expect(next.lastActiveAccountId).toBeNull();
	});

	test('setDefaultInStore sets and clears', () => {
		const initial: AccountsStore = {version: 2, accounts: [a, b], defaultAccountId: null, lastActiveAccountId: 'a'};
		expect(setDefaultInStore(initial, 'b').defaultAccountId).toBe('b');
		expect(setDefaultInStore(initial, null).defaultAccountId).toBeNull();
	});

	test('setLastActiveInStore updates only that field', () => {
		const initial: AccountsStore = {version: 2, accounts: [a, b], defaultAccountId: 'a', lastActiveAccountId: 'a'};
		const next = setLastActiveInStore(initial, 'b');
		expect(next.lastActiveAccountId).toBe('b');
		expect(next.defaultAccountId).toBe('a');
	});
});

describe('writeAccountsStore', () => {
	test('serializes to localStorage', () => {
		const store: AccountsStore = {
			version: 2,
			accounts: [{id: 'x', baseUrl: 'http://x', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 7}],
			defaultAccountId: 'x',
			lastActiveAccountId: 'x',
		};
		writeAccountsStore(store);
		expect(JSON.parse(localStorage.getItem(ACCOUNTS_KEY)!)).toEqual(store);
	});
});
