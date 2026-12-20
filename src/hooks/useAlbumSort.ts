import {useCallback, useState} from 'react';
import {ALBUM_SORTS, type AlbumSort} from '../domain/albumList';

const STORAGE_KEY = 'immich_album_sort';
const DEFAULT_SORT: AlbumSort = 'latest';

function readSort(): AlbumSort {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		return ALBUM_SORTS.find((option) => option.value === saved)?.value ?? DEFAULT_SORT;
	} catch {
		return DEFAULT_SORT;
	}
}

export const useAlbumSort = () => {
	const [sort, setSort] = useState(readSort);

	const updateSort = useCallback((next: AlbumSort) => {
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			// Storage unavailable: the choice still applies for this session.
		}
		setSort(next);
	}, []);

	return [sort, updateSort] as const;
};
