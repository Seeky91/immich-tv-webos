import {useState, useEffect, useCallback, useMemo, useRef} from 'react';
import {APIClient, unexpectedAnswer} from '../api/client';
import {ImmichRepository, fetchCurrentUser, validateAuth} from '../api/ImmichRepository';
import {AuthMethod, type ApiKeyConfig, type UserCredentialsConfig, type AuthSubmitResult, type AuthFormPayload, type AuthenticatedUser} from '../api/types';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {
	readAccountsStore,
	writeAccountsStore,
	storeSignIn,
	isSameLogin,
	removeAccountFromStore,
	setDefaultInStore,
	setLastActiveInStore,
	setUserInStore,
	type Account,
	type AccountsStore,
} from '../utils/accountsStore';
import {randomId} from '../utils/uuid';
import {makeAuthErrorMessage} from './_authHelpers';
import type {PairedAccountResult} from '../pairing/types';

const accountToConfig = (acc: Account): UserCredentialsConfig | ApiKeyConfig => {
	if (acc.method === AuthMethod.API_KEY) {
		if (!acc.apiKey) throw new Error(`[useAccounts] API_KEY account ${acc.id} has no apiKey`);
		return {baseUrl: acc.baseUrl, method: AuthMethod.API_KEY, apiKey: acc.apiKey};
	}
	if (!acc.email) throw new Error(`[useAccounts] USER_CREDENTIALS account ${acc.id} has no email`);
	return {
		baseUrl: acc.baseUrl,
		method: AuthMethod.USER_CREDENTIALS,
		email: acc.email,
		accessToken: acc.accessToken,
	};
};

const resolveActiveId = (store: AccountsStore): string | null =>
	store.defaultAccountId ?? store.lastActiveAccountId ?? store.accounts[0]?.id ?? null;

// Some servers take the connection and never answer: the browser would wait without end, on a loading
// screen with no way out. Long enough for one whose disks have to spin up.
const OPENING_DEADLINE_MS = 30000;
const checkStored = (account: Account): Promise<AuthenticatedUser | null> =>
	Promise.race([
		validateAuth(new APIClient(accountToConfig(account))),
		new Promise<never>((_, reject) => {
			setTimeout(() => reject(new Error('No answer from the server')), OPENING_DEADLINE_MS);
		}),
	]);

// Versions before 1.7.3 added a copy of the account at each new sign-in, and left the default on the
// first one: look for a copy whose session is still alive, the latest first.
const findLiveCopy = async (account: Account): Promise<Account | undefined> => {
	const copies = readAccountsStore().accounts.filter(a => isSameLogin(a, account) && a.accessToken !== account.accessToken);
	for (const copy of copies.reverse()) {
		if (await checkStored(copy).catch(() => null)) return copy;
	}
	return undefined;
};

