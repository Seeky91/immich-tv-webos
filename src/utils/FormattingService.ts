import {formatNumber, translate} from '../i18n';
import {currentPack} from '../i18n/language';

// Immich servers before v3 send asset durations as "H:MM:SS.mmm" strings; v3+ sends
// milliseconds. Normalize both to seconds at the API boundary.
export function toDurationSeconds(duration: string | number | null | undefined): number | null {
	if (duration == null) return null;
	if (typeof duration === 'number') return duration / 1000;
	const [hStr, mStr, sStr] = duration.split(':');
	if (!hStr || !mStr || !sStr) return null;
	return parseInt(hStr, 10) * 3600 + parseInt(mStr, 10) * 60 + parseFloat(sStr);
}

export function formatDuration(durationSeconds: number): string {
	const total = Math.floor(durationSeconds);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = total % 60;

	return hours > 0
		? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
		: `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** English nouns only. A new text goes with its count in src/i18n: `t('albumCount', {count})`. */
export function formatCount(count: number, noun: string): string {
	return `${formatNumber(count)} ${noun}${count === 1 ? '' : 's'}`;
}

// Dates are written from the tables of src/i18n rather than by Intl, which is slow on TV hardware
// and whose French depends on the Chromium version.
const formatMonth = (month: number, year: number): string => `${currentPack().months[month]} ${year}`;

export function formatBucketMonth(timeBucket: string): string {
	const [year, month] = timeBucket.split('-').map(Number);
	if (!year || !month || month < 1 || month > 12) return timeBucket;
	return formatMonth(month - 1, year);
}

export function formatBucketDate(timeBucket: string): string {
	const [year, month, day] = timeBucket.split('-').map(Number);
	if (year === undefined || month === undefined || day === undefined) return timeBucket;
	const date = new Date(year, month - 1, day);
	if (isNaN(date.getTime())) return timeBucket;

	const now = new Date();
	const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();
	if (date.getTime() === daysAgo(0)) return translate('today');
	if (date.getTime() === daysAgo(1)) return translate('yesterday');

	return currentPack().formatDay(
		{weekday: date.getDay(), day: date.getDate(), month: date.getMonth(), year: date.getFullYear()},
		date.getFullYear() === now.getFullYear(),
	);
}

// localDateTime carries the wall-clock time in UTC fields.
export function formatAssetDateTime(localDateTime: string): {date: string; time: string} {
	const date = new Date(localDateTime);
	if (isNaN(date.getTime())) return {date: '', time: ''};
	const pad = (value: number) => String(value).padStart(2, '0');
	return {
		date: currentPack().formatDate({weekday: date.getUTCDay(), day: date.getUTCDate(), month: date.getUTCMonth(), year: date.getUTCFullYear()}),
		time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`,
	};
}

/**
 * "Jul 2026", "May – Aug 2016" or "2024 – 2025": as precise as the range allows on one short line.
 * The dates carry the wall-clock day in UTC fields, like localDateTime.
 */
export function formatAlbumDateRange(startDate?: string, endDate?: string): string {
	const start = startDate ?? endDate;
	const end = endDate ?? startDate;
	if (!start || !end) return '';
	const from = new Date(start);
	const to = new Date(end);
	if (isNaN(from.getTime()) || isNaN(to.getTime())) return '';
	const fromYear = from.getUTCFullYear();
	const toYear = to.getUTCFullYear();
	if (fromYear !== toYear) return `${fromYear} – ${toYear}`;
	const lastMonth = formatMonth(to.getUTCMonth(), toYear);
	return from.getUTCMonth() === to.getUTCMonth() ? lastMonth : `${currentPack().months[from.getUTCMonth()]} – ${lastMonth}`;
}
