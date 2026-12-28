import { get } from '@boluo/api-browser';
import { useCallback } from 'react';
import { useSWRConfig } from 'swr';

export function useLogout(onLoggedOut?: () => void): () => void {
  const { mutate } = useSWRConfig();
  return useCallback(() => {
    void (async function () {
      const result = await get('/users/logout', null);
      localStorage.clear();
      sessionStorage.clear();
      if (result.isOk) onLoggedOut?.();
      await mutate(() => true, undefined, { revalidate: true });
    })();
  }, [mutate, onLoggedOut]);
}
