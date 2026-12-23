import {useMemo} from 'react';
import {monthKey, timelineDate} from '../domain/transforms';
import type {DayGroup, TimelineAsset, TimelineBucket} from '../domain/types';
import {formatNumber, useLanguage} from '../i18n';

interface PositionTimeline {
	allBuckets: TimelineBucket[];
	loadedMonths: ReadonlyMap<string, DayGroup[]>;
}

const format = (rank: number, total: number) => `${formatNumber(rank + 1)} / ${formatNumber(total)}`;

/**
 * "rank / total" label for the viewer. A month-bucket timeline only holds its loaded months, so
 * the library-wide rank comes from bucket counts: assets in earlier months + rank within the
 * asset's own month.
 */
export const useViewerPosition = (timeline: PositionTimeline | undefined, assets: TimelineAsset[], index: number): string => {
	const monthOffsets = useMemo(() => {
		if (!timeline) return null;
		const before = new Map<string, number>();
		const loadedStart = new Map<string, number>();
		let total = 0;
		let loaded = 0;
		for (const bucket of timeline.allBuckets) {
			const month = monthKey(bucket.timeBucket);
			before.set(month, total);
			const monthGroups = timeline.loadedMonths.get(bucket.timeBucket);
			if (!monthGroups) {
				total += bucket.count;
				continue;
			}
			loadedStart.set(month, loaded);
			// Its count may be ahead of the photos it shows.
			const count = monthGroups.reduce((sum, group) => sum + group.assets.length, 0);
			loaded += count;
			total += count;
		}
		return {before, loadedStart, total};
	}, [timeline]);

	useLanguage();
	const asset = assets[index];
	if (!asset) return '';
	if (!monthOffsets) return format(index, assets.length);
	const month = monthKey(timelineDate(asset));
	return format((monthOffsets.before.get(month) ?? 0) + index - (monthOffsets.loadedStart.get(month) ?? index), monthOffsets.total);
};
