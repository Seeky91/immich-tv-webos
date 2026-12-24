import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Button from '@enact/sandstone/Button';
import Spotlight, {getDirection} from '@enact/spotlight';
import {AccountGrid, isDoublePress} from './AccountGrid';
import {AuthForm, type AuthFormPayload, type AuthSubmitResult} from '../../components/AuthForm/AuthForm';
import {createSpotlightContainer, focusIfLost} from '../../utils/spotlight';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useT} from '../../i18n';
import {AuthMethod} from '../../api/types';
import type {Account} from '../../utils/accountsStore';
import type {PairingDriver, PairedAccountResult} from '../../pairing/types';
import bannerImage from '../../assets/immich-banner.webp';
import css from './AccountPanel.module.less';

export type AccountPanelMode = 'first-launch' | 'overlay';

const OVERLAY_SPOTLIGHT_ID = 'account-overlay';
const START_SPOTLIGHT_ID = 'account-start';
// Trap Spotlight inside the overlay so D-pad can't reach the rail/timeline behind it
// (same pattern as MediaViewer's ViewerContainer).
const OverlayContainer = createSpotlightContainer({enterTo: 'last-focused'});

interface AccountPanelProps {
	mode: AccountPanelMode;
	accounts: Account[];
	activeAccountId: string | null;
	defaultAccountId: string | null;
	// Why the active account is not open, if it is not.
	problem?: string;
	// Its server answered, but no longer accepts its session or key. Trying again remains possible: the
	// refusal may come from a proxy in front of Immich, for a moment.
	isRefused?: boolean;
	// Another account is being opened behind the panel.
	isSwitching?: boolean;
	onSwitch: (id: string) => void;
	onSetDefault: (id: string | null) => void;
	onRemove: (id: string) => void;
	// `renewedId`: the account the form was opened for, null when adding another one.
	onAddAccount: (payload: AuthFormPayload, renewedId: string | null) => Promise<AuthSubmitResult>;
	onAddPairedAccount?: (result: PairedAccountResult, renewedId: string | null) => Promise<AuthSubmitResult>;
	// The form was opened, or left: the answers still awaited no longer count.
	onFormChange: () => void;
	pairingDriver?: PairingDriver | null;
	onCloseOverlay?: () => void;
}

