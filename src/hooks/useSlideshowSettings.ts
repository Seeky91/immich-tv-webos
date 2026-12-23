import type {SlideshowOrder} from '../domain/slideshow';
import {createPreference} from '../utils/preference';
import {useStoreValue} from '../utils/valueStore';

export const SLIDESHOW_INTERVALS_S = [5, 10, 30, 60, 300];

export interface SlideshowSettings {
	intervalSeconds: number;
	order: SlideshowOrder;
}

export const slideshowSettings = createPreference<SlideshowSettings>(
	'immich_slideshow',
	(saved) => {
		const {intervalSeconds = 0, order} = (JSON.parse(saved ?? 'null') ?? {}) as Partial<SlideshowSettings>;
		return {
			intervalSeconds: SLIDESHOW_INTERVALS_S.includes(intervalSeconds) ? intervalSeconds : 10,
			order: order === 'shuffle' ? 'shuffle' : 'sequential',
		};
	},
	JSON.stringify
);

const updateSettings = (patch: Partial<SlideshowSettings>) => slideshowSettings.set({...slideshowSettings.get(), ...patch});

export const useSlideshowSettings = () => [useStoreValue(slideshowSettings), updateSettings] as const;
