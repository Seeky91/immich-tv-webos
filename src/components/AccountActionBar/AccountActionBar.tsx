import React, {useCallback} from 'react';
import Button from '@enact/sandstone/Button';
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
				<div className={css.question}>{`${isActive ? 'Sign out of' : 'Remove'} ${focusedLabel}?`}</div>
				<Button spotlightId={CANCEL_REMOVE_SPOTLIGHT_ID} onClick={onCancelRemove}>
					Cancel
				</Button>
				<Button onClick={handleRemove} backgroundOpacity="transparent">
					{isActive ? 'Sign out' : 'Remove'}
				</Button>
			</div>
		);
	}

	return (
		<div className={css.bar}>
			{!isActive ? <Button onClick={handleSwitch}>Switch</Button> : null}
			<Button onClick={handleSetDefault} disabled={isDefault}>
				Set as default
			</Button>
			<Button spotlightId={REMOVE_SPOTLIGHT_ID} onClick={onAskRemove} backgroundOpacity="transparent">
				{isActive ? 'Sign out' : 'Remove'}
			</Button>
		</div>
	);
};
