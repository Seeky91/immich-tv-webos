import type React from 'react';
import AlbumsPanel from './AlbumsPanel';
import ExplorePanel from './ExplorePanel/ExplorePanel';
import FavoritesPanel from './FavoritesPanel/FavoritesPanel';
import MainPanel from './MainPanel';
import SearchPanel from './SearchPanel/SearchPanel';
import SettingsPanel from './SettingsPanel/SettingsPanel';
import type {LabelKey} from '../i18n';
import type {RoutePanelProps, View} from '../types/navigation';

interface ViewDefinition {
	id: View;
	icon: string;
	labelKey: LabelKey;
	Panel: React.ComponentType<RoutePanelProps>;
	/** Hidden, not unmounted, while another view is on screen: it comes back as it was left. The others start afresh. */
	staysMounted?: boolean;
	/** At the foot of the menu, above the account. */
	isAtFoot?: boolean;
}

/** The views of the menu, in its order. */
export const VIEWS: readonly ViewDefinition[] = [
	{id: 'photos', icon: 'picture', labelKey: 'menuPhotos', Panel: MainPanel, staysMounted: true},
	{id: 'explore', icon: 'compass', labelKey: 'menuExplore', Panel: ExplorePanel},
	{id: 'albums', icon: 'folder', labelKey: 'menuAlbums', Panel: AlbumsPanel},
	{id: 'favorites', icon: 'heart', labelKey: 'menuFavorites', Panel: FavoritesPanel},
	{id: 'search', icon: 'search', labelKey: 'menuSearch', Panel: SearchPanel},
	{id: 'settings', icon: 'gear', labelKey: 'menuSettings', Panel: SettingsPanel, isAtFoot: true},
];
