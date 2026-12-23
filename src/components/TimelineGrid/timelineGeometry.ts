import type {DayGroup, TimelineAsset, TimelineBucket} from '../../domain/types';
import type {JustifiedLayoutResult} from '../../utils/justifiedLayout';

// Keyed by content identity, not position: a month loading above must not remount (and blur)
// the days already on screen.
export interface TimelineDay {
	key: string;
	top: number;
	height: number;
	group: DayGroup;
	layout: JustifiedLayoutResult | undefined;
}

/**
 * Every rendered position in the timeline, in content px, from one source of truth. Unloaded
 * months have no days: they are only space, reserved by the month extents.
 */
export interface TimelineGeometry {
	days: TimelineDay[];
	totalHeight: number;
	// The months and their extents; empty when the grid shows a plain list of day groups.
	months: string[];
	bucketOffsets: number[];
	bucketHeights: number[];
}

type MeasureDay = (group: DayGroup) => Pick<TimelineDay, 'height' | 'layout'>;

interface MonthSkeleton {
	allBuckets: TimelineBucket[];
	loadedMonths: ReadonlyMap<string, DayGroup[]>;
	bucketOffsets: number[];
	bucketHeights: number[];
}

function stackDays(days: TimelineDay[], groups: DayGroup[], top: number, measure: MeasureDay): number {
	for (const group of groups) {
		const {height, layout} = measure(group);
		days.push({key: `day:${group.timeBucket}`, top, height, group, layout});
		top += height;
	}
	return top;
}

export function buildGeometry(measure: MeasureDay, source: DayGroup[] | MonthSkeleton): TimelineGeometry {
	const days: TimelineDay[] = [];
	if (Array.isArray(source)) {
		const totalHeight = stackDays(days, source, 0, measure);
		return {days, totalHeight, months: [], bucketOffsets: [], bucketHeights: []};
	}
	const {allBuckets, loadedMonths, bucketOffsets, bucketHeights} = source;
	allBuckets.forEach((bucket, bucketIndex) => {
		const monthGroups = loadedMonths.get(bucket.timeBucket);
		if (monthGroups) stackDays(days, monthGroups, bucketOffsets[bucketIndex] ?? 0, measure);
	});
	const last = bucketHeights.length - 1;
	return {
		days,
		totalHeight: last >= 0 ? (bucketOffsets[last] ?? 0) + (bucketHeights[last] ?? 0) : 0,
		months: allBuckets.map(({timeBucket}) => timeBucket),
		bucketOffsets,
		bucketHeights,
	};
}

/** Index range [start, end) of the items intersecting [top, bottom); items are sorted top to bottom (rows of cards share a top). */
export function itemsInRange(items: ReadonlyArray<{top: number; height: number}>, top: number, bottom: number): [number, number] {
	let low = 0;
	let high = items.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		const item = items[middle]!;
		if (item.top + item.height <= top) low = middle + 1;
		else high = middle;
	}
	let end = low;
	while (end < items.length && items[end]!.top < bottom) end++;
	return [low, end];
}

export function bucketIndexAtOffset(bucketOffsets: number[], bucketHeights: number[], scrollTop: number): number {
	let low = 0;
	let high = bucketOffsets.length - 1;
	while (low <= high) {
		const middle = Math.floor((low + high) / 2);
		const start = bucketOffsets[middle] ?? 0;
		const end = start + (bucketHeights[middle] ?? 0);
		if (scrollTop < start) high = middle - 1;
		else if (scrollTop >= end) low = middle + 1;
		else return middle;
	}
	return Math.max(0, Math.min(bucketOffsets.length - 1, low));
}

export interface FailedStretch {
	// Its first month.
	timeBucket: string;
	top: number;
	bottom: number;
}

