import {anchoredScrollTop, buildGeometry, closestPhotoLeft, failedStretches, isNewStart, itemsInRange, noticeTop} from './timelineGeometry';
import type {DayGroup, TimelineBucket} from '../../domain/types';
import type {JustifiedLayoutResult} from '../../utils/justifiedLayout';

const day = (timeBucket: string, count = 1): DayGroup => ({
	timeBucket,
	assets: Array.from({length: count}, (_, i) => ({id: `${timeBucket}-${i}`, type: 'IMAGE' as const, ratio: 1.5, localDateTime: `${timeBucket}T12:00:00.000Z`, durationSeconds: null})),
	count,
});

const buckets: TimelineBucket[] = [
	{timeBucket: '2026-07-01', count: 2},
	{timeBucket: '2026-06-01', count: 2},
	{timeBucket: '2026-05-01', count: 2},
];

const heights: Record<string, number> = {'2026-07-02': 300, '2026-07-01': 200, '2026-06-20': 400, '2026-06-10': 600, '2026-05-05': 700};
const groupHeight = (group: DayGroup) => heights[group.timeBucket] ?? 0;
const measure = (group: DayGroup) => ({height: groupHeight(group), layout: undefined});

// Month heights are either the frozen estimate (unloaded) or the sum of their days.
function months(loaded: Record<string, DayGroup[]>, estimate = 1000) {
	const loadedMonths = new Map(Object.entries(loaded));
	const bucketHeights = buckets.map((bucket) => loadedMonths.get(bucket.timeBucket)?.reduce((sum, group) => sum + groupHeight(group), 0) ?? estimate);
	const bucketOffsets = bucketHeights.map((_, index) => bucketHeights.slice(0, index).reduce((sum, height) => sum + height, 0));
	return buildGeometry(measure, {allBuckets: buckets, loadedMonths, bucketOffsets, bucketHeights});
}

const july = [day('2026-07-02'), day('2026-07-01')];
const june = [day('2026-06-20'), day('2026-06-10')];
const may = [day('2026-05-05')];

describe('buildGeometry', () => {
	test('stacks loaded days at their month offset, unloaded months only reserving space', () => {
		const geometry = months({'2026-06-01': june});
		expect(geometry.days.map((item) => [item.key, item.top, item.height])).toEqual([
			['day:2026-06-20', 1000, 400],
			['day:2026-06-10', 1400, 600],
		]);
		expect(geometry.totalHeight).toBe(3000);
	});

	test('stacks a plain list of days', () => {
		const geometry = buildGeometry(measure, july);
		expect(geometry.days.map((item) => item.top)).toEqual([0, 300]);
		expect(geometry.totalHeight).toBe(500);
		expect(geometry.bucketOffsets).toEqual([]);
	});
});

describe('itemsInRange', () => {
	const items = [
		{top: 0, height: 100},
		{top: 100, height: 100},
		{top: 100, height: 100},
		{top: 200, height: 50},
		{top: 250, height: 500},
	];

	test('returns the items intersecting the range, rows sharing a top included', () => {
		expect(itemsInRange(items, 150, 260)).toEqual([1, 5]);
		expect(itemsInRange(items, 0, 100)).toEqual([0, 1]);
		expect(itemsInRange(items, 800, 900)).toEqual([5, 5]);
	});
});