export const AccountPanel: React.FC<AccountPanelProps> = ({
	mode,
	accounts,
	activeAccountId,
	defaultAccountId,
	problem,
	isRefused = false,
	isSwitching = false,
	onSwitch,
	onSetDefault,
	onRemove,
	onAddAccount,
	onAddPairedAccount,
	onFormChange,
	pairingDriver,
	onCloseOverlay,
}) => {
	const t = useT();
	// Both modes start on 'grid'. In first-launch mode 'grid' renders the welcome screen
	// (since accounts.length === 0 means no cards to draw); the user clicks the CTA
	// to transition into 'form'.
	// 'reconnect' is the form started from the active account.
	const [subMode, setSubMode] = useState<'grid' | 'form' | 'reconnect'>('grid');

	const goForm = useCallback(() => setSubMode('form'), []);
	const goGrid = useCallback(() => setSubMode('grid'), []);

	const isFormOpen = subMode !== 'grid';
	useEffect(() => {
		if (!isFormOpen) return undefined;
		onFormChange();
		return onFormChange;
	}, [isFormOpen, onFormChange]);

	// The welcome screen also takes the place of the last account removed.
	const shownAtRef = useRef(0);
	useEffect(() => {
		shownAtRef.current = performance.now();
	}, []);
	const start = useCallback(() => {
		if (!isDoublePress(shownAtRef.current)) goForm();
	}, [goForm]);
	const isWelcome = mode === 'first-launch' && !isFormOpen;
	useEffect(() => {
		if (isWelcome) focusIfLost(START_SPOTLIGHT_ID);
	}, [isWelcome]);

	const handleOverlayMouseMove = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
		const target = event.target;
		// Moving the Magic Remote over dead overlay space makes Spotlight blur its current
		// target. Keep the existing focus there; movement over a spottable still reaches
		// Spotlight normally and transfers focus to the hovered control.
		if (!(target instanceof Element) || !target.closest('.spottable')) {
			event.stopPropagation();
		}
	}, []);

	const activeAccount = accounts.find(a => a.id === activeAccountId);
	const renewedAccount = subMode === 'reconnect' ? activeAccount : undefined;
	const renewedId = renewedAccount?.id ?? null;

	const retry = useCallback(() => {
		if (activeAccountId) onSwitch(activeAccountId);
	}, [activeAccountId, onSwitch]);
	const signInAgain = useCallback(() => setSubMode('reconnect'), []);
	const signInLabel = t(activeAccount?.method === AuthMethod.API_KEY ? 'accountNewKey' : 'accountSignInAgain');

	const handleSubmit = useCallback(
		async (payload: AuthFormPayload): Promise<AuthSubmitResult> => {
			const result = await onAddAccount(payload, renewedId);
			if (result.success && mode === 'overlay') {
				setSubMode('grid');
			}
			return result;
		},
		[mode, onAddAccount, renewedId],
	);

	const handlePairedLogin = useMemo(() => {
		if (!onAddPairedAccount) return undefined;
		return async (result: PairedAccountResult): Promise<AuthSubmitResult> => {
			const login = await onAddPairedAccount(result, renewedId);
			if (login.success && mode === 'overlay') {
				setSubMode('grid');
			}
			return login;
		};
	}, [mode, onAddPairedAccount, renewedId]);

	// Remote Back semantics: on form, peel back to grid; on grid in overlay mode, close
	// the overlay. First-launch grid has no back target (root of app) so we leave the key
	// unhandled: the Back bridge then exits the app.
	const backHandler = useMemo<(() => void) | undefined>(() => {
		if (subMode !== 'grid') return goGrid;
		if (mode === 'overlay') return onCloseOverlay;
		return undefined;
	}, [mode, subMode, goGrid, onCloseOverlay]);

	useWebOSKeys({onBack: backHandler});

	// Pull 5-way focus into the overlay on open: last focus lives on the rail/timeline
	// behind it, and spotlightRestrict only applies once focus is inside the container.
	// Spotlight intentionally refuses programmatic focus while the Magic Remote cursor is
	// visible, so briefly enter 5-way mode for the focus call, then restore pointer mode.
	// On close, the control that opened it gets the focus back, unless another account has replaced the page.
	useEffect(() => {
		if (mode !== 'overlay') return undefined;

		const opener = Spotlight.getCurrent() as unknown as HTMLElement | undefined;
		const wasPointerMode = Spotlight.getPointerMode();
		if (wasPointerMode) Spotlight.setPointerMode(false);
		Spotlight.focus(OVERLAY_SPOTLIGHT_ID);
		if (wasPointerMode) Spotlight.setPointerMode(true);
		return () => {
			if (opener && document.contains(opener)) focusIfLost(opener);
		};
	}, [mode]);

	// Last-resort modal trap: a pointer event or a disappearing control can still leave DOM
	// focus outside the overlay. Recapture before Spotlight handles the same directional key,
	// so the first press both restores focus and performs the requested move.
	useEffect(() => {
		if (mode !== 'overlay') return;

		const recaptureFocus = (event: KeyboardEvent) => {
			if (!getDirection(event.keyCode)) return;

			const overlay = document.querySelector<HTMLElement>(`[data-spotlight-id="${OVERLAY_SPOTLIGHT_ID}"]`);
			if (!overlay || overlay.contains(document.activeElement)) return;

			Spotlight.setPointerMode(false);
			Spotlight.focus(OVERLAY_SPOTLIGHT_ID);
		};

		window.addEventListener('keydown', recaptureFocus, true);
		return () => window.removeEventListener('keydown', recaptureFocus, true);
	}, [mode]);

	if (mode === 'first-launch') {
		if (subMode !== 'grid') {
			return (
				<div className={css.firstLaunchForm}>
					<AuthForm
						initialUrl=""
						onSubmit={handleSubmit}
						pairingDriver={pairingDriver}
						onPairedLogin={handlePairedLogin}
					/>
				</div>
			);
		}
		return (
			<div className={css.firstLaunch}>
				<img src={bannerImage} alt="Immich" className={css.banner} />
				<h2 className={css.welcomeTitle}>{t('welcomeTitle')}</h2>
				<p className={css.welcomeSub}>{t('welcomeText')}</p>
				<Button className={css.start} spotlightId={START_SPOTLIGHT_ID} autoFocus size="large" icon="plus" onClick={start} backgroundOpacity="opaque">
					{t('accountAdd')}
				</Button>
			</div>
		);
	}

	return (
		<OverlayContainer
			spotlightId={OVERLAY_SPOTLIGHT_ID}
			spotlightRestrict="self-only"
			role="dialog"
			aria-modal="true"
			className={css.overlay}
			onMouseMove={handleOverlayMouseMove}
		>
			<div className={css.panel}>
				{subMode === 'grid' ? (
					<AccountGrid
						accounts={accounts}
						activeAccountId={activeAccountId}
						defaultAccountId={defaultAccountId}
						problem={problem}
						recoverLabel={isRefused ? signInLabel : t('tryAgain')}
						onRecover={isRefused ? signInAgain : retry}
						onRetry={isRefused ? retry : undefined}
						isSwitching={isSwitching}
						onSwitch={onSwitch}
						onSetDefault={onSetDefault}
						onRemove={onRemove}
						onAdd={goForm}
					/>
				) : (
					<AuthForm
						initialUrl={activeAccount?.baseUrl ?? ''}
						initialEmail={renewedAccount?.email}
						initialMethod={renewedAccount?.method}
						onSubmit={handleSubmit}
						onBack={accounts.length > 0 ? goGrid : undefined}
						pairingDriver={pairingDriver}
						onPairedLogin={handlePairedLogin}
					/>
				)}
			</div>
		</OverlayContainer>
	);
};
