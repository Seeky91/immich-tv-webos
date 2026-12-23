import type {Person} from '../domain/types';

export type View = 'photos' | 'explore' | 'albums' | 'favorites' | 'search' | 'settings';

/** A page opened from a view or from another page, over it. */
export type DetailView =
	| {kind: 'album'; albumId: string}
	| {kind: 'people'}
	| {kind: 'person'; person: Person}
	| {kind: 'places'}
	| {kind: 'place'; city: string}
	| {kind: 'videos'}
	| {kind: 'recent'}
	| {kind: 'archive'};

/** Shared props for every route-level panel mounted by AppLayout. */
export interface RoutePanelProps {
	contentWidth: number;
	/** The page over this panel, which stays mounted behind it to keep its state and may render nothing. */
	openedDetail: DetailView | null;
	onOpenDetail: (detail: DetailView) => void;
	onOpenAccount: () => void;
}

/** Shared props for every page opened over a panel. */
export interface PageProps {
	contentWidth: number;
	onBack: () => void;
}
