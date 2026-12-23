export const TARGET_ROW_HEIGHT_PX = 400;
export const GRID_GAP_PX = 8;
export const GRID_INSET_LEFT_PX = 72;
export const GRID_INSET_RIGHT_PX = 72;
export const GRID_HORIZONTAL_PADDING_PX = GRID_INSET_LEFT_PX + GRID_INSET_RIGHT_PX;
// Must match .dateHeader height in DateHeader.module.less.
export const BUCKET_HEADER_HEIGHT_PX = 152;
export const BUCKET_HEADER_MARGIN_PX = 0;
// Must match .header and .headerWithPortrait in AssetGridView.module.less.
export const PAGE_HEADER_HEIGHT_PX = 160;
export const PORTRAIT_HEADER_HEIGHT_PX = 248;
// Message and Try again button over months that failed to load. Under the shortest month estimate.
export const FAILED_NOTICE_HEIGHT_PX = 320;
// Runtime CSS px at FHD. Must match .rail width in NavigationRail.module.less,
// which is authored in 4K-space px (360px there = 180 CSS px at FHD).
export const SIDEBAR_WIDTH = 180;
export const NAVIGATION_RAIL_ID = 'navigation-rail';
// Authored 4K-space px (ri.scale(336) renders a 168 CSS px rail at FHD): room for the date bubble beside the
// photos. Must match .scrubberHost width in DateScrubber.module.less — TimelineGrid subtracts it from gridWidth.
export const DATE_SCRUBBER_WIDTH_PX = 336;
