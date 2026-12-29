import { useEffect, useState } from 'react';

export const useHasPausedTyping = (source: string, pauseMs: number): boolean => {
  const [hasPaused, setHasPaused] = useState(false);
  useEffect(() => {
    if (hasPaused) return;
    const timer = setTimeout(() => setHasPaused(true), pauseMs);
    return () => clearTimeout(timer);
  }, [hasPaused, pauseMs, source]);
  return hasPaused;
};
