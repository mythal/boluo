import type { SessionStatus } from '@boluo/document-sync';

/** While there is a text to show. */
export type ShownStatus = Extract<
  SessionStatus,
  { kind: 'saved' } | { kind: 'saving' } | { kind: 'retrying' } | { kind: 'stopped' }
>;
export type StoppedStatus = Extract<SessionStatus, { kind: 'stopped' }>;

export const hasText = (status: SessionStatus | undefined): status is ShownStatus => {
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
export const acceptsEdits = (status: ShownStatus): boolean =>
  status.kind !== 'stopped' || status.recovery === 'edit';
