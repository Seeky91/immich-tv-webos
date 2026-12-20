import {formatAlbumDateRange, formatAssetDateTime, formatCount, formatDuration, toDurationSeconds} from './FormattingService';

describe('toDurationSeconds', () => {
	it('parses legacy "H:MM:SS.mmm" strings (Immich < v3)', () => {
		expect(toDurationSeconds('0:01:46.786')).toBeCloseTo(106.786);
		expect(toDurationSeconds('1:02:03.000')).toBeCloseTo(3723);
	});

	it('converts millisecond numbers (Immich v3+)', () => {
		expect(toDurationSeconds(106786)).toBeCloseTo(106.786);
		expect(toDurationSeconds(0)).toBe(0);
	});

	it('returns null for null, undefined and malformed strings', () => {
		expect(toDurationSeconds(null)).toBeNull();
		expect(toDurationSeconds(undefined)).toBeNull();
		expect(toDurationSeconds('not-a-duration')).toBeNull();
	});
});

describe('formatDuration', () => {
	it('formats sub-hour durations as M:SS', () => {
		expect(formatDuration(106.786)).toBe('1:46');
		expect(formatDuration(9)).toBe('0:09');
	});

	it('formats hour-plus durations as H:MM:SS', () => {
		expect(formatDuration(3723)).toBe('1:02:03');
	});
});

describe('formatAssetDateTime', () => {
	test('formats the wall-clock fields regardless of the TV timezone', () => {
		expect(formatAssetDateTime('2016-08-30T23:49:37.000Z')).toEqual({date: 'Tuesday, Aug 30, 2016', time: '23:49'});
	});
});

describe('formatCount', () => {
	it('pluralizes and groups thousands', () => {
		expect(formatCount(1, 'item')).toBe('1 item');
		expect(formatCount(0, 'album')).toBe('0 albums');
		expect(formatCount(1234, 'item')).toBe('1,234 items');
	});
});

describe('formatAlbumDateRange', () => {
	it('is as precise as the range allows', () => {
		expect(formatAlbumDateRange('2026-07-23T00:00:00.000Z', '2026-07-26T00:00:00.000Z')).toBe('Jul 2026');
		expect(formatAlbumDateRange('2016-05-11T00:00:00.000Z', '2016-08-27T00:00:00.000Z')).toBe('May – Aug 2016');
		expect(formatAlbumDateRange('2024-08-18T00:00:00.000Z', '2025-09-09T00:00:00.000Z')).toBe('2024 – 2025');
	});

	it('reads the wall-clock day from the UTC fields, whatever the TV time zone', () => {
		expect(formatAlbumDateRange('2016-12-31T23:59:59.000Z', '2016-12-31T23:59:59.000Z')).toBe('Dec 2016');
		expect(formatAlbumDateRange('2017-01-01T00:00:00.000Z', '2017-01-01T00:00:00.000Z')).toBe('Jan 2017');
	});

	it('makes do with one date, and says nothing without any or with a malformed one', () => {
		expect(formatAlbumDateRange(undefined, '2021-08-17T00:00:00.000Z')).toBe('Aug 2021');
		expect(formatAlbumDateRange()).toBe('');
		expect(formatAlbumDateRange('not a date', 'not a date')).toBe('');
	});
});