/** Runs of consecutive months that failed to load, for those that reach into the range. */
export function failedStretches(
	buckets: TimelineBucket[],
	failedMonths: ReadonlySet<string>,
	{bucketOffsets, bucketHeights}: Pick<TimelineGeometry, 'bucketOffsets' | 'bucketHeights'>,
	top: number,
	bottom: number
): FailedStretch[] {
	const stretches: FailedStretch[] = [];
	if (!failedMonths.size) return stretches;
	const hasFailed = (index: number) => !!buckets[index] && failedMonths.has(buckets[index]!.timeBucket);
	let index = bucketIndexAtOffset(bucketOffsets, bucketHeights, Math.max(0, top));
	while (hasFailed(index) && hasFailed(index - 1)) index--;
	for (; index < buckets.length && bucketOffsets[index]! < bottom; index++) {
		if (!hasFailed(index)) continue;
		let last = index;
		while (hasFailed(last + 1)) last++;
		stretches.push({timeBucket: buckets[index]!.timeBucket, top: bucketOffsets[index]!, bottom: bucketOffsets[last]! + bucketHeights[last]!});
		index = last;
	}
	return stretches;
}

/**
 * Where a stretch shows its message: in the part on screen, or at the edge nearest to it. A little
 * above the middle, so that the first month's still counts as the first row (Up leaves the grid).
 */
export function noticeTop(stretch: FailedStretch, noticeHeight: number, screenTop: number, screenBottom: number): number {
	const visibleTop = Math.max(stretch.top, screenTop);
	const visibleBottom = Math.min(stretch.bottom, screenBottom);
	const top = visibleTop + (visibleBottom - visibleTop) * 0.4 - noticeHeight / 2;
	return Math.round(Math.max(stretch.top, Math.min(stretch.bottom - noticeHeight, top)));
}

/** A photo, and the day it is shown in. */
export interface PhotoPlace {
	day: string;
	id: string;
}

const firstPhoto = ({days}: TimelineGeometry): TimelineAsset | undefined => (days[0]?.top === 0 ? days[0].group.assets[0] : undefined);

/** Photos have come in or gone at the very start of the timeline, with its first row in view: `startHeight` is what stands above it. */
export function isNewStart(previous: TimelineGeometry, next: TimelineGeometry, scrollTop: number, startHeight: number): boolean {
	const [before, after] = [firstPhoto(previous), firstPhoto(next)];
	return scrollTop <= startHeight && !!before && !!after && before.id !== after.id;
}

/**
 * The photo itself if it is still in its day, or else the closest one left: the next of the day, the previous, then
 * those of the days after and before.
 */
export function closestPhotoLeft(previous: TimelineGeometry, next: TimelineGeometry, {day, id}: PhotoPlace): PhotoPlace | null {
	const start = previous.days.findIndex(({key}) => key === day);
	if (start < 0) return null;
	const nextByKey = new Map(next.days.map(({key, group}) => [key, group.assets]));
	const findIn = (index: number, closest: (photos: TimelineAsset[]) => number): PhotoPlace | null => {
		const {key, group} = previous.days[index]!;
		const left = new Set(nextByKey.get(key)?.map((photo) => photo.id));
		const isLeft = (photo: TimelineAsset) => left.has(photo.id);
		const from = closest(group.assets);
		const photo = group.assets.slice(from).find(isLeft) ?? group.assets.slice(0, from).reverse().find(isLeft);
		return photo ? {day: key, id: photo.id} : null;
	};
	let found = findIn(start, (photos) => photos.findIndex((photo) => photo.id === id));
	for (let index = start + 1; !found && index < previous.days.length; index++) found = findIn(index, () => 0);
	for (let index = start - 1; !found && index >= 0; index--) found = findIn(index, (photos) => photos.length - 1);
	return found;
}

/**
 * How far a day has moved, null if nothing of it can tell. One whose photos have changed goes by a row that is still
 * there: that of the photo in focus, or else the first in view.
 */
