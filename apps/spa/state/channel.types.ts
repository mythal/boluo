import { type Message, type Preview } from '@boluo/api';
import { type PreviewDiffBase } from '@boluo/api/preview/diff';
import { ComposeState } from './compose.reducer';
import { type UploadError } from '../media';

export type PreviewItem = Preview & {
  type: 'PREVIEW';
  posP: number;
  posQ: number;
  optimistic?: true;
  failTo?: FailTo;
  key: string;
  timestamp: number;
  keyframe?: PreviewDiffBase;
  original?: MessageItem;
};

export type FailTo =
  | { type: 'SEND'; onUpload?: UploadError; retry?: () => void }
  | { type: 'EDIT'; onUpload?: UploadError }
  | { type: 'DELETE' }
  | { type: 'UPLOAD' }
  | { type: 'MOVE' };

export type OptimisticItemKind = 'SEND' | 'EDIT' | 'MOVE' | 'INDENT';

export type MessageItem = Message & {
  type: 'MESSAGE';
  optimistic?: true;
  optimisticKind?: OptimisticItemKind;
  optimisticMedia?: File | null;
  isSentInThisSession?: true;
  failTo?: FailTo;
  key: string;
};

export type ChatItem = PreviewItem | MessageItem;
