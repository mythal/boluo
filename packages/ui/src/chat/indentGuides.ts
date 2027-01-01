export const MAX_MESSAGE_INDENT = 4;

export interface IndentGuideSegment {
  readonly level: number;
  readonly isInner: boolean;
  readonly connectTop: boolean;
  readonly connectBottom: boolean;
}

export const clampMessageIndent = (
  indent: number | null | undefined,
  max = MAX_MESSAGE_INDENT,
): number => {
  if (indent == null || !Number.isFinite(indent)) return 0;
  return Math.max(0, Math.min(max, Math.trunc(indent)));
};

export const computeIndentGuides = (
  indent: number,
  prevIndent: number | null,
  nextIndent: number | null,
): IndentGuideSegment[] => {
  const depth = clampMessageIndent(indent);
  if (depth === 0) return [];
  const segments: IndentGuideSegment[] = [];
  for (let level = 0; level < depth; level++) {
    segments.push({
      level,
      isInner: level === depth - 1,
      connectTop: prevIndent != null && prevIndent >= level,
      connectBottom: nextIndent != null && nextIndent > level,
    });
  }
  return segments;
};