function dayShift(before: TimelineDay, after: TimelineDay, scrollTop: number, focusedPhoto: string | undefined): number | null {
	if (after.group === before.group && after.height === before.height) return after.top - before.top;
	if (!before.layout || !after.layout) return null;
	const {assets} = before.group;
	const indexAfter = new Map(after.group.assets.map(({id}, index) => [id, index]));
	const focused = assets.findIndex(({id}) => id === focusedPhoto && indexAfter.has(id));
	// The rows start under the date, which is left out here: it only passes over a row almost out of view.
	const [firstInView] = itemsInRange(before.layout.assetLayouts, scrollTop - before.top, Infinity);
	for (let index = focused < 0 ? firstInView : focused; index < assets.length; index++) {
		const to = indexAfter.get(assets[index]!.id);
		if (to !== undefined) return after.top + after.layout.assetLayouts[to]!.top - before.top - before.layout.assetLayouts[index]!.top;
	}
	return null;
}

/**
 * Scroll position in `next` that keeps on-screen content where it was in `previous`.
 *
 * A day in view that exists in both geometries is pinned, whatever loaded, came in or went away
 * around it. The day of the photo in focus, or else the top-most one: with a month missing
 * between the two, pinning the latter would push the focus out of the screen. With no surviving
 * day in view (only an unloaded month's space, e.g. right after a scrubber jump), the position
 * stays at the same fraction of the month at the top, or of what follows it if it is gone.
 *
 * `focusedDay`: the key of the day of the photo in focus, empty if the focus is elsewhere, null while the
 * user waits for the month at the top rather than being on a photo. `focusedPhoto`: its id, where it is known.
 */
export function anchoredScrollTop(
	previous: TimelineGeometry,
	next: TimelineGeometry,
	scrollTop: number,
	viewportHeight: number,
	focusedDay: string | null = null,
	focusedPhoto?: string
): number {
	const [start, end] = itemsInRange(previous.days, scrollTop, scrollTop + viewportHeight);
	// Resting on the start of a month that had not loaded (app launch, scrubber jump): that start is
	// what the user is waiting for, even if a later month was already in view below it. Browsers cut
	// scrollTop to a whole pixel, which can leave it just above that start: hence the pixel added.
	const topBucket = bucketIndexAtOffset(previous.bucketOffsets, previous.bucketHeights, scrollTop + 1);
	const monthTop = previous.bucketOffsets[topBucket];
	if (focusedDay === null && monthTop !== undefined && Math.abs(scrollTop - monthTop) < 1) {
		const firstDay = previous.days[start];
		const bucket = next.months.indexOf(previous.months[topBucket]!);
		if (bucket >= 0 && (!firstDay || firstDay.top >= monthTop + (previous.bucketHeights[topBucket] ?? 0))) return next.bucketOffsets[bucket] ?? scrollTop;
	}
	if (start < end) {
		const nextByKey = new Map(next.days.map((day) => [day.key, day]));
		const inView = previous.days.slice(start, end);
		const focused = inView.filter((day) => day.key === focusedDay);
		for (const before of [...focused, ...inView]) {
			const after = nextByKey.get(before.key);
			const shift = after ? dayShift(before, after, scrollTop, focusedPhoto) : null;
			if (shift !== null) return scrollTop + shift;
		}
	}
	const top = bucketIndexAtOffset(previous.bucketOffsets, previous.bucketHeights, scrollTop);
	const following = previous.months.findIndex((month, index) => index >= top && next.months.includes(month));
	if (following < 0) return scrollTop;
	const bucket = next.months.indexOf(previous.months[following]!);
	const previousHeight = previous.bucketHeights[following] ?? 0;
	const ratio = following === top && previousHeight > 0 ? Math.min(1, Math.max(0, (scrollTop - (previous.bucketOffsets[following] ?? 0)) / previousHeight)) : 0;
	return (next.bucketOffsets[bucket] ?? 0) + ratio * (next.bucketHeights[bucket] ?? 0);
}
