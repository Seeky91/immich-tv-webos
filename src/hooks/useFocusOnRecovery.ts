import {useEffect, useRef} from 'react';
import {focusIfLost} from '../utils/spotlight';

/**
 * Once a failure is over, gives the focus to what loaded, if it went away with the Try again button. The target is
 * undefined while there is nowhere to go yet.
 */
export function useFocusOnRecovery(hasFailed: boolean, target: string | undefined): void {
	const recoversRef = useRef(false);
	useEffect(() => {
		if (hasFailed) recoversRef.current = true;
		if (hasFailed || !recoversRef.current || !target) return;
		recoversRef.current = false;
		focusIfLost(target);
	}, [hasFailed, target]);
}
