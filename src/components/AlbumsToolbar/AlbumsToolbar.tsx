import React, {useMemo} from 'react';
import {OptionPills} from '../OptionPills/OptionPills';
import {SearchField} from '../SearchField/SearchField';
import {ALBUM_SORTS, type AlbumSort} from '../../domain/albumList';
import {useT, type LabelKey} from '../../i18n';
import css from './AlbumsToolbar.module.less';

export const ALBUM_FILTER_SPOTLIGHT_ID = 'album-filter';

const SORT_LABELS: Record<AlbumSort, LabelKey> = {
	latest: 'albumSortLatest',
	name: 'albumSortName',
	added: 'albumSortAdded',
};

interface AlbumsToolbarProps {
	query: string;
	onQueryChange: (query: string) => void;
	onTypingChange: (isTyping: boolean) => void;
	sort: AlbumSort;
	onSortChange: (sort: AlbumSort) => void;
}

export const AlbumsToolbar: React.FC<AlbumsToolbarProps> = ({query, onQueryChange, onTypingChange, sort, onSortChange}) => {
	const t = useT();
	const sortOptions = useMemo(() => ALBUM_SORTS.map((value) => ({value, label: t(SORT_LABELS[value])})), [t]);
	return (
		<div className={css.toolbar}>
			<SearchField
				value={query}
				onChange={onQueryChange}
				onTypingChange={onTypingChange}
				placeholder={t('albumFind')}
				spotlightId={ALBUM_FILTER_SPOTLIGHT_ID}
				popupTitle={t('albumFind')}
				popupHint={t('albumFindHint')}
			/>
			<div className={css.sort}>
				<OptionPills ariaLabel={t('albumSort')} options={sortOptions} value={sort} onChange={onSortChange} />
			</div>
		</div>
	);
};

AlbumsToolbar.displayName = 'AlbumsToolbar';
