import {ALBUM_SORTS} from '../domain/albumList';
import {createChoice} from '../utils/preference';
import {useStoreValue} from '../utils/valueStore';

export const albumSort = createChoice('immich_album_sort', ALBUM_SORTS, 'latest');

export const useAlbumSort = () => [useStoreValue(albumSort), albumSort.set] as const;