export const useAccounts = () => {
	let _initial: AccountsStore | undefined;
	const getInitial = () => (_initial ??= readAccountsStore());

	const [store, setStore] = useState<AccountsStore>(getInitial);
	const [activeAccountId, setActiveAccountId] = useState<string | null>(() => resolveActiveId(getInitial()));
	const [repository, setRepository] = useState<PhotoRepository | null>(null);
	// Changes each time an account is opened, the same one included: what was loaded before is out of date.
	const [sessionId, setSessionId] = useState(0);
	const [refusedAccountId, setRefusedAccountId] = useState<string | null>(null);
	// The account whose server is being asked. The active one stays on screen until the answer.
	const [openingId, setOpeningId] = useState<string | null>(() => resolveActiveId(getInitial()));
	const [validationError, setValidationError] = useState('');
	// Numbers the openings: the answer of a server that is slow, or down, must not undo a later choice.
	const openingRef = useRef(0);

	const persist = useCallback((next: AccountsStore) => {
		writeAccountsStore(next);
		setStore(next);
	}, []);

	// The app gives way to the account panel, whatever was on screen: the viewer and the slideshow
	// would otherwise cover the panel and keep the arrow keys.
	const refuse = useCallback((account: Account) => {
		setValidationError(
			account.method === AuthMethod.API_KEY
				? 'The server no longer accepts this API key.'
				: 'Your session has ended.',
		);
		setRefusedAccountId(account.id);
		setRepository(null);
		setActiveAccountId(account.id);
	}, []);

	const open = useCallback(
		(account: Account, opening: number) => {
			const config = accountToConfig(account);
			// A single refused request doesn't prove the session is over: only close it if the server confirms.
			const handleUnauthorized = async () => {
				const isRefused = await validateAuth(new APIClient(config)).then(user => !user, () => false);
				if (isRefused && opening === openingRef.current) refuse(account);
			};
			setRepository(new ImmichRepository(new APIClient(config, handleUnauthorized)));
			setActiveAccountId(account.id);
			setSessionId(opening);
			setValidationError('');
			setRefusedAccountId(null);
			setOpeningId(null);
		},
		[refuse],
	);

	// Lets a later sign-in tell whether it is the same person.
	const rememberUser = useCallback((id: string, userId?: string) => {
		const stored = readAccountsStore();
		if (!userId || stored.accounts.find(a => a.id === id)?.userId === userId) return;
		try {
			persist(setUserInStore(stored, id, userId));
		} catch (error) {
			// Storage full: the account is open all the same.
			console.error('[useAccounts] could not store the user id', error);
		}
	}, [persist]);

	const activate = useCallback(async (id: string | null) => {
		const opening = ++openingRef.current;
		const account = readAccountsStore().accounts.find(a => a.id === id);
		if (!id || !account) {
			setRepository(null);
			setActiveAccountId(null);
			setOpeningId(null);
			return;
		}
		// The account may also be removed while its server is being asked.
		const isStillWanted = () => opening === openingRef.current && readAccountsStore().accounts.some(a => a.id === id);
		setOpeningId(id);
		setValidationError('');
		setRefusedAccountId(null);
		try {
			const user = await checkStored(account);
			if (!isStillWanted()) return;
			if (user) {
				open(account, opening);
				rememberUser(id, user.id);
				return;
			}
			const liveCopy = await findLiveCopy(account);
			if (!isStillWanted()) return;
			if (liveCopy) {
				persist(storeSignIn(readAccountsStore(), liveCopy, id));
				open({...account, accessToken: liveCopy.accessToken}, opening);
			} else {
				refuse(account);
			}
		} catch (error) {
			console.error('[useAccounts] validation failed', error);
			if (!isStillWanted()) return;
			setValidationError(makeAuthErrorMessage(error, {...account, isStored: true}));
			setRepository(null);
			setActiveAccountId(id);
		} finally {
			if (opening === openingRef.current) setOpeningId(null);
		}
	}, [open, persist, refuse, rememberUser]);

	// Stores a new sign-in, then opens it unless another account was opened while its server was answering.
	const openSignIn = useCallback(
		(account: Account, startedAt: number, renewedId: string | null, email?: string) => {
			// Read again: the list may have changed since the form was submitted.
			const stored = readAccountsStore();
			const next = storeSignIn(stored, account, renewedId, email);
			if (openingRef.current !== startedAt && stored.accounts.length > 0) {
				persist({...next, lastActiveAccountId: stored.lastActiveAccountId});
				return;
			}
			persist(next);
			open(next.accounts.find(a => a.id === next.lastActiveAccountId) ?? account, ++openingRef.current);
		},
		[open, persist],
	);

	useEffect(() => {
		// Changes nothing before the server answers.
		// eslint-disable-next-line react-hooks/set-state-in-effect
		void activate(activeAccountId);
		// Mount only — subsequent activations are explicit (switchTo, removeAccount).
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// openingId stays untouched below: it swaps the account panel for a loading screen, and the
	// form that is submitting must stay mounted to show its error and keep its inputs.
	const addAccount = useCallback(
		async (input: AuthFormPayload, renewedId: string | null = null): Promise<AuthSubmitResult> => {
			const startedAt = openingRef.current;
			try {
				let account: Account;
				let email: string | undefined;
				if (input.method === AuthMethod.USER_CREDENTIALS) {
					const tempClient = new APIClient({
						baseUrl: input.baseUrl,
						method: AuthMethod.USER_CREDENTIALS,
						email: input.email,
					});
					const loginResponse = await tempClient.fetch<{accessToken?: string; userId?: string}>('/auth/login', {
						method: 'POST',
						body: JSON.stringify({email: input.email, password: input.password}),
					});
					if (!loginResponse.accessToken) throw unexpectedAnswer('Sign-in answered without a token');
					account = {
						id: randomId(),
						baseUrl: input.baseUrl,
						method: AuthMethod.USER_CREDENTIALS,
						email: input.email,
						accessToken: loginResponse.accessToken,
						userId: loginResponse.userId,
						addedAt: Date.now(),
					};
				} else {
					const probe = new APIClient({
						baseUrl: input.baseUrl,
						method: AuthMethod.API_KEY,
						apiKey: input.apiKey,
					});
					const user = await fetchCurrentUser(probe);
					email = user.email;
					account = {
						id: randomId(),
						baseUrl: input.baseUrl,
						method: AuthMethod.API_KEY,
						apiKey: input.apiKey,
						userId: user.id,
						addedAt: Date.now(),
					};
				}

				openSignIn(account, startedAt, renewedId, email);
				return {success: true};
			} catch (error) {
				console.error('[useAccounts] addAccount failed', error);
				return {success: false, errorMessage: makeAuthErrorMessage(error, input)};
			}
		},
		[openSignIn],
	);

	// Phone-pairing login: the token was already minted by the service, so this
	// only validates it and reuses the regular persist → repository tail.
	const addPairedAccount = useCallback(
		async (input: PairedAccountResult, renewedId: string | null = null): Promise<AuthSubmitResult> => {
			const startedAt = openingRef.current;
			try {
				const client = new APIClient({
					baseUrl: input.baseUrl,
					method: AuthMethod.USER_CREDENTIALS,
					email: input.email,
					accessToken: input.accessToken,
				});
				const user = await validateAuth(client);
				if (!user) {
					return {success: false, errorMessage: 'The server rejected the phone sign-in session. Try again.'};
				}
				const account: Account = {
					id: randomId(),
					baseUrl: input.baseUrl,
					method: AuthMethod.USER_CREDENTIALS,
					email: input.email,
					accessToken: input.accessToken,
					userId: user.id,
					addedAt: Date.now(),
				};
				openSignIn(account, startedAt, renewedId);
				return {success: true};
			} catch (error) {
				console.error('[useAccounts] addPairedAccount failed', error);
				return {success: false, errorMessage: makeAuthErrorMessage(error, {...input, method: AuthMethod.USER_CREDENTIALS})};
			}
		},
		[openSignIn],
	);

	const removeAccount = useCallback(
		(id: string) => {
			const next = removeAccountFromStore(store, id);
			if (id === activeAccountId) {
				persist(next);
				// Its photos leave the screen now: the next server may take its time, or never answer.
				setRepository(null);
				setActiveAccountId(next.lastActiveAccountId);
				void activate(next.lastActiveAccountId);
			} else if (id === openingId && activeAccountId) {
				// Back to the account still on screen.
				persist(setLastActiveInStore(next, activeAccountId));
				void activate(activeAccountId);
			} else {
				persist(next);
			}
		},
		[activate, activeAccountId, openingId, persist, store],
	);

	const switchTo = useCallback(
		(id: string) => {
			const next = setLastActiveInStore(store, id);
			persist(next);
			void activate(id);
		},
		[activate, persist, store],
	);

	const setAsDefault = useCallback(
		(id: string | null) => {
			persist(setDefaultInStore(store, id));
		},
		[persist, store],
	);

	const isValidating = openingId !== null;
	const isSwitching = isValidating && openingId !== activeAccountId;
	const value = useMemo(
		() => ({
			accounts: store.accounts,
			activeAccountId,
			defaultAccountId: store.defaultAccountId,
			repository,
			sessionId,
			refusedAccountId,
			isValidating,
			isSwitching,
			validationError,
			addAccount,
			addPairedAccount,
			removeAccount,
			switchTo,
			setAsDefault,
		}),
		[
			store,
			activeAccountId,
			repository,
			sessionId,
			refusedAccountId,
			isValidating,
			isSwitching,
			validationError,
			addAccount,
			addPairedAccount,
			removeAccount,
			switchTo,
			setAsDefault,
		],
	);

	return value;
};
