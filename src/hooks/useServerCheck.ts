import {useCallback} from 'react';
import {useQuery} from '@tanstack/react-query';
import {APIError} from '../api/client';
import {useRepository} from '../domain/RepositoryContext';
import {useT} from '../i18n';
import {presentError} from '../utils/presentError';

const TIMEOUT_MS = 10 * 1000;

const giveUp = () => new Promise<never>((_, reject) => void setTimeout(() => reject(new APIError('No answer in time')), TIMEOUT_MS));

/** Asks the server for its version as the caller shows up, then on demand: whether it answers, and how fast. */
export function useServerCheck() {
	const t = useT();
	const repository = useRepository();
	const {data, error, isFetching, refetch} = useQuery({
		queryKey: ['server-check'],
		queryFn: async () => {
			const start = performance.now();
			const version = await Promise.race([repository.getServerVersion(), giveUp()]);
			return {version, ms: Math.round(performance.now() - start)};
		},
		networkMode: 'always',
		retry: false,
		staleTime: 0,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});
	// One at a time: started over at each press, a slow server would never be given the time to answer.
	const check = useCallback(() => refetch({cancelRefetch: false}), [refetch]);
	const outcome = () => {
		if (error instanceof APIError && error.isUnexpectedAnswer) return t('authNotImmich');
		return error ? presentError(error) : t('settingsTestPassed', {ms: data?.ms ?? 0});
	};
	return {serverVersion: data?.version, status: isFetching ? t('settingsTesting') : outcome(), check};
}
