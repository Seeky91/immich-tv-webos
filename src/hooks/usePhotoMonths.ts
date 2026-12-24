import {useLiveRepositoryQuery} from './queryConfig';
import {MAIN_TIMELINE} from '../domain/types';

/** The months that have photos, those of partners included: a search finds them too. */
export const usePhotoMonths = () => useLiveRepositoryQuery(['photo-months'], (r) => r.getBuckets(MAIN_TIMELINE));
