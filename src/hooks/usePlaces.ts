import {useLiveRepositoryQuery} from './queryConfig';

export const usePlaces = () => useLiveRepositoryQuery(['places'], (r) => r.getPlaces());
