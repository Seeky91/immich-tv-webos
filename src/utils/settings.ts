import {createChoice, createSwitch} from './preference';

// What the user can change in Settings. The defaults are the app as it was before it had settings.

export const THUMBNAIL_SIZES = ['small', 'medium', 'large'] as const;
export type ThumbnailSize = (typeof THUMBNAIL_SIZES)[number];
export const thumbnailSize = createChoice<ThumbnailSize>('immich_thumbnail_size', THUMBNAIL_SIZES, 'medium');

/** Among one's own in Photos. */
export const partnerPhotos = createSwitch('immich_partner_photos', true);
