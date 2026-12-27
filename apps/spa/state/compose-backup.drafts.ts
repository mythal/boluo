import { parseModifiers } from '@boluo/interpreter';

export const normalizeDraftText = (text: string): string => {
  try {
    return parseModifiers(text).rest.trim();
  } catch {
    return text.trim();
  }
};

export const shouldMergeDraft = (draftText: string, incoming: string): boolean => {
  const existing = draftText;
  const next = incoming;
  if (existing.length === 0 || next.length === 0) {
    return false;
  }
  if (existing === next) return true;
  if (next.includes(existing)) return true;
  if (existing.includes(next)) return true;
  return false;
};

export const isDraftOfSentMessage = (
  draft: { previewId?: string; normalizedText: string },
  sent: { previewId: string; normalizedText: string },
): boolean => draft.previewId === sent.previewId || draft.normalizedText === sent.normalizedText;
