import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {focusManager, onlineManager, useQuery, useQueryClient} from '@tanstack/react-query';
import {ASSETS_QUERY_CONFIG, CHECK_DEADLINE_MS, REFRESH_INTERVAL_MS, REFRESH_ON_RETURN, useLastFailure} from './queryConfig';
import {useIsOnScreen} from './useIsOnScreen';
import {useRepository} from '../domain/RepositoryContext';
import {isOutOfDate, monthsToRead, withFreshIndex, withoutPartners, type LoadedMonth, type TimelineData} from '../domain/timelineData';
import {groupAssetsByDay} from '../domain/transforms';
import type {PhotoRepository} from '../domain/PhotoRepository';
import {MAIN_TIMELINE, type DayGroup, type TimelineBucket, type TimelineScope} from '../domain/types';
import {withDeadline} from '../utils/deadline';
import {arrowsAtRest} from '../utils/heldKey';

function scopeKey(scope: TimelineScope): string {
	switch (scope.kind) {
		case 'main':
		case 'recent':
			return scope.withPartners ? scope.kind : `${scope.kind}:own`;
		case 'album':
			return `album:${scope.albumId}:${scope.order}`;
		case 'person':
			return `person:${scope.personId}`;
		case 'favorites':
		case 'archive':
			return scope.kind;
	}
}

export interface RequestMonthsOptions {
	// Clears failed months first so an explicit user action (scrubber jump) retries them,
	// while passive scrolling doesn't hammer a broken server.
	retryFailed?: boolean;
}

/** A timeline as it loads: its months, those loaded so far, and how to get the others. */
export interface Timeline {
	scope: TimelineScope;
	allBuckets: TimelineBucket[];
	loadedMonths: ReadonlyMap<string, DayGroup[]>;
	failedMonths: ReadonlySet<string>;
	requestMonths: (timeBuckets: string[], options?: RequestMonthsOptions) => void;
	fetchMonth: (timeBucket: string) => Promise<DayGroup[]>;
	/** Those on screen are kept up to date closely. Null: something covers them, and nothing changes behind it. */
	setMonthsOnScreen: (timeBuckets: string[] | null) => void;
}

/**
 * Whether the start of a timeline has something to focus: its first photos, or the Try again button in their place.
 * Months load in any order: before that, the grid may hold no card, and the focus would land on the date rail.
 */
export const hasStart = ({allBuckets, loadedMonths, failedMonths}: Timeline): boolean => {
	const first = allBuckets[0]?.timeBucket ?? '';
	return loadedMonths.has(first) || failedMonths.has(first);
};

// Months asked for and not loaded, replaced wholesale on account or scope switch so completions
// belonging to a previous one can be discarded by identity.
interface MonthRequests {
	repository: PhotoRepository;
	scope: string;
	failed: Set<string>;
	pending: Set<string>;
}

const NO_BUCKETS: TimelineBucket[] = [];
const NO_LOADED_MONTHS: ReadonlyMap<string, LoadedMonth> = new Map();
const NO_FAILED_MONTHS: ReadonlySet<string> = new Set();

/**
 * Timeline data mirroring the Immich web client's TimelineManager: the bucket index gives a
 * full-month skeleton up front, then each month loads independently — on demand, in parallel,
 * kept for the session — instead of paginating a contiguous window. Jumping anywhere is then
 * just a scroll; already-visited months only load again once the library has changed.
 * `null` scope keeps it idle until the caller knows it (e.g. an album's order).
 */
