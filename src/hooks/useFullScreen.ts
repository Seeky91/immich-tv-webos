import {useCallback, useEffect, useMemo, useState} from 'react';
import {flushSync} from 'react-dom';
import {monthKey, timelineDate} from '../domain/transforms';
import type {DayGroup, TimelineAsset} from '../domain/types';
import type {Timeline} from './useTimeline';

type Shown =
	| {kind: 'photo'; asset: TimelineAsset}
	// `start`: the photo it was started from, null when it was started from the page.
	| {kind: 'slideshow'; start: TimelineAsset | null};

interface FullScreenOptions {
	// The photos: a list of days, or a timeline whose months load on demand.
	groups?: DayGroup[];
	timeline?: Timeline;
	/** Gives the focus back to the page: to the photo seen last, or null after a slideshow started from the page. */
	onClose: (lastSeen: TimelineAsset | null) => void;
}

const NO_ASSETS: TimelineAsset[] = [];

function loadedAssets({groups, timeline}: Pick<FullScreenOptions, 'groups' | 'timeline'>): TimelineAsset[] {
	const days = timeline ? timeline.allBuckets.flatMap(({timeBucket}) => timeline.loadedMonths.get(timeBucket) ?? []) : groups;
	return days?.flatMap(({assets}) => assets) ?? NO_ASSETS;
}

const isIn = (days: DayGroup[] | undefined, {id}: TimelineAsset): boolean => !!days?.some(({assets}) => assets.some((asset) => asset.id === id));

/** A photo or a slideshow over the whole page. The page renders the result with <FullScreen>. */
export function useFullScreen({groups, timeline, onClose}: FullScreenOptions) {
	const [shown, setShown] = useState<Shown | null>(null);
	const hasShown = !!shown;
	const photo = shown?.kind === 'photo' ? shown.asset : null;
	// The one on screen may go from the page behind it, deleted on the server: Left and Right lead from where it was.
	const [days, setDays] = useState(groups);
	if (days !== groups && !(photo && isIn(days, photo) && !isIn(groups, photo))) setDays(groups);
	// Only while it is of use: a library has tens of thousands of photos, and grows with each month loaded.
	const loaded = useMemo(() => (hasShown ? loadedAssets({groups: days, timeline}) : NO_ASSETS), [hasShown, days, timeline]);

	const slideshow = shown?.kind === 'slideshow' ? shown : null;
	const loadedIndex = photo ? loaded.findIndex(({id}) => id === photo.id) : -1;
	// A slideshow can end on a photo whose month is not loaded: it opens at once, alone until then.
	const isAlone = !!photo && loadedIndex < 0;
	const assets = useMemo(() => (isAlone ? [photo] : loaded), [isAlone, photo, loaded]);
	const index = isAlone ? 0 : loadedIndex;

	// Loads the month of the photo, then its neighbours, so that paging rarely hits a gap.
	useEffect(() => {
		if (!timeline || !photo) return;
		const month = monthKey(timelineDate(photo));
		const at = timeline.allBuckets.findIndex(({timeBucket}) => monthKey(timeBucket) === month);
		const own = timeline.allBuckets[at];
		if (!own) return;
		const around = timeline.loadedMonths.has(own.timeBucket) ? timeline.allBuckets.slice(Math.max(0, at - 1), at + 2) : [own];
		timeline.requestMonths(around.map(({timeBucket}) => timeBucket));
	}, [timeline, photo]);

	const openPhoto = useCallback((asset: TimelineAsset) => setShown({kind: 'photo', asset}), []);

	const navigate = useCallback(
		(direction: 'prev' | 'next') =>
			setShown((current) => {
				if (current?.kind !== 'photo') return current;
				const at = assets.findIndex(({id}) => id === current.asset.id);
				const asset = at < 0 ? undefined : assets[direction === 'prev' ? at - 1 : at + 1];
				return asset ? {kind: 'photo', asset} : current;
			}),
		[assets]
	);

	const startSlideshow = useCallback(() => setShown((current) => ({kind: 'slideshow', start: current?.kind === 'photo' ? current.asset : null})), []);

	const close = useCallback(
		(lastSeen: TimelineAsset | null) => {
			// The page has to be back before it can take the focus.
			flushSync(() => setShown(null));
			onClose(lastSeen);
		},
		[onClose]
	);
	const closePhoto = useCallback(() => close(photo), [close, photo]);
	const exitSlideshow = useCallback(
		(last: TimelineAsset | null) => {
			if (slideshow?.start) openPhoto(last ?? slideshow.start);
			else close(null);
		},
		[slideshow, openPhoto, close]
	);

	return {isOpen: hasShown, assets, timeline, index, isAlone, slideshow, openPhoto, navigate, startSlideshow, closePhoto, exitSlideshow};
}
