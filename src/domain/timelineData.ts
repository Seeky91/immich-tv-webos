import type {DayGroup, TimelineAsset, TimelineBucket} from './types';

export interface LoadedMonth {
	days: DayGroup[];
	/** How many photos the index gave this month when it was read: it is out of date once the index says otherwise. */
	indexCount: number;
}

/** What is known of a timeline: the index of its months, and those loaded so far. */
export interface TimelineData {
	buckets: TimelineBucket[];
	loaded: ReadonlyMap<string, LoadedMonth>;
}

/**
 * The months to read before a fresh index can be shown. The loaded months on screen, whatever their count says: a photo
 * added and another deleted leave it as it was. And at the start of the timeline, the new months that come in above.
 */
export function monthsToRead({buckets, loaded}: TimelineData, freshBuckets: TimelineBucket[], onScreen: string[]): string[] {
	const isKnown = (timeBucket: string) => buckets.some((bucket) => bucket.timeBucket === timeBucket);
	const isAtStart = !!buckets[0] && onScreen.includes(buckets[0].timeBucket);
	return freshBuckets
		.map(({timeBucket}) => timeBucket)
		.filter((timeBucket, index) => (loaded.has(timeBucket) && onScreen.includes(timeBucket)) || (isAtStart && index < onScreen.length && !isKnown(timeBucket)));
}

/**
 * The timeline under a fresh index, with the months read since. The other loaded months stay if their count is the same;
 * otherwise they are let go, to load again when the user goes there.
 */
export function withFreshIndex(current: TimelineData, buckets: TimelineBucket[], read: ReadonlyMap<string, DayGroup[]>): TimelineData {
	const loaded = new Map<string, LoadedMonth>();
	for (const {timeBucket, count} of buckets) {
		const before = current.loaded.get(timeBucket);
		const fresh = read.get(timeBucket);
		const isCurrent = before?.indexCount === count;
		if (!fresh && !isCurrent) continue;
		const days = fresh ? keepUnchangedDays(before?.days ?? [], fresh) : before!.days;
		loaded.set(timeBucket, isCurrent && before.days === days ? before : {days, indexCount: count});
	}
	const isUnchanged = loaded.size === current.loaded.size && Array.from(loaded).every(([timeBucket, month]) => current.loaded.get(timeBucket) === month);
	return {buckets, loaded: isUnchanged ? current.loaded : loaded};
}

const hasSameItems = <T>(a: T[], b: T[]): boolean => a.length === b.length && a.every((item, index) => item === b[index]);

const isSamePhoto = (a: TimelineAsset, b: TimelineAsset): boolean => (Object.keys(b) as (keyof TimelineAsset)[]).every((key) => a[key] === b[key]);

// Days and photos that are as they were stay the same objects: their cards don't render again, nor is their layout computed again.
function keepUnchangedDays(before: DayGroup[], days: DayGroup[]): DayGroup[] {
	const daysBefore = new Map(before.map((day) => [day.timeBucket, day]));
	const kept = days.map((day) => {
		const dayBefore = daysBefore.get(day.timeBucket);
		if (!dayBefore) return day;
		const photosBefore = new Map(dayBefore.assets.map((photo) => [photo.id, photo]));
		const assets = day.assets.map((photo) => {
			const photoBefore = photosBefore.get(photo.id);
			return photoBefore && isSamePhoto(photoBefore, photo) ? photoBefore : photo;
		});
		return hasSameItems(dayBefore.assets, assets) ? dayBefore : {...day, assets};
	});
	return hasSameItems(before, kept) ? before : kept;
}
