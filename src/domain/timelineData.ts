import type {DayGroup, TimelineAsset, TimelineBucket} from './types';

export interface LoadedMonth {
	days: DayGroup[];
	/** How many photos the index gave this month when it was read. */
	indexCount: number;
}

/** What is known of a timeline: the index of its months, and those loaded so far. */
export interface TimelineData {
	buckets: TimelineBucket[];
	loaded: ReadonlyMap<string, LoadedMonth>;
}

/** As after a first import, under Recently added: 30,000 photos are an answer of 6 MB. */
const HUGE_MONTH = 10000;

/** Loaded, but the index has said otherwise since: its photos stay until they are read again. */
export function isOutOfDate({buckets, loaded}: TimelineData, timeBucket: string): boolean {
	const month = loaded.get(timeBucket);
	return !!month && buckets.some((bucket) => bucket.timeBucket === timeBucket && bucket.count !== month.indexCount);
}

/**
 * The months to read before a fresh index can be shown. The loaded months on screen, whatever their count says: a photo
 * added and another deleted leave it as it was. Only a huge one has to have another count. And at the start of the
 * timeline, the new months that come in above.
 */
export function monthsToRead({buckets, loaded}: TimelineData, freshBuckets: TimelineBucket[], onScreen: string[]): string[] {
	const isKnown = (timeBucket: string) => buckets.some((bucket) => bucket.timeBucket === timeBucket);
	const isAtStart = !!buckets[0] && onScreen.includes(buckets[0].timeBucket);
	const isWorthReading = ({timeBucket, count}: TimelineBucket) => {
		const month = loaded.get(timeBucket);
		return !!month && onScreen.includes(timeBucket) && (count <= HUGE_MONTH || count !== month.indexCount);
	};
	return freshBuckets
		.filter((bucket, index) => isWorthReading(bucket) || (isAtStart && index < onScreen.length && !isKnown(bucket.timeBucket)))
		.map(({timeBucket}) => timeBucket);
}

/** The timeline under a fresh index, with the months read since. The other loaded months stay as they are. */
export function withFreshIndex(current: TimelineData, buckets: TimelineBucket[], read: ReadonlyMap<string, DayGroup[]>): TimelineData {
	const loaded = new Map<string, LoadedMonth>();
	for (const {timeBucket, count} of buckets) {
		const before = current.loaded.get(timeBucket);
		const fresh = read.get(timeBucket);
		if (fresh) {
			const days = keepUnchangedDays(before?.days ?? [], fresh);
			loaded.set(timeBucket, before?.indexCount === count && before.days === days ? before : {days, indexCount: count});
		} else if (before) loaded.set(timeBucket, before);
	}
	const isUnchanged = loaded.size === current.loaded.size && Array.from(loaded).every(([timeBucket, month]) => current.loaded.get(timeBucket) === month);
	return {buckets, loaded: isUnchanged ? current.loaded : loaded};
}

/** What the library with the photos of partners says of the one without. The months not loaded keep the count of both. */
export function withoutPartners({buckets, loaded}: TimelineData): TimelineData {
	const own = new Map<string, LoadedMonth>();
	for (const [timeBucket, month] of loaded) {
		const days = month.days
			.map((day) => {
				const assets = day.assets.filter(({isPartners}) => !isPartners);
				return assets.length === day.assets.length ? day : {...day, assets, count: assets.length};
			})
			.filter(({assets}) => assets.length);
		own.set(timeBucket, {days, indexCount: days.reduce((sum, {assets}) => sum + assets.length, 0)});
	}
	const kept = buckets.map((bucket) => ({...bucket, count: own.get(bucket.timeBucket)?.indexCount ?? bucket.count})).filter(({count}) => count);
	return {buckets: kept, loaded: own};
}

function hasSameItems<T>(a: T[], b: T[]): boolean {
	return a.length === b.length && a.every((item, index) => item === b[index]);
}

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
