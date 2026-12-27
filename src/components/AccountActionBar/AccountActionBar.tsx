import React, {useCallback} from 'react';
import Button from '@enact/sandstone/Button';
import {useT} from '../../i18n';
import css from './AccountActionBar.module.less';

export const REMOVE_SPOTLIGHT_ID = 'account-remove';
export const CANCEL_REMOVE_SPOTLIGHT_ID = 'account-remove-cancel';

interface Props {
	focusedAccountId: string | null;
	// Name of the focused account, as its card shows it.
	focusedLabel: string;
	activeAccountId: string | null;
	defaultAccountId: string | null;
	// The removal of the focused account is waiting for an answer.
	isConfirming: boolean;
	onSwitch: (id: string) => void;
	onSetDefault: (id: string | null) => void;
	onAskRemove: () => void;
	onCancelRemove: () => void;
	onRemove: (id: string) => void;
}

export const AccountActionBar: React.FC<Props> = ({
	focusedAccountId,
	focusedLabel,
	activeAccountId,
	defaultAccountId,
	isConfirming,
	onSwitch,
	onSetDefault,
	onAskRemove,
	onCancelRemove,
	onRemove,
}) => {
	const t = useT();
	const id = focusedAccountId;
	const isActive = id !== null && id === activeAccountId;
	const isDefault = id !== null && id === defaultAccountId;

	const handleSwitch = useCallback(() => {
		if (id) onSwitch(id);
	}, [id, onSwitch]);
	const handleSetDefault = useCallback(() => {
		onSetDefault(id);
	}, [id, onSetDefault]);
	const handleRemove = useCallback(() => {
		if (id) onRemove(id);
	}, [id, onRemove]);

	if (id === null) return null;

	if (isConfirming) {
		return (
			<div className={css.bar}>
				<div className={css.question}>{t(isActive ? 'accountSignOutConfirm' : 'accountRemoveConfirm', {account: focusedLabel})}</div>
				<Button spotlightId={CANCEL_REMOVE_SPOTLIGHT_ID} onClick={onCancelRemove}>
					{t('cancel')}
				</Button>
				<Button onClick={handleRemove} backgroundOpacity="transparent">
					{t(isActive ? 'accountSignOut' : 'accountRemove')}
				</Button>
			</div>
		);
	}

	return (
		<div className={css.bar}>
			{!isActive ? <Button onClick={handleSwitch}>{t('accountSwitch')}</Button> : null}
			<Button className={css.setDefault} onClick={handleSetDefault} disabled={isDefault}>
				{t('accountSetDefault')}
			</Button>
			<Button spotlightId={REMOVE_SPOTLIGHT_ID} onClick={onAskRemove} backgroundOpacity="transparent">
				{t(isActive ? 'accountSignOut' : 'accountRemove')}
			</Button>
		</div>
	);
};
