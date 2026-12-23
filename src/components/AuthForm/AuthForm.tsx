import React, {useCallback, useRef, useState} from 'react';
import Button from '@enact/sandstone/Button';
import TabLayout, {Tab} from '@enact/sandstone/TabLayout';
import {ErrorMessage} from '../ErrorMessage';
import {FieldRow} from '../FieldRow/FieldRow';
import {UrlInput} from '../UrlInput/UrlInput';
import {PairingTab} from './PairingTab';
import {useT} from '../../i18n';
import {AuthMethod, type AuthSubmitResult, type AuthFormPayload} from '../../api/types';
import type {PairingDriver, PairedAccountResult} from '../../pairing/types';
import css from './AuthForm.module.less';

// Canonical auth-attempt types live in api/types; re-exported here for the form's consumers.
export type {AuthSubmitResult, AuthFormPayload};

interface AuthFormProps {
	initialUrl: string;
	initialEmail?: string;
	initialMethod?: AuthMethod;
	onSubmit: (payload: AuthFormPayload) => Promise<AuthSubmitResult>;
	onBack?: () => void;
	pairingDriver?: PairingDriver | null;
	onPairedLogin?: (result: PairedAccountResult) => Promise<AuthSubmitResult>;
}

const LabeledField: React.FC<{label: string; children: React.ReactNode}> = ({label, children}) => (
	<div className={css.field}>
		<label className={css.label}>{label}</label>
		{children}
	</div>
);

export const AuthForm: React.FC<AuthFormProps> = ({initialUrl, initialEmail = '', initialMethod, onSubmit, onBack, pairingDriver, onPairedLogin}) => {
	const t = useT();
	const [url, setUrl] = useState(initialUrl);
	const [email, setEmail] = useState(initialEmail);
	const [password, setPassword] = useState('');
	const [apiKey, setApiKey] = useState('');
	const [error, setError] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const hasPhoneTab = !!(pairingDriver && onPairedLogin);
	const [tabIndex, setTabIndex] = useState(() => (initialMethod === AuthMethod.API_KEY ? (hasPhoneTab ? 2 : 1) : 0));
	const userNavigatedRef = useRef(false);

	const submit = useCallback(
		async (payload: AuthFormPayload) => {
			if (!/^\s*https?:\/\//i.test(payload.baseUrl)) {
				setError(t('signInUrlInvalid'));
				return;
			}
			setError('');
			setSubmitting(true);
			try {
				const result = await onSubmit(payload);
				if (!result.success) setError(result.errorMessage);
			} finally {
				setSubmitting(false);
			}
		},
		[onSubmit, t],
	);

	const submitCreds = useCallback(() => {
		if (!url || !email || !password) {
			setError(t('signInFieldsMissing'));
			return;
		}
		void submit({method: AuthMethod.USER_CREDENTIALS, baseUrl: url, email, password});
	}, [url, email, password, submit, t]);

	const submitApi = useCallback(() => {
		if (!url || !apiKey) {
			setError(t('signInKeyMissing'));
			return;
		}
		void submit({method: AuthMethod.API_KEY, baseUrl: url, apiKey});
	}, [url, apiKey, submit, t]);

	const handleTabSelect = useCallback((event: {index?: number}) => {
		userNavigatedRef.current = true;
		if (typeof event.index === 'number') setTabIndex(event.index);
	}, []);

	// Broken pairing service on the default tab would strand the user on an
	// error screen: fall back to Email unless they already picked a tab.
	const handlePairingStartFailed = useCallback(() => {
		if (!userNavigatedRef.current) setTabIndex(1);
	}, []);

	const tabs = [];
	if (pairingDriver && onPairedLogin) {
		tabs.push(
			<Tab title={t('signInPhone')} icon="mobile" tabKey="phone" key="phone">
				{tabIndex === 0 ? (
					<PairingTab
						driver={pairingDriver}
						suggestedUrl={url}
						onPaired={onPairedLogin}
						onStartFailed={handlePairingStartFailed}
					/>
				) : null}
			</Tab>,
		);
	}
	tabs.push(
		<Tab title={t('signInEmail')} icon="profile" tabKey="creds" key="creds">
			<div className={css.tabContent}>
				<LabeledField label={t('signInUrl')}>
					<UrlInput
						value={url}
						onChange={setUrl}
						disabled={submitting}
						placeholder="http(s)://…"
						autoFocus
					/>
				</LabeledField>
				<LabeledField label={t('signInEmail')}>
					<FieldRow
						value={email}
						onChange={setEmail}
						placeholder={t('signInEmail')}
						disabled={submitting}
						clearLabel={t('signInClearEmail')}
					/>
				</LabeledField>
				<LabeledField label={t('signInPassword')}>
					<FieldRow
						value={password}
						onChange={setPassword}
						type="password"
						placeholder={t('signInPassword')}
						disabled={submitting}
						clearLabel={t('signInClearPassword')}
					/>
				</LabeledField>
				<div className={css.actions}>
					<Button onClick={submitCreds} disabled={submitting} backgroundOpacity="opaque">
						{t(submitting ? 'signInConnecting' : 'signInConnect')}
					</Button>
				</div>
			</div>
		</Tab>,
	);
	tabs.push(
		<Tab title={t('signInApiKey')} icon="lock" tabKey="apikey" key="apikey">
			<div className={css.tabContent}>
				<LabeledField label={t('signInUrl')}>
					<UrlInput
						value={url}
						onChange={setUrl}
						disabled={submitting}
						placeholder="http(s)://…"
					/>
				</LabeledField>
				<LabeledField label={t('signInApiKey')}>
					<FieldRow
						value={apiKey}
						onChange={setApiKey}
						placeholder={t('signInApiKey')}
						disabled={submitting}
						clearLabel={t('signInClearApiKey')}
					/>
				</LabeledField>
				<div className={css.actions}>
					<Button onClick={submitApi} disabled={submitting} backgroundOpacity="opaque">
						{t(submitting ? 'signInConnecting' : 'signInConnect')}
					</Button>
				</div>
			</div>
		</Tab>,
	);

	return (
		<div className={css.root}>
			{onBack ? (
				<Button className={css.backBtn} size="small" icon="arrowsmallleft" onClick={onBack}>
					{t('back')}
				</Button>
			) : null}

			<div className={css.form}>
				<TabLayout className={css.layout} orientation="vertical" index={tabIndex} onSelect={handleTabSelect}>
					{tabs}
				</TabLayout>

				<ErrorMessage message={error} className={css.error} />
			</div>
		</div>
	);
};
