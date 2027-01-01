import type { PreviewDiffPost, PreviewPost, Update } from '@boluo/types/bindings';
import { equalPreviewEdit } from './diff';

export const PREVIEW_ACK_TIMEOUT_MS = 15_000;
export const PREVIEW_ACK_TIMEOUT_CLOSE_CODE = 4000;
export const PREVIEW_ACK_TIMEOUT_CLOSE_REASON = 'preview acknowledgement timeout';

type PreviewKeyframeAcknowledgementTarget = Required<Omit<PreviewPost, 'id' | 'v' | 'entities'>> & {
  previewId: PreviewPost['id'];
  version: number;
};

// Version and content fields identify the keyframe echo; entities are omitted.
type PreviewKeyframeAcknowledgementInput = Pick<PreviewPost, 'id' | 'channelId' | 'name'> &
  Partial<Omit<PreviewPost, 'id' | 'channelId' | 'name' | 'entities'>>;

export type PreviewAcknowledgement =
  | ({ type: 'KEYFRAME' } & PreviewKeyframeAcknowledgementTarget)
  | {
      type: 'DIFF';
      channelId: string;
      previewId: string;
      keyframeVersion: number;
      version: number;
    };

export type ExpectedPreviewAcknowledgement = PreviewAcknowledgement;

export type PreviewAcknowledgementEvent = {
  // Opaque transport identity used to reject acknowledgements from stale connections.
  source: object;
  acknowledgement: PreviewAcknowledgement;
};

const toPreviewKeyframeAcknowledgementTarget = (
  preview: PreviewKeyframeAcknowledgementInput,
): PreviewKeyframeAcknowledgementTarget => ({
  previewId: preview.id,
  version: preview.v ?? 0,
  channelId: preview.channelId,
  name: preview.name,
  mediaId: preview.mediaId ?? null,
  text: preview.text ?? null,
  inGame: preview.inGame ?? false,
  isAction: preview.isAction ?? false,
  clear: preview.clear ?? false,
  // The server derives editFor from edit.time before echoing an edit preview.
  editFor: preview.edit?.time ?? preview.editFor ?? null,
  edit: preview.edit ?? null,
  indent: preview.indent ?? 0,
});

export const expectedPreviewKeyframeAcknowledgement = (
  preview: PreviewPost,
): ExpectedPreviewAcknowledgement => ({
  type: 'KEYFRAME',
  ...toPreviewKeyframeAcknowledgementTarget(preview),
});

export const expectedPreviewDiffAcknowledgement = (
  diff: PreviewDiffPost,
): ExpectedPreviewAcknowledgement => ({
  type: 'DIFF',
  channelId: diff.ch,
  previewId: diff.id,
  keyframeVersion: diff.ref,
  version: diff.v ?? 0,
});

export const extractOwnPreviewAcknowledgement = (
  update: Update,
  userId: string | null | undefined,
): PreviewAcknowledgement | null => {
  if (userId == null) return null;
  const { body } = update;
  if (body.type === 'MESSAGE_PREVIEW') {
    if (body.preview.senderId !== userId) return null;
    return {
      type: 'KEYFRAME',
      ...toPreviewKeyframeAcknowledgementTarget(body.preview),
    };
  }
  if (body.type === 'DIFF') {
    if (body.diff.sender !== userId) return null;
    return {
      type: 'DIFF',
      channelId: body.diff._.ch,
      previewId: body.diff._.id,
      keyframeVersion: body.diff._.ref,
      version: body.diff._.v ?? 0,
    };
  }
  return null;
};

const equalPreviewKeyframeAcknowledgement = (
  left: PreviewKeyframeAcknowledgementTarget,
  right: PreviewKeyframeAcknowledgementTarget,
): boolean =>
  Object.values({
    previewId: left.previewId === right.previewId,
    version: left.version === right.version,
    channelId: left.channelId === right.channelId,
    name: left.name === right.name,
    mediaId: left.mediaId === right.mediaId,
    text: left.text === right.text,
    inGame: left.inGame === right.inGame,
    isAction: left.isAction === right.isAction,
    clear: left.clear === right.clear,
    editFor: left.editFor === right.editFor,
    edit: equalPreviewEdit(left.edit, right.edit),
    indent: left.indent === right.indent,
  } satisfies Record<keyof PreviewKeyframeAcknowledgementTarget, boolean>).every(Boolean);

export const matchesPreviewAcknowledgement = (
  expected: ExpectedPreviewAcknowledgement,
  acknowledgement: PreviewAcknowledgement,
): boolean => {
  if (expected.type !== acknowledgement.type) return false;
  if (expected.type === 'KEYFRAME' && acknowledgement.type === 'KEYFRAME') {
    return equalPreviewKeyframeAcknowledgement(expected, acknowledgement);
  }
  if (expected.type === 'DIFF' && acknowledgement.type === 'DIFF') {
    return (
      expected.channelId === acknowledgement.channelId &&
      expected.previewId === acknowledgement.previewId &&
      expected.keyframeVersion === acknowledgement.keyframeVersion &&
      expected.version === acknowledgement.version
    );
  }
  return false;
};

type PreviewAcknowledgementListener = (event: PreviewAcknowledgementEvent) => void;

const acknowledgementListeners = new Set<PreviewAcknowledgementListener>();

export const subscribePreviewAcknowledgement = (
  listener: PreviewAcknowledgementListener,
): (() => void) => {
  acknowledgementListeners.add(listener);
  return () => acknowledgementListeners.delete(listener);
};

export const publishOwnPreviewAcknowledgement = (
  update: Update,
  userId: string | null | undefined,
  source: object,
): void => {
  const acknowledgement = extractOwnPreviewAcknowledgement(update, userId);
  if (acknowledgement == null) return;
  for (const listener of acknowledgementListeners) {
    listener({ source, acknowledgement });
  }
};
