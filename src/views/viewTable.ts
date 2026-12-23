import type React from 'react';
import AlbumsPanel from './AlbumsPanel';
import MainPanel from './MainPanel';
import PlacesPanel from './PlacesPanel';
import SearchPanel from './SearchPanel';
import type {LabelKey} from '../i18n';
import type {RoutePanelProps, View} from '../types/navigation';

interface ViewDefinition {
	id: View;
	icon: string;
	labelKey: LabelKey;
	Panel: React.ComponentType<RoutePanelProps>;
	/** Hidden, not unmounted, while another view is on screen: it comes back as it was left. The others start afresh. */
	staysMounted?: boolean;
}

/** The views of the menu, in its order. */
export const VIEWS: readonly ViewDefinition[] = [
	{id: 'photos', icon: 'picture', labelKey: 'menuPhotos', Panel: MainPanel, staysMounted: true},
	{id: 'albums', icon: 'folder', labelKey: 'menuAlbums', Panel: AlbumsPanel},
	{id: 'places', icon: 'location', labelKey: 'menuPlaces', Panel: PlacesPanel},
	{id: 'search', icon: 'search', labelKey: 'menuSearch', Panel: SearchPanel},
];
