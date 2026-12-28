import { neverMind } from '@boluo/utils/function';

export const loadChatContentView = () => import('./ChatContentView');

export const preloadChatContentView = () => {
  loadChatContentView().catch(neverMind);
};
