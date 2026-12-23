import ThemeDecorator from '@enact/sandstone/ThemeDecorator';
import Panels from '@enact/sandstone/Panels';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {useAccounts} from '../hooks/useAccounts';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import {RepositoryProvider} from '../domain/RepositoryContext';
import {useT} from '../i18n';
import AppLayout from '../views/AppLayout';
import {AccountPanel} from '../views/AccountPanel/AccountPanel';
import {deriveInitial, pickGradient} from '../utils/accountVisual';
import {forceFocus, isFocusLost} from '../utils/spotlight';
import {createPairingDriver} from '../pairing/createPairingDriver';
import type {PairedAccountResult} from '../pairing/types';
import type {AuthFormPayload, AuthSubmitResult} from '../components/AuthForm/AuthForm';

import './attachErrorHandler';
import '../utils/heldKey';
import '../utils/reducedMotion';
import '../styles/tokens.less';

import css from './App.module.less';

const AppBase: React.FC = () => {
	const t = useT();
	const {
		accounts,
		activeAccountId,
		defaultAccountId,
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
	} = useAccounts();

	// Installs the Back bridge at startup: the root views handle no Back key themselves.
	useWebOSKeys();

	const pairingDriver = useMemo(() => createPairingDriver(), []);

	const [overlayOpen, setOverlayOpen] = useState(false);

	const openOverlay = useCallback(() => setOverlayOpen(true), []);
	const closeOverlay = useCallback(() => setOverlayOpen(false), []);

	// The panel gives the focus back to what opened it. If another session has started since, that is gone, and its app
	// has just been launched: the focus goes to the first photo, or waits for it.
	const openedInRef = useRef<number | null>(null);
	useEffect(() => {
		if (overlayOpen) {
			openedInRef.current ??= sessionId;
			return;
		}
		if (openedInRef.current !== null && openedInRef.current !== sessionId && isFocusLost()) forceFocus('[data-asset-id]');
		openedInRef.current = null;
	}, [overlayOpen, sessionId]);

	const activeAccount = accounts.find(a => a.id === activeAccountId) ?? null;

	const accountLetter = activeAccount ? deriveInitial(activeAccount) : '?';
	const accountGradient = activeAccount ? pickGradient(activeAccount.id) : '#3a3e46';

	const handleSwitch = useCallback(
		(id: string) => {
			switchTo(id);
			closeOverlay();
		},
		[switchTo, closeOverlay],
	);

	const handleAddAccount = useCallback(
		async (payload: AuthFormPayload, renewedId: string | null): Promise<AuthSubmitResult> => {
			const result = await addAccount(payload, renewedId);
			if (result.success) closeOverlay();
			return result;
		},
		[addAccount, closeOverlay],
	);

	const handleAddPairedAccount = useCallback(
		async (result: PairedAccountResult, renewedId: string | null): Promise<AuthSubmitResult> => {
			const login = await addPairedAccount(result, renewedId);
			if (login.success) closeOverlay();
			return login;
		},
		[addPairedAccount, closeOverlay],
	);

	// Re-created each time an account is opened, be it the same one after signing in again.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const queryClient = useMemo(() => new QueryClient(), [sessionId]);

	// Branch 1: no accounts at all → first-launch flow
	if (accounts.length === 0) {
		return (
			<div className={css.app}>
				<Panels>
					<AccountPanel
						mode="first-launch"
						accounts={accounts}
						activeAccountId={activeAccountId}
						defaultAccountId={defaultAccountId}
						onSwitch={handleSwitch}
						onSetDefault={setAsDefault}
						onRemove={removeAccount}
						onAddAccount={handleAddAccount}
						onAddPairedAccount={handleAddPairedAccount}
						onFormChange={giveUpWaiting}
						pairingDriver={pairingDriver}
					/>
				</Panels>
			</div>
		);
	}

	// Branch 2: accounts exist but no repository yet
	if (isValidating && !repository && !overlayOpen) {
		return (
			<div className={css.boot}>{t('loading')}</div>
		);
	}

	// Branch 3: the app, the account panel, or the panel over the app. The panel keeps its place in the
	// tree so that a session ending behind it doesn't reset the form being filled in.
	return (
		<div className={css.app}>
			{repository && (
				<QueryClientProvider client={queryClient}>
					<RepositoryProvider key={sessionId} repository={repository}>
						<AppLayout
							onOpenAccount={openOverlay}
							accountLetter={accountLetter}
							accountGradient={accountGradient}
						/>
					</RepositoryProvider>
				</QueryClientProvider>
			)}
			{(overlayOpen || !repository) && (
				<AccountPanel
					mode="overlay"
					accounts={accounts}
					activeAccountId={activeAccountId}
					defaultAccountId={defaultAccountId}
					problem={repository ? undefined : validationError}
					isRefused={!!refusedAccountId && refusedAccountId === activeAccountId}
					isSwitching={isSwitching}
					onSwitch={handleSwitch}
					onSetDefault={setAsDefault}
					onRemove={removeAccount}
					onAddAccount={handleAddAccount}
					onAddPairedAccount={handleAddPairedAccount}
					onFormChange={giveUpWaiting}
					pairingDriver={pairingDriver}
					onCloseOverlay={repository || isValidating ? closeOverlay : undefined}
				/>
			)}
		</div>
	);
};

export default ThemeDecorator(AppBase);
