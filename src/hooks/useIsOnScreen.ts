import {createContext, useContext} from 'react';

/** Given by the layout around each view and page: false for one that stays mounted behind another. */
export const OnScreenContext = createContext(true);

export const useIsOnScreen = (): boolean => useContext(OnScreenContext);
