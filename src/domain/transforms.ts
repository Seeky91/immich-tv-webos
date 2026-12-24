import type {TimelineAsset, DayGroup, AssetOrder} from './types';

const dayKey = (isoDate: string): string => isoDate.slice(0, 10);

// 'YYYY-MM' of an asset's timelineDate or a bucket timeBucket ('YYYY-MM-01').
export const monthKey = (isoDate: string): string => isoDate.slice(0, 7);

/** The date that places a photo in its timeline. */
export const timelineDate = (asset: TimelineAsset): string => asset.addedAt ?? asset.localDateTime;

// ISO dates: comparing them as plain strings is enough, and spares old engines the rules of a language.
export const newestFirst = (a: TimelineAsset, b: TimelineAsset): number => (a.localDateTime < b.localDateTime ? 1 : a.localDateTime > b.localDateTime ? -1 : 0);

/** The `timeBucket` of photos shown in one block, without a date above them. */
export const UNDATED = '';

// Day buckets are sorted by `order`; within-day order is preserved from the input array
// (Immich pre-sorts album assets by its `order` preference, so insertion order is already correct).
export function groupAssetsByDay(assets: TimelineAsset[], order: AssetOrder = 'desc'): DayGroup[] {
	const dayMap = new Map<string, TimelineAsset[]>();
	for (const asset of assets) {
		const key = dayKey(timelineDate(asset));
		const bucket = dayMap.get(key);
		if (bucket) {
			bucket.push(asset);
		} else {
			dayMap.set(key, [asset]);
		}
	}

	const compare = order === 'asc' ? (a: string, b: string) => a.localeCompare(b) : (a: string, b: string) => b.localeCompare(a);
	return Array.from(dayMap.entries())
		.sort(([a], [b]) => compare(a, b))
		.map(([date, dayAssets]) => ({
			timeBucket: date,
			assets: dayAssets,
			count: dayAssets.length,
		}));
}