describe('anchoredScrollTop', () => {
	test('a month loading below leaves the on-screen content in place', () => {
		const before = months({'2026-07-01': july});
		const after = months({'2026-07-01': july, '2026-06-01': june});
		expect(anchoredScrollTop(before, after, 250, 400)).toBe(250);
	});

	test('a month loading above shifts the scroll position by its height change', () => {
		const before = months({'2026-06-01': june});
		const after = months({'2026-07-01': july, '2026-06-01': june});
		// July's estimate (1000) became 500: June, on screen, moved up by 500.
		expect(anchoredScrollTop(before, after, 1200, 400)).toBe(700);
	});

	test('pins loaded content below a month that just loaded at the top of the viewport', () => {
		const before = months({'2026-06-01': june});
		const after = months({'2026-07-01': july, '2026-06-01': june});
		// Viewport [900, 1300): the end of July's reserved space, then June's first day.
		expect(anchoredScrollTop(before, after, 900, 400)).toBe(400);
	});

	test('stays at the start of a month that loads after a jump, whatever follows it in view', () => {
		const before = months({});
		const after = months({'2026-06-01': [day('2026-06-20')]});
		// Jumped to June's top: only unloaded space in view, then June loads short.
		expect(anchoredScrollTop(before, after, 1000, 1500)).toBe(1000);
	});

	test('stays at the very top when a later month of the first screen loads before the first one', () => {
		const before = months({'2026-06-01': june}, 300);
		const after = months({'2026-07-01': july, '2026-06-01': june}, 300);
		// July (estimate 300, really 500) and June are both on the first screen.
		expect(anchoredScrollTop(before, after, 0, 1080)).toBe(0);
	});

	test('once a photo has had the focus, keeps it in place when the first month loads above it', () => {
		const before = months({'2026-06-01': june}, 300);
		const after = months({'2026-07-01': july, '2026-06-01': june}, 300);
		expect(anchoredScrollTop(before, after, 0, 1080, 'day:2026-06-20')).toBe(200);
	});

	test('keeps the photo in focus in place, rather than the first one in view, when a month between them loads', () => {
		const before = months({'2026-07-01': july, '2026-05-01': may}, 300);
		const after = months({'2026-07-01': july, '2026-06-01': june, '2026-05-01': may}, 300);
		// July is 500 high, June estimated at 300 is really 1000: May moves down by 700.
		expect(anchoredScrollTop(before, after, 0, 1080, 'day:2026-07-02')).toBe(0);
		expect(anchoredScrollTop(before, after, 0, 1080, 'day:2026-05-05')).toBe(700);
	});

	test('goes by the first photo in view once the one in focus has left the screen', () => {
		const before = months({'2026-06-01': june, '2026-05-01': may});
		const after = months({'2026-07-01': july, '2026-06-01': june, '2026-05-01': may});
		expect(anchoredScrollTop(before, after, 2100, 400, 'day:2026-06-20')).toBe(1600);
	});

	test('a jump lands on its month although browsers cut the scroll position to a whole pixel', () => {
		// June starts at 1000.4: scrolled there, the browser reports 1000, the last pixel of July.
		const before = months({'2026-05-01': may}, 1000.4);
		const after = months({'2026-06-01': june, '2026-05-01': may}, 1000.4);
		expect(anchoredScrollTop(before, after, 1000, 1080)).toBeCloseTo(1000.4);
	});

	test('keeps the relative position inside a month that loaded under the whole viewport', () => {
		const before = months({});
		const after = months({'2026-06-01': june});
		// 25% into June's estimate stays 25% into June once loaded, whatever its real height.
		expect(anchoredScrollTop(before, after, 1250, 400)).toBe(1250);
		const shorter = months({'2026-06-01': [day('2026-06-20')]});
		expect(anchoredScrollTop(before, shorter, 1250, 400)).toBe(1100);
	});
});

