import React from 'react';
import {OptionPills} from '../OptionPills/OptionPills';
import {SearchField} from '../SearchField/SearchField';
import {ALBUM_SORTS, type AlbumSort} from '../../domain/albumList';
import css from './AlbumsToolbar.module.less';

export const ALBUM_FILTER_SPOTLIGHT_ID = 'album-filter';

interface AlbumsToolbarProps {
	query: string;
	onQueryChange: (query: string) => void;
	onTypingChange: (isTyping: boolean) => void;
	sort: AlbumSort;
	onSortChange: (sort: AlbumSort) => void;
}

export const AlbumsToolbar: React.FC<AlbumsToolbarProps> = ({query, onQueryChange, onTypingChange, sort, onSortChange}) => (
	<div className={css.toolbar}>
		<SearchField
			value={query}
			onChange={onQueryChange}
			onTypingChange={onTypingChange}
			placeholder="Find an album"
			spotlightId={ALBUM_FILTER_SPOTLIGHT_ID}
			popupTitle="Find an album"
			popupHint="Part of the name is enough"
		/>
		<div className={css.sort}>
			<OptionPills ariaLabel="Sort albums" options={ALBUM_SORTS} value={sort} onChange={onSortChange} />
		</div>
	</div>
);

AlbumsToolbar.displayName = 'AlbumsToolbar';