export const useTimeline = (scopeInput: TimelineScope | null = MAIN_TIMELINE) => {
	const repository = useRepository();
	const queryClient = useQueryClient();
	const isOnScreen = useIsOnScreen();
	const key = scopeInput ? scopeKey(scopeInput) : '';
	const isShared = scopeInput?.kind === 'album' && scopeInput.isShared;
	// Callers may pass a fresh-but-equal object each render; identity follows the content.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const scope = useMemo(() => scopeInput, [key, isShared]);
	const order = scope && 'order' in scope ? scope.order : undefined;
	const queryKey = useMemo(() => ['timeline', key], [key]);
	// The library with the photos of partners when this one is without, or the reverse. It stands in for this one, but
	// for those photos, until this one is there, and leaves it the months that are the same: those that have the same count.
	const other = useMemo(() => {
		if (scope?.kind !== 'main') return undefined;
		const data = queryClient.getQueryData<TimelineData>(['timeline', scopeKey({...scope, withPartners: !scope.withPartners})]);
		return data && !scope.withPartners ? withoutPartners(data) : data;
	}, [queryClient, scope]);

	const readMonth = useCallback(
		(timeBucket: string, signal?: AbortSignal) => repository.getBucketAssets(timeBucket, scope ?? MAIN_TIMELINE, signal).then((assets) => groupAssetsByDay(assets, order)),
		[repository, scope, order]
	);

	const onScreenRef = useRef<string[] | null>([]);
	const isRefreshDueRef = useRef(false);

	/**
	 * Reads the index and, from the second time on, what has changed since, to show it all at once. An error leaves what
	 * is on screen as it is, until the next time.
	 */
	const readTimeline = async (isLeft?: AbortSignal): Promise<TimelineData> => {
		const own = queryClient.getQueryData<TimelineData>(queryKey);
		if (own && !onScreenRef.current) {
			isRefreshDueRef.current = true;
			return own;
		}
		const known = own ?? other;
		const asked = scope ?? MAIN_TIMELINE;
		const buckets = await (known ? withDeadline(CHECK_DEADLINE_MS, (signal) => repository.getBuckets(asked, signal), isLeft) : repository.getBuckets(asked));
		// The months read for a slideshow are not kept up to date below: the next one reads them again.
		queryClient.removeQueries({queryKey: ['timeline-month', key], predicate: ({state}) => state.fetchStatus === 'idle'});
		if (!known) return {buckets, loaded: NO_LOADED_MONTHS};
		const read = new Map<string, DayGroup[]>();
		for (;;) {
			await arrowsAtRest();
			// Months may have loaded, and the user may have moved, since the last turn.
			const current = queryClient.getQueryData<TimelineData>(queryKey) ?? known;
			if (isLeft?.aborted) return current;
			const onScreen = onScreenRef.current;
			if (!onScreen) {
				isRefreshDueRef.current = true;
				// The first time, its index at least: it may lack months that the other library has.
				return own ? current : withFreshIndex(current, buckets, read);
			}
			const missing = monthsToRead(current, buckets, onScreen).filter((timeBucket) => !read.has(timeBucket));
			if (!missing.length) return withFreshIndex(current, buckets, read);
			await withDeadline(CHECK_DEADLINE_MS, (signal) => Promise.all(missing.map(async (timeBucket) => read.set(timeBucket, await readMonth(timeBucket, signal)))), isLeft);
		}
	};

	/**
	 * A check ends as the user leaves, for another view or another app. The one due on the way back would otherwise join
	 * it, and be content with what the server said before: the arrows can hold it back for long. So does the first reading
	 * of a library that the other one stands in for.
	 */
	const stayRef = useRef<AbortController | null>(null);
	useEffect(() => {
		if (!isOnScreen) return undefined;
		const leave = () => stayRef.current?.abort();
		const unsubscribe = focusManager.subscribe((isInForeground) => { if (!isInForeground) leave(); });
		return () => {
			unsubscribe();
			leave();
		};
	}, [isOnScreen, queryKey]);
	const checkTimeline = (): Promise<TimelineData> => {
		if (!queryClient.getQueryData<TimelineData>(queryKey) && !other) return readTimeline();
		const {signal} = (stayRef.current = new AbortController());
		const left = new Promise<TimelineData>((resolve) => {
			signal.addEventListener('abort', () => {
				const own = queryClient.getQueryData<TimelineData>(queryKey);
				if (own) resolve(own);
				// As if nothing had been asked: the other library goes on standing in for this one, and is never taken for it.
				else void queryClient.cancelQueries({queryKey, exact: true});
			});
		});
		return Promise.race([readTimeline(signal), left]);
	};

	const query = useQuery({
		...ASSETS_QUERY_CONFIG,
		...REFRESH_ON_RETURN,
		queryKey,
		queryFn: checkTimeline,
		placeholderData: other,
		staleTime: 0,
		gcTime: 30 * 60 * 1000,
		enabled: !!scope && isOnScreen,
		refetchInterval: REFRESH_INTERVAL_MS,
	});
	const {refetch: check} = query;
	const {data, isLoading, error, retry: refetch} = useLastFailure(query);
	const isError = !!error;
	const buckets = data?.buckets ?? NO_BUCKETS;
	const loaded = data?.loaded ?? NO_LOADED_MONTHS;
	const loadedMonths = useMemo<ReadonlyMap<string, DayGroup[]>>(() => new Map(Array.from(loaded, ([timeBucket, {days}]) => [timeBucket, days])), [loaded]);

	const setMonthsOnScreen = useCallback(
		(timeBuckets: string[] | null) => {
			const before = onScreenRef.current;
			onScreenRef.current = timeBuckets;
			if (!timeBuckets) return;
			const known = queryClient.getQueryData<TimelineData>(queryKey);
			const comesOutOfDate = !!known && timeBuckets.some((timeBucket) => !before?.includes(timeBucket) && isOutOfDate(known, timeBucket));
			if (!isRefreshDueRef.current && !comesOutOfDate) return;
			isRefreshDueRef.current = false;
			void check({cancelRefetch: false});
		},
		[queryClient, queryKey, check]
	);

	// Tagged with its owning repository + scope and derived as empty after a switch — no reset
	// effect (react-hooks/set-state-in-effect, Enact CI strict).
	const [failedState, setFailedState] = useState<{repository: PhotoRepository; scope: string; months: ReadonlySet<string>} | null>(null);
	const failedMonths = failedState?.repository === repository && failedState.scope === key ? failedState.months : NO_FAILED_MONTHS;
	const requestsRef = useRef<MonthRequests | null>(null);

	const fetchMonth = useCallback(
		(timeBucket: string): Promise<DayGroup[]> => {
			const known = queryClient.getQueryData<TimelineData>(queryKey);
			const month = known?.loaded.get(timeBucket);
			if (month && !isOutOfDate(known!, timeBucket)) return Promise.resolve(month.days);
			const answer = queryClient.fetchQuery({
				queryKey: ['timeline-month', key, timeBucket],
				queryFn: ({signal}) => readMonth(timeBucket, signal),
				staleTime: Infinity,
				gcTime: Infinity,
				networkMode: ASSETS_QUERY_CONFIG.networkMode,
				retry: ASSETS_QUERY_CONFIG.retry,
			});
			return month ? answer.catch(() => month.days) : answer;
		},
		[queryClient, queryKey, key, readMonth]
	);

	const requestMonths = useCallback(
		(timeBuckets: string[], {retryFailed = false}: RequestMonthsOptions = {}) => {
			const known = queryClient.getQueryData<TimelineData>(queryKey);
			if (!scope || !known) return;
			if (!requestsRef.current || requestsRef.current.repository !== repository || requestsRef.current.scope !== key) {
				requestsRef.current = {repository, scope: key, failed: new Set(), pending: new Set()};
			}
			const requests = requestsRef.current;
			if (retryFailed && requests.failed.size > 0) {
				requests.failed = new Set();
				setFailedState({repository, scope: key, months: new Set()});
			}
			for (const timeBucket of timeBuckets) {
				if (known.loaded.has(timeBucket) || requests.pending.has(timeBucket) || requests.failed.has(timeBucket)) {
					continue;
				}
				requests.pending.add(timeBucket);
				const indexCount = known.buckets.find((bucket) => bucket.timeBucket === timeBucket)?.count ?? 0;
				fetchMonth(timeBucket)
					.then((days) => {
						queryClient.setQueryData<TimelineData>(queryKey, (current) => current && {...current, loaded: new Map(current.loaded).set(timeBucket, {days, indexCount})});
					})
					.catch(() => {
						if (requestsRef.current !== requests) return;
						requests.failed.add(timeBucket);
						setFailedState({repository, scope: key, months: new Set(requests.failed)});
					})
					.then(() => requests.pending.delete(timeBucket));
			}
		},
		[repository, queryClient, queryKey, key, scope, fetchMonth]
	);

	// Back online, failed months are free again: the grid asks for those around the screen.
	useEffect(() => onlineManager.subscribe((online) => { if (online) requestMonths([], {retryFailed: true}); }), [requestMonths]);

	const timeline = useMemo<Timeline>(
		() => ({scope: scope ?? MAIN_TIMELINE, allBuckets: buckets, loadedMonths, failedMonths, requestMonths, fetchMonth, setMonthsOnScreen}),
		[scope, buckets, loadedMonths, failedMonths, requestMonths, fetchMonth, setMonthsOnScreen]
	);

	return {
		allBuckets: buckets,
		isLoading,
		isError,
		error,
		refetch,
		loadedMonths,
		failedMonths,
		requestMonths,
		timeline,
	};
};
