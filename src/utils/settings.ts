import {createChoice, createSwitch} from './preference';

// What the user can change in Settings. The defaults are the app as it was before it had settings.

export const THUMBNAIL_SIZES = ['small', 'medium', 'large'] as const;
export type ThumbnailSize = (typeof THUMBNAIL_SIZES)[number];
export const thumbnailSize = createChoice<ThumbnailSize>('immich_thumbnail_size', THUMBNAIL_SIZES, 'medium');

/** In Photos, among one's own. */
export const partnerPhotos = createSwitch('immich_partner_photos', true);

/** When and where, on a photo or a video that fills the screen. */
export const photoDetails = createSwitch('immich_photo_details', true);

/** Otherwise a video waits for OK. */
export const videoAutoplay = createSwitch('immich_video_autoplay', true);

export const HOUR_CYCLES = ['24', '12'] as const;
export const hourCycle = createChoice('immich_hour_cycle', HOUR_CYCLES, '24');
