import type { InGameKey } from '@boluo/settings';
import { useSettings } from './useSettings';

export const useInGameKey = (): InGameKey => useSettings().inGameKey ?? 'escape';
