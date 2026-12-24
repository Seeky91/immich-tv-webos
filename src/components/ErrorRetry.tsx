import React, {useCallback, useContext, useEffect, useLayoutEffect, useRef} from 'react';
import Button from '@enact/sandstone/Button';
import {spottableClass} from '@enact/spotlight/Spottable';
import {VisitContext} from '../hooks/useFocusOnVisit';
import {useT} from '../i18n';
import {focusIfLost} from '../utils/spotlight';
import css from './ErrorRetry.module.less';

interface ErrorRetryProps {
	message: string;
	onRetry: () => void;
	/** False while something else covers the page. */
	takesLostFocus?: boolean;
}

/** What could not be loaded, and the button to try again. */
export const ErrorRetry: React.FC<ErrorRetryProps> = ({message, onRetry, takesLostFocus = true}) => {
	const t = useT();
	const visit = useContext(VisitContext);
	const rootRef = useRef<HTMLDivElement>(null);

	// A failure tends to leave focus nowhere: at launch, in a view just opened, after a new try that
	// made way for the loading text. Only as the message shows up: focus lost later is not ours.
	useEffect(() => {
		const button = rootRef.current?.querySelector<HTMLElement>(`.${spottableClass}`);
		if (!button || !takesLostFocus) return;
		visit?.enter(button);
		focusIfLost(button);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visit]);

	// Gone with the focus, whether it was pressed or the network came back: what loads takes it.
	useLayoutEffect(() => {
		const root = rootRef.current;
		return () => {
			if (root?.contains(document.activeElement)) visit?.waitForContent();
		};
	}, [visit]);

	const handleClick = useCallback(() => onRetry(), [onRetry]);

	return (
		<div ref={rootRef} className={css.error}>
			<div className={css.message}>{message}</div>
			<Button size="small" onClick={handleClick}>
				{t('tryAgain')}
			</Button>
		</div>
	);
};

ErrorRetry.displayName = 'ErrorRetry';
