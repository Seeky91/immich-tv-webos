export type View = 'photos' | 'albums' | 'places' | 'search';

/** A page opened from a view, over it. */
export type DetailView = {kind: 'album'; albumId: string} | {kind: 'place'; city: string};

/** Shared props for every route-level panel mounted by AppLayout. */
export interface RoutePanelProps {
	contentWidth: number;
	/** The page over this panel, which stays mounted behind it to keep its state and may render nothing. */
	openedDetail: DetailView | null;
	onOpenDetail: (detail: DetailView) => void;
}
