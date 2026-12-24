import type {ThumbnailSize} from './settings';
import {UNDATED} from '../domain/transforms';

// Rows of photos are this high, or a little more to reach across the page.
export const ROW_HEIGHTS_PX: Record<ThumbnailSize, number> = {small: 300, medium: 400, large: 560};
export const GRID_GAP_PX = 8;
export const GRID_INSET_LEFT_PX = 72;
export const GRID_INSET_RIGHT_PX = 72;
export const GRID_HORIZONTAL_PADDING_PX = GRID_INSET_LEFT_PX + GRID_INSET_RIGHT_PX;
// Must match .dateHeader height in DateHeader.module.less.
const BUCKET_HEADER_HEIGHT_PX = 152;
const BUCKET_HEADER_MARGIN_PX = 0;
// Above photos in no order of date, which have no heading: room for the ring of the first row.
// Must match .undated height in TimelineGrid.module.less.
const UNDATED_TOP_PX = 32;
/** What stands above the photos of a day. */
export const headerHeightOf = (timeBucket?: string): number => (timeBucket === UNDATED ? UNDATED_TOP_PX : BUCKET_HEADER_HEIGHT_PX + BUCKET_HEADER_MARGIN_PX);
// Must match .header and .headerWithPortrait in AssetGridView.module.less.
export const PAGE_HEADER_HEIGHT_PX = 160;
export const PORTRAIT_HEADER_HEIGHT_PX = 248;
// Message and Try again button over months that failed to load. Under the shortest month estimate.
export const FAILED_NOTICE_HEIGHT_PX = 320;
// Runtime CSS px at FHD. Must match .rail width in NavigationRail.module.less,
// which is authored in 4K-space px (440px there = 220 CSS px at FHD).
export const SIDEBAR_WIDTH = 220;
export const NAVIGATION_RAIL_ID = 'navigation-rail';
// Authored 4K-space px (ri.scale(336) renders a 168 CSS px rail at FHD): room for the date bubble beside the
// photos. Must match .scrubberHost width in DateScrubber.module.less — TimelineGrid subtracts it from gridWidth.
export const DATE_SCRUBBER_WIDTH_PX = 336;
