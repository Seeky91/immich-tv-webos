import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import Button from '@enact/sandstone/Button';
import Icon from '@enact/sandstone/Icon';
import Spotlight from '@enact/spotlight';
import {ACTIVE_CARD_SPOTLIGHT_ID, AccountCard} from '../../components/AccountCard/AccountCard';
import {AccountActionBar, CANCEL_REMOVE_SPOTLIGHT_ID, REMOVE_SPOTLIGHT_ID} from '../../components/AccountActionBar/AccountActionBar';
import {ErrorMessage} from '../../components/ErrorMessage';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useT} from '../../i18n';
import {SpottableDiv, createSpotlightContainer, forceFocus} from '../../utils/spotlight';
import {deriveLabel} from '../../utils/accountVisual';
import type {Account} from '../../utils/accountsStore';
import css from './AccountGrid.module.less';

interface AccountGridProps {
	accounts: Account[];
	activeAccountId: string | null;
	defaultAccountId: string | null;
	problem?: string;
	recoverLabel: string;
	onRecover: () => void;
	// Given when `onRecover` is not already another try.
	onRetry?: () => void;
	isSwitching: boolean;
	onSwitch: (id: string) => void;
	onSetDefault: (id: string | null) => void;
	onRemove: (id: string) => void;
	onAdd: () => void;
}

// The second press of a double OK, or click, was meant for what was on screen before `changedAt`.
export const isDoublePress = (changedAt: number): boolean => performance.now() - changedAt < 600;

const GRID_SPOTLIGHT_ID = 'account-grid';
const GridContainer = createSpotlightContainer({enterTo: 'last-focused'});

export const AccountGrid: React.FC<AccountGridProps> = ({
	accounts,
	activeAccountId,
	defaultAccountId,
	problem,
	recoverLabel,
	onRecover,
	onRetry,
	isSwitching,
	onSwitch,
	onSetDefault,
	onRemove,
	onAdd,
}) => {
	const t = useT();
	const [focusedId, setFocusedId] = useState<string | null>(activeAccountId);
	const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);
	const focusedAccount = accounts.find(a => a.id === focusedId);
	const removedAtRef = useRef(-Infinity);

	const sorted = useMemo(
		() => [...accounts].sort((a, b) => b.addedAt - a.addedAt),
		[accounts],
	);

	// Per-card select handler: clicking the active card just refreshes focus, unless it has to be
	// opened again or another one is on its way; clicking any other card triggers the switch.
	const selectHandlers = useMemo(
		() =>
			Object.fromEntries(
				sorted.map(a => [
					a.id,
					(): void => {
						if (isDoublePress(removedAtRef.current)) return;
						if (a.id !== activeAccountId || isSwitching) {
							onSwitch(a.id);
						} else if (problem) {
							onRecover();
						} else {
							setFocusedId(a.id);
						}
					},
				]),
			),
		[sorted, activeAccountId, isSwitching, problem, onRecover, onSwitch],
	);

	const focusHandlers = useMemo(
		() =>
			Object.fromEntries(
				sorted.map(a => [
					a.id,
					(): void => {
						setFocusedId(a.id);
						setIsConfirmingRemoval(false);
					},
				]),
			),
		[sorted],
	);

	const handleAdd = useCallback(() => {
		if (!isDoublePress(removedAtRef.current)) onAdd();
	}, [onAdd]);

	const handleAddFocus = useCallback(() => {
		setFocusedId(null);
		setIsConfirmingRemoval(false);
	}, []);

	// The bar swaps its buttons under the focus: render first, then place it.
	const askRemove = useCallback(() => {
		flushSync(() => setIsConfirmingRemoval(true));
		forceFocus(CANCEL_REMOVE_SPOTLIGHT_ID);
	}, []);
	const cancelRemove = useCallback(() => {
		flushSync(() => setIsConfirmingRemoval(false));
		forceFocus(REMOVE_SPOTLIGHT_ID);
	}, []);
	// Then the active card, the only one where another OK does nothing: any other would open its account.
	const handleRemove = useCallback(
		(id: string) => {
			flushSync(() => {
				setIsConfirmingRemoval(false);
				onRemove(id);
			});
			forceFocus(ACTIVE_CARD_SPOTLIGHT_ID);
			removedAtRef.current = performance.now();
		},
		[onRemove],
	);

	useWebOSKeys({onBack: isConfirmingRemoval ? cancelRemove : undefined});

	useEffect(() => {
		// Spotlight may target cards before they mount; defer until after layout.
		const raf = requestAnimationFrame(() => Spotlight.focus(GRID_SPOTLIGHT_ID));
		return () => cancelAnimationFrame(raf);
	}, []);

	return (
		<GridContainer className={css.wrap} spotlightId={GRID_SPOTLIGHT_ID}>
			<h4 className={css.heading}>{t('accounts')}</h4>
			{problem ? (
				<div className={css.problem}>
					<ErrorMessage message={problem} className={css.problemText} />
					<Button size="small" backgroundOpacity="opaque" onClick={onRecover}>
						{recoverLabel}
					</Button>
					{onRetry ? (
						<Button size="small" backgroundOpacity="opaque" onClick={onRetry}>
							{t('tryAgain')}
						</Button>
					) : null}
				</div>
			) : null}
			<div className={css.grid}>
				{sorted.map(a => (
					<div
						key={a.id}
						className={isConfirmingRemoval && a.id !== focusedId ? css.dimmed : undefined}
						onFocus={focusHandlers[a.id]}
					>
						<AccountCard
							account={a}
							isActive={a.id === activeAccountId}
							isDefault={a.id === defaultAccountId}
							onSelect={selectHandlers[a.id] as (id: string) => void}
						/>
					</div>
				))}
				<SpottableDiv
					role="button"
					className={`${css.addTile} ${isConfirmingRemoval ? css.dimmed : ''}`}
					onClick={handleAdd}
					onFocus={handleAddFocus}
				>
					<span className={css.addIcon}>
						<Icon size="small">plus</Icon>
					</span>
					<span>{t('accountAdd')}</span>
				</SpottableDiv>
			</div>
			<AccountActionBar
				focusedAccountId={focusedAccount?.id ?? null}
				focusedLabel={focusedAccount ? deriveLabel(focusedAccount) : ''}
				activeAccountId={activeAccountId}
				defaultAccountId={defaultAccountId}
				isConfirming={isConfirmingRemoval}
				onSwitch={onSwitch}
				onSetDefault={onSetDefault}
				onAskRemove={askRemove}
				onCancelRemove={cancelRemove}
				onRemove={handleRemove}
			/>
		</GridContainer>
	);
};
