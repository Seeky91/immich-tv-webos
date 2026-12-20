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

// toLocaleString builds a formatter on every call, which shows on a screen of cards (TV hardware).
let countFormat: Intl.NumberFormat | undefined;

export function formatCount(count: number, noun: string): string {
	countFormat ??= new Intl.NumberFormat('en-US');
	return `${countFormat.format(count)} ${noun}${count === 1 ? '' : 's'}`;
}

export function formatBucketMonth(timeBucket: string): string {
	const [year, month] = timeBucket.split('-').map(Number);
	if (!year || !month || month < 1 || month > 12) return timeBucket;
	return new Date(year, month - 1).toLocaleDateString('en-US', {month: 'short', year: 'numeric'});
}

export function formatBucketDate(timeBucket: string): string {
	const [year, month, day] = timeBucket.split('-').map(Number);
	if (year === undefined || month === undefined || day === undefined) return timeBucket;
	const date = new Date(year, month - 1, day);

	const today = new Date();
	today.setHours(0, 0, 0, 0);

	const yesterday = new Date(today);
	yesterday.setDate(yesterday.getDate() - 1);

	const dateNormalized = new Date(date);
	dateNormalized.setHours(0, 0, 0, 0);

	if (dateNormalized.getTime() === today.getTime()) return 'Today';
	if (dateNormalized.getTime() === yesterday.getTime()) return 'Yesterday';

	return date.toLocaleDateString('en-US', {weekday: 'long', year: 'numeric', month: 'short', day: 'numeric'});
}

// localDateTime carries the wall-clock time in UTC fields, so it's formatted in UTC.
export function formatAssetDateTime(localDateTime: string): {date: string; time: string} {
	const date = new Date(localDateTime);
	return {
		date: date.toLocaleDateString('en-US', {weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'}),
		time: date.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'UTC'}),
	};
}

// Formatted on every album card: a table instead of Intl, which is slow on TV hardware.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
	const toMonth = MONTHS[to.getUTCMonth()];
	if (from.getUTCMonth() !== to.getUTCMonth()) return `${MONTHS[from.getUTCMonth()]} – ${toMonth} ${toYear}`;
	return `${toMonth} ${toYear}`;
}
