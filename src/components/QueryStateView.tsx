import React, {createContext, useContext, useEffect, useState} from 'react';
import {VisitContext} from '../hooks/useFocusOnVisit';
import {useT} from '../i18n';
import {presentError} from '../utils/presentError';
import {ErrorRetry} from './ErrorRetry';
import css from './QueryStateView.module.less';

interface QueryStateViewProps {
	isLoading: boolean;
	error: unknown;
	isEmpty: boolean;
	onRetry: () => void;
	loadingText?: string;
	errorText?: string;
	emptyText?: React.ReactNode;
	/** False when the page always has something else to give the focus to, and sees to it. */
	isWholePage?: boolean;
	className?: string;
	children: React.ReactNode;
}

/** For content that has something open over the page: true keeps it there, even if the list it comes from empties meanwhile. */
export const KeepContentContext = createContext<((isKept: boolean) => void) | null>(null);

/** Nothing here can have the focus: what surrounds it does. */
const Nothing: React.FC<{isWholePage: boolean; className: string; children: React.ReactNode}> = ({isWholePage, className, children}) => {
	const visit = useContext(VisitContext);
	useEffect(() => {
		if (!isWholePage) return;
		visit?.enter();
		visit?.rest();
	}, [visit, isWholePage]);
	return <div className={className}>{children}</div>;
};

export const QueryStateView: React.FC<QueryStateViewProps> = ({
	isLoading,
	error,
	isEmpty,
	onRetry,
	loadingText,
	errorText,
	emptyText,
	isWholePage = true,
	className,
	children,
}) => {
	const t = useT();
	const [isKept, setIsKept] = useState(false);
	const stateClass = className ? `${css.state} ${className}` : css.state!;
	if (isLoading) return <div className={stateClass}>{loadingText ?? t('loading')}</div>;
	// A failed refresh never replaces content that is already loaded.
	if (!isEmpty || isKept) return <KeepContentContext.Provider value={setIsKept}>{children}</KeepContentContext.Provider>;
	if (!error) return <Nothing isWholePage={isWholePage} className={stateClass}>{emptyText ?? t('nothingYet')}</Nothing>;
	return (
		<div className={stateClass}>
			<ErrorRetry message={errorText ?? presentError(error)} onRetry={onRetry} />
		</div>
	);
};

QueryStateView.displayName = 'QueryStateView';
