import {useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef} from 'react';
import {APIClient, unexpectedAnswer} from '../api/client';
import {ImmichRepository, fetchCurrentUser, validateAuth} from '../api/ImmichRepository';
import {AuthMethod, type ApiKeyConfig, type UserCredentialsConfig, type AuthSubmitResult, type AuthFormPayload} from '../api/types';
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
import {translate} from '../i18n';
import {withDeadline} from '../utils/deadline';
import {randomId} from '../utils/uuid';
import {makeAuthErrorMessage} from './_authHelpers';
import {CHECK_DEADLINE_MS} from './queryConfig';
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
// screen with no way out. Long enough for most of those whose disks have to spin up.
const OPENING_DEADLINE_MS = 30000;

// The account with a session its server accepts and its user, or null once the server has refused them all.
// Versions before 1.7.3 added a copy of the account at each new sign-in, and left the default on the
// first one: a copy may hold a session still alive, the latest first. `isWanted`: an account may be left or
// removed between two answers.
const findSession = async (account: Account, accounts: Account[], isWanted: (candidate: Account) => boolean, isLeft: AbortSignal): Promise<Account | null> => {
	const copies = accounts.filter(a => isSameLogin(a, account) && a.accessToken !== account.accessToken);
	for (const candidate of [account, ...copies.reverse()]) {
		if (!isWanted(candidate)) continue;
		const user = await validateAuth(new APIClient(accountToConfig(candidate)), isLeft);
		const found = {...account, accessToken: candidate.accessToken, userId: user?.id ?? account.userId};
		if (user && (candidate === account || !isSomebodyElse(found, account))) return found;
	}
	return null;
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
	// Ends what the server is being asked about a session: by the opening under way, or to check the one on screen.
	const askingRef = useRef<AbortController | null>(null);
	// Same for the sign-ins, and for the form opening or closing: only the last sign-in counts, as long as
	// its form is on screen.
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
		setValidationError(translate(account.method === AuthMethod.API_KEY ? 'authKeyRefused' : 'authSessionEnded'));
		setRefusedAccountId(account.id);
		setRepository(null);
		setActiveAccountId(account.id);
	}, []);

	const open = useCallback(
		(account: Account, opening: number) => {
			let isChecking = false;
			// A single refused request doesn't prove the session is over: only close it if the server confirms. One check
			// at a time, by the same client: it ends as the account is left, and its own refusal comes here too.
			const handleUnauthorized = async () => {
				if (isChecking || opening !== openingRef.current) return;
				isChecking = true;
				const {signal: isLeft} = (askingRef.current = new AbortController());
				const isRefused = await withDeadline(CHECK_DEADLINE_MS, signal => validateAuth(client, signal), isLeft).then(user => !user, () => false);
				isChecking = false;
				if (isRefused && opening === openingRef.current) refuse(account);
			};
			const client = new APIClient(accountToConfig(account), handleUnauthorized);
			setRepository(new ImmichRepository(client, account.userId));
			setActiveAccountId(account.id);
			setSessionId(opening);
			setValidationError('');
			setRefusedAccountId(null);
			setOpeningId(null);
		},
		[refuse],
	);

	// With an account on screen (`isAppShown`), the wait has no end: it hides nothing.
	const activate = useCallback(async (id: string | null, isAppShown: boolean) => {
		const opening = ++openingRef.current;
		// What was asked before counts for nothing from now on, and would hold back the question about this account: Chromium
		// sends nothing to an address it is still waiting for.
		askingRef.current?.abort();
		const {signal: isLeft} = (askingRef.current = new AbortController());
		const account = storeRef.current.accounts.find(a => a.id === id);
		if (!id || !account) {
			setRepository(null);
			setActiveAccountId(null);
			setOpeningId(null);
			return;
		}
		// Past the deadline, a slow server still opens its account, unless the form was opened since.
		let formAtDeadline: number | undefined;
		// The account may also be removed while its server is being asked.
		const isStored = (one: Account) => storeRef.current.accounts.some(a => a.id === one.id);
		const isStillWanted = () =>
			opening === openingRef.current &&
			(formAtDeadline ?? signInRef.current) === signInRef.current &&
			isStored(account);
		const showFailure = (error: unknown) => {
			console.error('[useAccounts] validation failed', error);
			if (!isStillWanted()) return;
			setValidationError(makeAuthErrorMessage(error, {...account, isStored: true}));
			setRepository(null);
			setActiveAccountId(id);
			setOpeningId(null);
		};
		const deadline = isAppShown ? undefined : setTimeout(() => {
			showFailure(new Error('No answer from the server'));
			formAtDeadline = signInRef.current;
		}, OPENING_DEADLINE_MS);
		setOpeningId(id);
		setValidationError('');
		setRefusedAccountId(null);
		try {
			const session = await findSession(account, storeRef.current.accounts, candidate => isStillWanted() && isStored(candidate), isLeft);
			if (!isStillWanted()) return;
			if (!session) {
				refuse(account);
				return;
			}
			if (session.accessToken !== account.accessToken) {
				persist(storeSignIn(storeRef.current, session, id));
			} else if (session.userId !== account.userId) {
				// Lets a later sign-in tell whether it is the same person.
				persist(setUserInStore(storeRef.current, id, session.userId));
			}
			open(session, opening);
		} catch (error) {
			showFailure(error);
		} finally {
			clearTimeout(deadline);
			if (opening === openingRef.current) setOpeningId(null);
		}
	}, [open, persist, refuse]);

	// The repository of an account gives way to another one, or to none, as soon as the account is left.
	useLayoutEffect(() => () => repository?.close(), [repository]);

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
		void activate(activeAccountId, false);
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
					return {success: false, errorMessage: translate('pairingRefused')};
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
				void activate(next.lastActiveAccountId, false);
			} else if (id === openingId && activeAccountId) {
				// Back to the account still on screen.
				persist(setLastActiveInStore(next, activeAccountId));
				void activate(activeAccountId, repository !== null);
			} else {
				persist(next);
			}
		},
		[activate, activeAccountId, giveUpWaiting, openingId, persist, repository],
	);

	const switchTo = useCallback(
		(id: string) => {
			giveUpWaiting();
			persist(setLastActiveInStore(storeRef.current, id));
			void activate(id, repository !== null);
		},
		[activate, giveUpWaiting, persist, repository],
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
