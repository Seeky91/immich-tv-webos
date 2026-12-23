import React, {useEffect, useRef} from 'react';
import Button from '@enact/sandstone/Button';
import {ErrorMessage} from '../ErrorMessage';
import {QrCode} from '../QrCode/QrCode';
import {usePhonePairing} from '../../hooks/usePhonePairing';
import {useT} from '../../i18n';
import type {AuthSubmitResult} from '../../api/types';
import type {PairingDriver, PairedAccountResult} from '../../pairing/types';
import css from './PairingTab.module.less';

interface PairingTabProps {
	driver: PairingDriver;
	suggestedUrl: string;
	onPaired: (result: PairedAccountResult) => Promise<AuthSubmitResult>;
	// Fired when the pairing service can't even start (e.g. broken install):
	// lets AuthForm fall back to the Email tab.
	onStartFailed?: () => void;
}

export const PairingTab: React.FC<PairingTabProps> = ({driver, suggestedUrl, onPaired, onStartFailed}) => {
	const t = useT();
	const {state, restart} = usePhonePairing(driver, suggestedUrl, onPaired);

	const startFailedRef = useRef(onStartFailed);
	useEffect(() => {
		startFailedRef.current = onStartFailed;
	}, [onStartFailed]);
	const failedAtStart = state.phase === 'error' && state.atStart;
	useEffect(() => {
		if (failedAtStart && startFailedRef.current) startFailedRef.current();
	}, [failedAtStart]);

	if (state.phase === 'waiting') {
		const manualUrl = state.url.replace(/\?.*$/, '');
		return (
			<div className={css.pairing}>
				<QrCode value={state.url} className={css.qr} />
				<div className={css.details}>
					<p className={css.step}>{t('pairingStep1')}</p>
					<p className={css.step}>
						{t('pairingStep2Scan')} <span className={css.url}>{manualUrl}</span> {t('pairingStep2Enter')}
					</p>
					<p className={css.step}>{t('pairingStep3')}</p>
					<div className={css.codeRow}>
						<span className={css.codeLabel}>{t('pairingCode')}</span>
						<span className={css.code}>{state.code}</span>
					</div>
					<p className={css.status}>{t('pairingWaiting')}</p>
				</div>
			</div>
		);
	}

	if (state.phase === 'error') {
		return (
			<div className={css.message}>
				<ErrorMessage message={state.message} />
				<div className={css.retry}>
					<Button size="small" onClick={restart} backgroundOpacity="opaque">
						{t('tryAgain')}
					</Button>
				</div>
			</div>
		);
	}

	return (
		<div className={css.message}>
			<p className={css.status}>{t(state.phase === 'finalizing' ? 'pairingFinishing' : 'pairingPreparing')}</p>
		</div>
	);
};
