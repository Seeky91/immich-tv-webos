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
	isSomebodyElse,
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
const findLiveCopy = async (account: Account, accounts: Account[]): Promise<Account | undefined> => {
	const copies = accounts.filter(a => isSameLogin(a, account) && a.accessToken !== account.accessToken);
	for (const copy of copies.reverse()) {
		const user = await checkStored(copy).catch(() => null);
		const found = {...copy, userId: user?.id ?? copy.userId};
		if (user && !isSomebodyElse(found, account)) return found;
	}
	return undefined;
};

// What a sign-in given up answers: no success, which would close the screen opened since, nor any message.
const GIVEN_UP: AuthSubmitResult = {success: false, errorMessage: ''};

export const useAccounts = () => {
	const [store, setStore] = useState<AccountsStore>(readAccountsStore);
	// The same, for the answers that arrive between two renders.
	const storeRef = useRef(store);
	const [activeAccountId, setActiveAccountId] = useState<string | null>(() => resolveActiveId(store));
	const [repository, setRepository] = useState<PhotoRepository | null>(null);
	// Changes each time an account is opened, the same one included: what was loaded before is out of date.
	const [sessionId, setSessionId] = useState(0);
	const [refusedAccountId, setRefusedAccountId] = useState<string | null>(null);
	// The account whose server is being asked. The active one stays on screen until the answer.
	const [openingId, setOpeningId] = useState<string | null>(activeAccountId);
	const [validationError, setValidationError] = useState('');
	// Numbers the openings: the answer of a server that is slow, or down, must not undo a later choice.
	const openingRef = useRef(0);
	// Same for the sign-ins: only the last one counts, as long as its form is on screen.
	const signInRef = useRef(0);
	const giveUpWaiting = useCallback(() => {
		signInRef.current++;
	}, []);

	const persist = useCallback((next: AccountsStore) => {
		storeRef.current = next;
		setStore(next);
		try {
			writeAccountsStore(next);
		} catch (error) {
			// Storage full: signing out, above all, takes effect all the same, until the app is closed.
			console.error('[useAccounts] could not store the accounts', error);
		}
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
		if (!userId || storeRef.current.accounts.find(a => a.id === id)?.userId === userId) return;
		persist(setUserInStore(storeRef.current, id, userId));
	}, [persist]);

	const activate = useCallback(async (id: string | null) => {
		const opening = ++openingRef.current;
		const account = storeRef.current.accounts.find(a => a.id === id);
		if (!id || !account) {
			setRepository(null);
			setActiveAccountId(null);
			setOpeningId(null);
			return;
		}
		// The account may also be removed while its server is being asked.
		const isStillWanted = () => opening === openingRef.current && storeRef.current.accounts.some(a => a.id === id);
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
			const liveCopy = await findLiveCopy(account, storeRef.current.accounts);
			if (!isStillWanted()) return;
			if (liveCopy) {
				persist(storeSignIn(storeRef.current, liveCopy, id));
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

	const openSignIn = useCallback(
		(account: Account, renewedId: string | null, email?: string) => {
			const next = storeSignIn(storeRef.current, account, renewedId, email);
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
			const signIn = ++signInRef.current;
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

				if (signIn !== signInRef.current) return GIVEN_UP;
				openSignIn(account, renewedId, email);
				return {success: true};
			} catch (error) {
				if (signIn !== signInRef.current) return GIVEN_UP;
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
			const signIn = ++signInRef.current;
			try {
				const client = new APIClient({
					baseUrl: input.baseUrl,
					method: AuthMethod.USER_CREDENTIALS,
					email: input.email,
					accessToken: input.accessToken,
				});
				const user = await validateAuth(client);
				if (signIn !== signInRef.current) return GIVEN_UP;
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
				openSignIn(account, renewedId);
				return {success: true};
			} catch (error) {
				if (signIn !== signInRef.current) return GIVEN_UP;
				console.error('[useAccounts] addPairedAccount failed', error);
				return {success: false, errorMessage: makeAuthErrorMessage(error, {...input, method: AuthMethod.USER_CREDENTIALS})};
			}
		},
		[openSignIn],
	);

	const removeAccount = useCallback(
		(id: string) => {
			giveUpWaiting();
			const next = removeAccountFromStore(storeRef.current, id);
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
		[activate, activeAccountId, giveUpWaiting, openingId, persist],
	);

	const switchTo = useCallback(
		(id: string) => {
			giveUpWaiting();
			persist(setLastActiveInStore(storeRef.current, id));
			void activate(id);
		},
		[activate, giveUpWaiting, persist],
	);

	const setAsDefault = useCallback(
		(id: string | null) => {
			persist(setDefaultInStore(storeRef.current, id));
		},
		[persist],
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
			giveUpWaiting,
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
			giveUpWaiting,
			removeAccount,
			switchTo,
			setAsDefault,
		],
	);

	return value;
};
