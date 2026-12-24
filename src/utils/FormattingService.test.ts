import {setLanguagePreference} from '../i18n';
import {formatAlbumDateRange, formatAssetDateTime, formatBucketDate, formatBucketMonth, formatDuration, formatFileSize, formatUtcOffset, toDurationSeconds} from './FormattingService';
import {hourCycle} from './settings';

beforeEach(() => setLanguagePreference('en'));
afterEach(() => jest.useRealTimers());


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

// On every day of a leap year and the next.
describe('English dates', () => {
	it('are the same to the letter as those of Intl, in short above a day', () => {
		jest.useFakeTimers({now: new Date(2030, 0, 15)});
		for (let day = 1; day <= 731; day++) {
			const local = new Date(2024, 0, day);
			const bucket = [local.getFullYear(), local.getMonth() + 1, local.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
			expect(formatBucketDate(bucket)).toBe(local.toLocaleDateString('en-US', {weekday: 'short', year: 'numeric', month: 'short', day: 'numeric'}));
			expect(formatBucketMonth(bucket)).toBe(local.toLocaleDateString('en-US', {month: 'short', year: 'numeric'}));
			const instant = new Date(Date.UTC(2024, 0, day, day % 24, day % 60));
			expect(formatAssetDateTime(instant.toISOString())).toEqual({
				date: instant.toLocaleDateString('en-US', {weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'}),
				time: instant.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'UTC'}),
			});
		}
	});
});

it('an English day of this year goes without it', () => {
	jest.useFakeTimers({now: new Date(2026, 11, 23, 9)});
	expect(['2026-12-19', '2020-12-19'].map(formatBucketDate)).toEqual(['Sat, Dec 19', 'Sat, Dec 19, 2020']);
});

describe('French dates', () => {
	beforeEach(() => {
		setLanguagePreference('fr');
		jest.useFakeTimers({now: new Date(2026, 11, 23, 9)});
	});

	it('heads a day in short, with the year only when it is another one', () => {
		expect(['2026-12-23', '2026-12-22', '2026-12-19', '2026-11-01', '2020-12-19'].map(formatBucketDate)).toEqual([
			'Aujourd’hui',
			'Hier',
			'sam. 19 déc.',
			'dim. 1er nov.',
			'sam. 19 déc. 2020',
		]);
	});

	it('writes the date of a photo in full, months and ranges in short', () => {
		expect(formatAssetDateTime('2026-06-19T18:42:00.000Z')).toEqual({date: 'vendredi 19 juin 2026', time: '18:42'});
		expect(formatAssetDateTime('2026-11-01T18:42:00.000Z').date).toBe('dimanche 1er novembre 2026');
		expect(formatBucketMonth('2026-12-01')).toBe('déc. 2026');
		expect(formatAlbumDateRange('2016-05-11T00:00:00.000Z', '2016-08-27T00:00:00.000Z')).toBe('mai – août 2016');
	});
});

describe('formatBucketDate', () => {
	it('knows yesterday across a year', () => {
		jest.useFakeTimers({now: new Date(2026, 0, 1, 0, 5)});
		expect(['2026-01-01', '2025-12-31', '2025-12-30'].map(formatBucketDate)).toEqual(['Today', 'Yesterday', 'Tue, Dec 30, 2025']);
	});
});

describe('formatAssetDateTime', () => {
	test('formats the wall-clock fields regardless of the TV timezone', () => {
		expect(formatAssetDateTime('2016-08-30T23:49:37.000Z')).toEqual({date: 'Tuesday, Aug 30, 2016', time: '23:49'});
	});
});

test('the time in twelve hours: midnight and noon are 12', () => {
	hourCycle.set('12');
	const times = ['00:05', '08:05', '12:00', '13:30', '23:59'].map((time) => formatAssetDateTime(`2026-09-19T${time}:00.000Z`).time);
	expect(times).toEqual(['12:05 AM', '8:05 AM', '12:00 PM', '1:30 PM', '11:59 PM']);
	hourCycle.set('24');
	expect(formatAssetDateTime('2026-09-19T08:05:00.000Z').time).toBe('08:05');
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

test.each([[0, 'UTC'], [120, 'UTC+2'], [-420, 'UTC−7'], [330, 'UTC+5:30'], [-210, 'UTC−3:30']])('%i minutes from UTC are written %s', (minutes, text) => {
	expect(formatUtcOffset(minutes)).toBe(text);
});

test.each([
	[400, '1 KB', '1 ko'],
	[812345, '812 KB', '812 ko'],
	[19123456, '19.1 MB', '19,1 Mo'],
	[4000000, '4 MB', '4 Mo'],
	[2349000000, '2.3 GB', '2,3 Go'],
])('%i bytes are written %s, and %s in French', (bytes, english, french) => {
	expect(formatFileSize(bytes).replace('\u00A0', ' ')).toBe(english);
	setLanguagePreference('fr');
	expect(formatFileSize(bytes).replace('\u00A0', ' ')).toBe(french);
});
