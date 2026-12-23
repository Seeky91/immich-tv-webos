import {apiBaseUrl} from '../api/client';
import {AuthMethod} from '../api/types';
import {randomId} from './uuid';

export interface Account {
	id: string;
	baseUrl: string;
	method: AuthMethod;
	email?: string;
	accessToken?: string;
	apiKey?: string;
	// Whose account it is on its server, known once the account has opened (since 1.7.3): a key alone
	// doesn't tell. Older versions ignore it.
	userId?: string;
	addedAt: number;
}

export interface AccountsStore {
	version: 2;
	accounts: Account[];
	defaultAccountId: string | null;
	lastActiveAccountId: string | null;
}

const ACCOUNTS_KEY = 'immich_accounts';
const LEGACY_KEY = 'immich_auth_config';

const emptyStore = (): AccountsStore => ({
	version: 2,
	accounts: [],
	defaultAccountId: null,
	lastActiveAccountId: null,
});

interface LegacyConfig {
	baseUrl: string;
	method?: AuthMethod;
	apiKey?: string;
	email?: string;
	accessToken?: string;
}

const migrateLegacy = (legacy: LegacyConfig): AccountsStore | null => {
	if (!legacy.baseUrl) return null;
	let method = legacy.method;
	if (!method && legacy.apiKey) method = AuthMethod.API_KEY;
	if (!method) return null;
	const id = randomId();
	const account: Account = {
		id,
		baseUrl: legacy.baseUrl,
		method,
		email: legacy.email,
		accessToken: legacy.accessToken,
		apiKey: legacy.apiKey,
		addedAt: Date.now(),
	};
	return {version: 2, accounts: [account], defaultAccountId: id, lastActiveAccountId: id};
};

export function readAccountsStore(): AccountsStore {
	const raw = localStorage.getItem(ACCOUNTS_KEY);
	if (raw) {
		try {
			const parsed = JSON.parse(raw) as Record<string, unknown>;
			if (parsed && parsed['version'] === 2 && Array.isArray(parsed['accounts'])) {
				return parsed as unknown as AccountsStore;
			}
		} catch (e) {
			console.error('[accountsStore] failed to parse store, falling back', e);
		}
	}

	const legacyRaw = localStorage.getItem(LEGACY_KEY);
	if (legacyRaw) {
		let legacy: LegacyConfig | null = null;
		try {
			legacy = JSON.parse(legacyRaw) as LegacyConfig;
		} catch (e) {
			console.error('[accountsStore] legacy config is unparseable, discarding', e);
			localStorage.removeItem(LEGACY_KEY);
		}

		if (legacy) {
			const migrated = migrateLegacy(legacy);
			if (migrated) {
				try {
					writeAccountsStore(migrated);
					localStorage.removeItem(LEGACY_KEY);
					return migrated;
				} catch (e) {
					console.error('[accountsStore] failed to write migrated store, keeping legacy key', e);
					// Do NOT remove legacy. Return the in-memory migrated store so the session works;
					// the next boot will retry the migration.
					return migrated;
				}
			}
			// Valid JSON but no usable account — discard.
			localStorage.removeItem(LEGACY_KEY);
		}
	}

	return emptyStore();
}

export function writeAccountsStore(store: AccountsStore): void {
	localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(store));
}

const isSameServer = (a: Account, b: Account): boolean => {
	const [serverA, serverB] = [a, b].map(({baseUrl}) => apiBaseUrl(baseUrl).replace(/^https?:\/\/[^/]+/i, (host) => host.toLowerCase()));
	return serverA === serverB;
};

// Immich lowercases emails itself.
const isSameEmail = (a?: string, b?: string): boolean => !!a && a.trim().toLowerCase() === b?.trim().toLowerCase();

// Known for certain, on the same server: an email may be given to another person, or name another one
// after the server was installed again.
export const isSomebodyElse = (a: Account, b: Account): boolean => !!a.userId && !!b.userId && a.userId !== b.userId;

// Same server and same email, or same API key.
export const isSameLogin = (a: Account, b: Account): boolean => {
	if (a.method !== b.method || !isSameServer(a, b) || isSomebodyElse(a, b)) return false;
	return a.method === AuthMethod.API_KEY ? a.apiKey === b.apiKey : isSameEmail(a.email, b.email);
};

/**
 * Stores the account that just signed in; the one to open is the store's last active account.
 * An account already listed is renewed under its own id: a second entry would leave the default, and so
 * every launch, on the dead session. Versions before 1.7.3 did add one, so all the copies are renewed.
 * `renewedId` is the account the user was asked to sign in to again, if any. It takes another kind of
 * sign-in, or a new key, only when its server says it is the same person (`email`: the one it gave for
 * the key): otherwise, or in doubt, that is one more account. The default then leaves a refused account
 * whose user was never known: it would be refused again at every launch.
 */
export function storeSignIn(store: AccountsStore, account: Account, renewedId: string | null = null, email = account.email): AccountsStore {
	let openedId: string | null = null;
	const accounts = store.accounts.map((stored) => {
		const isLogin = isSameLogin(stored, account);
		const isSamePerson = (!!stored.userId && stored.userId === account.userId) || (isSameEmail(stored.email, email) && !isSomebodyElse(stored, account));
		const isRenewed = stored.id === renewedId && isSameServer(stored, account) && isSamePerson;
		if (!isLogin && !isRenewed) return stored;
		if (!openedId || stored.id === renewedId) openedId = stored.id;
		return isLogin
			? {...stored, accessToken: account.accessToken, userId: account.userId ?? stored.userId}
			: {...account, id: stored.id, baseUrl: stored.baseUrl, email: account.email ?? stored.email, addedAt: stored.addedAt};
	});
	const openId = openedId ?? account.id;
	const renewed = store.accounts.find(a => a.id === renewedId && a.id !== openId && isSameServer(a, account));
	const isDeadDefault = !!renewed && !renewed.userId && !renewed.email && renewedId === store.defaultAccountId;
	return {
		...store,
		accounts: openedId ? accounts : [...accounts, account],
		defaultAccountId: isDeadDefault ? openId : store.defaultAccountId,
		lastActiveAccountId: openId,
	};
}

export function setUserInStore(store: AccountsStore, id: string, userId?: string): AccountsStore {
	return {...store, accounts: store.accounts.map(a => (a.id === id ? {...a, userId} : a))};
}

export function removeAccountFromStore(store: AccountsStore, id: string): AccountsStore {
	const accounts = store.accounts.filter(a => a.id !== id);
	const sortedRemaining = [...accounts].sort((a, b) => b.addedAt - a.addedAt);
	return {
		...store,
		accounts,
		defaultAccountId: store.defaultAccountId === id ? null : store.defaultAccountId,
		lastActiveAccountId:
			store.lastActiveAccountId === id ? (sortedRemaining[0]?.id ?? null) : store.lastActiveAccountId,
	};
}

export function setDefaultInStore(store: AccountsStore, id: string | null): AccountsStore {
	return {...store, defaultAccountId: id};
}

export function setLastActiveInStore(store: AccountsStore, id: string): AccountsStore {
	return {...store, lastActiveAccountId: id};
}