describe('photos that come in and go', () => {
	// One photo a row, 100 high, under a date 50 high.
	const place = (group: DayGroup) => {
		const assetLayouts = group.assets.map((_, index) => ({left: 0, top: index * 100, width: 150, height: 100}));
		return {height: 50 + 100 * assetLayouts.length, layout: {assetLayouts, totalHeight: 100 * assetLayouts.length} as unknown as JustifiedLayoutResult};
	};
	const photos = (timeBucket: string, ...ids: string[]): DayGroup => ({...day(timeBucket, ids.length), assets: ids.map((id) => ({...day(timeBucket).assets[0]!, id}))});
	const geometryOf = (...groups: DayGroup[]) => buildGeometry(place, groups);
	const [THIRD, SECOND, FIRST] = ['2026-07-03', '2026-07-02', '2026-07-01'] as const;

	test('a day whose photos have changed is pinned on the row in focus, or on the first one left in view', () => {
		const before = geometryOf(photos(THIRD, 'a', 'b'), photos(SECOND, 'c', 'd', 'e', 'f'));
		const after = geometryOf(photos(THIRD, 'new', 'a', 'b'), photos(SECOND, 'c', 'new2', 'e', 'f'));
		// "d" is gone and "new2" is in: "e" and "f" have only moved by the photo added the day before.
		expect(anchoredScrollTop(before, after, 350, 300, `day:${SECOND}`, 'e')).toBe(450);
		expect(anchoredScrollTop(before, after, 350, 300)).toBe(450);
		// The day in focus has lost it, and the two rows above it.
		const shorter = geometryOf(photos(THIRD, 'a', 'b'), photos(SECOND, 'f'));
		expect(anchoredScrollTop(before, shorter, 550, 300, `day:${SECOND}`, 'e')).toBe(250);
	});

	test('the months are found again whatever came in or went away above them', () => {
		const at = (allBuckets: TimelineBucket[]) => buildGeometry(place, {
			allBuckets, loadedMonths: new Map(), bucketHeights: allBuckets.map(() => 1000), bucketOffsets: allBuckets.map((_, index) => index * 1000),
		});
		const august = {timeBucket: '2026-08-01', count: 1};
		expect(anchoredScrollTop(at(buckets), at([august, ...buckets]), 1000, 400)).toBe(2000);
		expect(anchoredScrollTop(at(buckets), at([august, ...buckets]), 1250, 400)).toBe(2250);
		expect(anchoredScrollTop(at(buckets), at(buckets.slice(1)), 1250, 400)).toBe(250);
		// June, on screen, is gone: May takes its place. Nothing after May: the position is left to the browser.
		expect(anchoredScrollTop(at(buckets), at([buckets[0]!, buckets[2]!]), 1250, 400)).toBe(1000);
		expect(anchoredScrollTop(at(buckets), at(buckets.slice(0, 2)), 2250, 400)).toBe(2250);
	});

	test('a new start is a first photo that is another one, with the first row in view', () => {
		const before = geometryOf(photos(SECOND, 'a', 'b'));
		expect(isNewStart(before, geometryOf(photos(THIRD, 'new'), photos(SECOND, 'a', 'b')), 0, 50)).toBe(true);
		expect(isNewStart(before, geometryOf(photos(THIRD, 'new'), photos(SECOND, 'a', 'b')), 51, 50)).toBe(false);
		expect(isNewStart(before, geometryOf(photos(SECOND, 'a', 'new', 'b')), 0, 50)).toBe(false);
	});

	test('the closest photo left: the next of the day, the previous, the days after, then before', () => {
		const before = geometryOf(photos(THIRD, 'a', 'b'), photos(SECOND, 'c', 'd', 'e'), photos(FIRST, 'f', 'g'));
		const closest = (id: string, ...after: DayGroup[]) => closestPhotoLeft(before, geometryOf(...after), {day: `day:${SECOND}`, id})?.id;
		expect(closest('d', photos(SECOND, 'c', 'd', 'e'))).toBe('d');
		expect(closest('d', photos(SECOND, 'c', 'e'))).toBe('e');
		expect(closest('e', photos(SECOND, 'c', 'd'))).toBe('d');
		expect(closest('d', photos(THIRD, 'a', 'b'), photos(FIRST, 'g'))).toBe('g');
		expect(closest('d', photos(THIRD, 'a', 'b'))).toBe('b');
		expect(closest('d', photos(THIRD, 'new'))).toBeUndefined();
	});
});

describe('failedStretches', () => {
	const geometry = months({});
	const stretches = (failed: string[], top: number, bottom: number) =>
		failedStretches(buckets, new Set(failed), geometry, top, bottom).map((stretch) => [stretch.timeBucket, stretch.top, stretch.bottom]);

	test('joins consecutive failed months, whole even when only a part is in range', () => {
		expect(stretches(['2026-07-01', '2026-06-01'], 1200, 1500)).toEqual([['2026-07-01', 0, 2000]]);
		expect(stretches(['2026-07-01', '2026-05-01'], 500, 2500)).toEqual([
			['2026-07-01', 0, 1000],
			['2026-05-01', 2000, 3000],
		]);
	});

	test('leaves out what is out of range, and everything when nothing failed', () => {
		expect(stretches(['2026-05-01'], 0, 1500)).toEqual([]);
		expect(stretches([], 0, 3000)).toEqual([]);
	});
});

describe('noticeTop', () => {
	const stretch = {timeBucket: '2026-06-01', top: 1000, bottom: 5000};

	test('follows the part of the stretch on screen', () => {
		expect(noticeTop(stretch, 100, 2000, 3000)).toBe(2350);
		expect(noticeTop(stretch, 100, 500, 1500)).toBe(1150);
	});

	test('waits at the nearest edge while the stretch is off screen or barely on it', () => {
		expect(noticeTop(stretch, 100, 0, 900)).toBe(1000);
		expect(noticeTop(stretch, 100, 50, 1050)).toBe(1000);
		expect(noticeTop(stretch, 100, 6000, 7000)).toBe(4900);
	});
});
