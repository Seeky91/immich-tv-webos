import React from 'react';
import {useFocusOnRecovery} from '../hooks/useFocusOnRecovery';
import {useT} from '../i18n';
import {presentError} from '../utils/presentError';
import {ErrorRetry} from './ErrorRetry';
import css from './QueryStateView.module.less';

interface QueryStateViewProps {
	isLoading: boolean;
	error: unknown;
	isEmpty: boolean;
	onRetry: () => void;
	/** Takes focus once a failure is over, if focus went away with the Try again button. Undefined while there is nowhere to go yet. */
	contentSpotlightId?: string;
	loadingText?: string;
	errorText?: string;
	emptyText?: React.ReactNode;
	className?: string;
	children: React.ReactNode;
}

export const QueryStateView: React.FC<QueryStateViewProps> = ({
	isLoading,
	error,
	isEmpty,
	onRetry,
	contentSpotlightId,
	loadingText,
	errorText,
	emptyText,
	className,
	children,
}) => {
	const t = useT();
	const hasFailed = !isLoading && isEmpty && !!error;
	useFocusOnRecovery(hasFailed, isLoading ? undefined : contentSpotlightId);

	const stateClass = className ? `${css.state} ${className}` : css.state;
	if (isLoading) return <div className={stateClass}>{loadingText ?? t('loading')}</div>;
	// A failed refresh never replaces content that is already loaded.
	if (isEmpty) return <div className={stateClass}>{hasFailed ? <ErrorRetry message={errorText ?? presentError(error)} onRetry={onRetry} /> : emptyText ?? t('nothingYet')}</div>;
	return <>{children}</>;
};

QueryStateView.displayName = 'QueryStateView';
