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

const isSameLogin = (a: Account, b: Account): boolean => {
	if (a.method !== b.method || !isSameServer(a, b)) return false;
	if (a.method === AuthMethod.API_KEY) return a.apiKey === b.apiKey;
	// Immich lowercases emails itself.
	return !!a.email && a.email.trim().toLowerCase() === b.email?.trim().toLowerCase();
};

/**
 * Stores the account that just signed in; the one to open is the store's last active account.
 * An account already listed is renewed under its own id: a second entry would leave the default, and so
 * every launch, on the dead session. Versions before 1.7.3 did add one, so all the copies are renewed.
 * `refusedId`: the account its server has just refused, if any.
 */
export function storeSignIn(store: AccountsStore, account: Account, refusedId: string | null): AccountsStore {
	const known = store.accounts.filter(a => isSameLogin(a, account));
	const opened = known.find(a => a.id === refusedId) ?? known[0];
	if (opened) {
		return {
			...store,
			accounts: store.accounts.map(a => (known.includes(a) ? {...a, accessToken: account.accessToken} : a)),
			lastActiveAccountId: opened.id,
		};
	}
	// Nothing says whose an API key is: the new one is taken for the replacement of the default account
	// that no longer opens. The old entry stays listed.
	const refusedDefault = store.accounts.find(a => a.id === refusedId && a.id === store.defaultAccountId);
	const isReplacement =
		!!refusedDefault &&
		isSameServer(refusedDefault, account) &&
		[refusedDefault, account].some(a => a.method === AuthMethod.API_KEY);
	return {
		...store,
		accounts: [...store.accounts, account],
		defaultAccountId: isReplacement ? account.id : store.defaultAccountId,
		lastActiveAccountId: account.id,
	};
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
