import type { SessionStatus } from '@boluo/document-sync';

export type ContentStatus = Extract<
  SessionStatus,
  { kind: 'saved' } | { kind: 'saving' } | { kind: 'retrying' } | { kind: 'stopped' }
>;
export type StoppedStatus = Extract<SessionStatus, { kind: 'stopped' }>;

export const hasContent = (status: SessionStatus | undefined): status is ContentStatus => {
  switch (status?.kind) {
    case 'saved':
    case 'saving':
    case 'retrying':
    case 'stopped':
      return true;
    default:
      return false;
  }
};

/** Whether what is typed now can still be saved. */
export const acceptsEdits = (status: ContentStatus): boolean =>
  status.kind !== 'stopped' || status.recovery === 'edit';
