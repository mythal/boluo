import { AUTH_BROADCAST_CHANNEL } from '@boluo/api-browser';
import { useEffect } from 'react';
import { useSWRConfig } from 'swr';

export const useAuthChangeInOtherTabs = (): void => {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
    channel.onmessage = () => {
      void mutate(() => true, undefined, { revalidate: true });
    };
    return () => {
      channel.close();
    };
  }, [mutate]);
};
