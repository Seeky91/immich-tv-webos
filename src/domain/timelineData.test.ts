import {monthsToRead, type TimelineData} from './timelineData';

const timeline = (indexCount: number): TimelineData => ({
	buckets: [{timeBucket: '2026-03-01', count: indexCount}, {timeBucket: '2026-02-01', count: 5}],
	loaded: new Map([['2026-03-01', {days: [], indexCount}]]),
});

test.each([
	['a month on screen, whose count is as it was', 10000, 10000, ['2026-03-01']],
	['a huge one', 10001, 10001, []],
	['a huge one, whose count has changed', 10001, 10002, ['2026-03-01']],
	['one that has become huge', 9000, 30000, ['2026-03-01']],
])('checked again: %s', (_, before, now, read) => {
	const fresh = [{timeBucket: '2026-03-01', count: now}, {timeBucket: '2026-02-01', count: 5}];
	expect(monthsToRead(timeline(before), fresh, ['2026-03-01', '2026-02-01'])).toEqual(read);
});
