import React, {useCallback, useRef, useState} from 'react';
import Button from '@enact/sandstone/Button';
import TabLayout, {Tab} from '@enact/sandstone/TabLayout';
import {ErrorMessage} from '../ErrorMessage';
import {FieldRow} from '../FieldRow/FieldRow';
import {UrlInput} from '../UrlInput/UrlInput';
import {PairingTab} from './PairingTab';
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
				setError('Server URL must start with http:// or https://');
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
		[onSubmit],
	);

	const submitCreds = useCallback(() => {
		if (!url || !email || !password) {
			setError('Please fill in all fields');
			return;
		}
		void submit({method: AuthMethod.USER_CREDENTIALS, baseUrl: url, email, password});
	}, [url, email, password, submit]);

	const submitApi = useCallback(() => {
		if (!url || !apiKey) {
			setError('Please enter both URL and API key');
			return;
		}
		void submit({method: AuthMethod.API_KEY, baseUrl: url, apiKey});
	}, [url, apiKey, submit]);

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
			<Tab title="Phone" icon="mobile" tabKey="phone" key="phone">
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
		<Tab title="Email" icon="profile" tabKey="creds" key="creds">
			<div className={css.tabContent}>
				<LabeledField label="Server URL">
					<UrlInput
						value={url}
						onChange={setUrl}
						disabled={submitting}
						placeholder="http(s)://…"
						autoFocus
					/>
				</LabeledField>
				<LabeledField label="Email">
					<FieldRow
						value={email}
						onChange={setEmail}
						placeholder="Email"
						disabled={submitting}
						clearLabel="Clear Email"
					/>
				</LabeledField>
				<LabeledField label="Password">
					<FieldRow
						value={password}
						onChange={setPassword}
						type="password"
						placeholder="Password"
						disabled={submitting}
						clearLabel="Clear Password"
					/>
				</LabeledField>
				<div className={css.actions}>
					<Button onClick={submitCreds} disabled={submitting} backgroundOpacity="opaque">
						{submitting ? 'Connecting…' : 'Connect'}
					</Button>
				</div>
			</div>
		</Tab>,
	);
	tabs.push(
		<Tab title="API Key" icon="lock" tabKey="apikey" key="apikey">
			<div className={css.tabContent}>
				<LabeledField label="Server URL">
					<UrlInput
						value={url}
						onChange={setUrl}
						disabled={submitting}
						placeholder="http(s)://…"
					/>
				</LabeledField>
				<LabeledField label="API Key">
					<FieldRow
						value={apiKey}
						onChange={setApiKey}
						placeholder="API Key"
						disabled={submitting}
						clearLabel="Clear API Key"
					/>
				</LabeledField>
				<div className={css.actions}>
					<Button onClick={submitApi} disabled={submitting} backgroundOpacity="opaque">
						{submitting ? 'Connecting…' : 'Connect'}
					</Button>
				</div>
			</div>
		</Tab>,
	);

	return (
		<div className={css.root}>
			{onBack ? (
				<Button className={css.backBtn} size="small" icon="arrowsmallleft" onClick={onBack}>
					Back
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
