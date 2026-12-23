import type React from 'react';
import AlbumsPanel from './AlbumsPanel';
import MainPanel from './MainPanel';
import PlacesPanel from './PlacesPanel';
import SearchPanel from './SearchPanel';
import type {RoutePanelProps, View} from '../types/navigation';

interface ViewDefinition {
	id: View;
	icon: string;
	label: string;
	Panel: React.ComponentType<RoutePanelProps>;
	/** Hidden, not unmounted, while another view is on screen: it comes back as it was left. The others start afresh. */
	staysMounted?: boolean;
}

/** The views of the menu, in its order. */
export const VIEWS: readonly ViewDefinition[] = [
	{id: 'photos', icon: 'picture', label: 'Photos', Panel: MainPanel, staysMounted: true},
	{id: 'albums', icon: 'folder', label: 'Albums', Panel: AlbumsPanel},
	{id: 'places', icon: 'location', label: 'Places', Panel: PlacesPanel},
	{id: 'search', icon: 'search', label: 'Search', Panel: SearchPanel},
];
