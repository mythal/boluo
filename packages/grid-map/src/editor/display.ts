import { createContext, use } from 'react';
import { createMapDisplay } from '../vision';
export const MapDisplayContext = createContext(createMapDisplay());
export const useMapDisplay = () => use(MapDisplayContext);
