export interface ComposeDraftEntry {
  id: string;
  channelId: string;
  previewId?: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export type ComposeBackupWorkerRequest =
  | { type: 'save'; channelId: string; previewId: string; text: string }
  | { type: 'discardSent'; channelId: string; previewId: string; text: string }
  | { type: 'list'; channelId: string; requestId: number };

export type ComposeBackupWorkerResponse =
  | { type: 'updated'; channelId: string }
  | { type: 'listResult'; channelId: string; requestId: number; drafts: ComposeDraftEntry[] }
  | {
      type: 'error';
      operation: 'load' | 'persist' | 'list';
      message: string;
    };
