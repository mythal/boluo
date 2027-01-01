import { clampMessageIndent, MAX_MESSAGE_INDENT } from '@boluo/ui/chat/MessageIndentGuides';
import type { ChatItem } from '../../state/channel.types';

export { clampMessageIndent, MAX_MESSAGE_INDENT };
export const MESSAGE_INDENT_STEP_PX = 24;
const ONE_LEVEL_STEPS = 1;
/** Subtracting fractional coordinates can leave a whole step slightly short. */
const DRAG_ROUNDING_TOLERANCE_PX = 0.01;
export const POINTER_REORDER_DEADZONE_STEPS = 1.5;
const RULER_TRAVEL_INSIDE_DEADZONE_STEPS = 0.5;

export const chatItemIndent = (item: ChatItem | null | undefined): number | null => {
  if (item == null) return null;
  if (item.type === 'MESSAGE') return clampMessageIndent(item.indent);
  return clampMessageIndent(item.edit != null ? item.original?.indent : item.indent);
};

export const neighborIndentForGuides = (
  neighbor: ChatItem | null | undefined,
  currentIndent: number,
): number | null => {
  if (currentIndent <= 0) return null;
  const neighborIndent = chatItemIndent(neighbor);
  if (neighborIndent == null) return null;
  return Math.min(neighborIndent, currentIndent);
};

const CSS_LENGTH_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(rem|px)$/;

export const parseCssLengthPx = (rawValue: string, rootFontSizePx = 16): number | null => {
  const match = CSS_LENGTH_RE.exec(rawValue.trim());
  if (!match) return null;
  const amount = Number.parseFloat(match[1]!);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = match[2];
  if (unit === 'px') return amount;
  if (!Number.isFinite(rootFontSizePx) || rootFontSizePx <= 0) return null;
  return amount * rootFontSizePx;
};

export const getMessageIndentStepPx = (): number => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return MESSAGE_INDENT_STEP_PX;
  }
  const styles = window.getComputedStyle(document.documentElement);
  const rootFontSize = Number.parseFloat(styles.fontSize);
  const parsed = parseCssLengthPx(
    styles.getPropertyValue('--message-indent-step'),
    Number.isFinite(rootFontSize) && rootFontSize > 0 ? rootFontSize : 16,
  );
  return parsed ?? MESSAGE_INDENT_STEP_PX;
};

export const computeDraggedIndent = (
  baseIndent: number,
  deltaX: number,
  stepPx = MESSAGE_INDENT_STEP_PX,
  deadzoneSteps = ONE_LEVEL_STEPS,
): number => {
  const safeBase = clampMessageIndent(baseIndent);
  if (!Number.isFinite(deltaX) || !Number.isFinite(stepPx) || stepPx <= 0) {
    return safeBase;
  }
  const deadzonePx = deadzoneSteps * stepPx;
  const absDelta = Math.abs(deltaX) + DRAG_ROUNDING_TOLERANCE_PX;
  if (absDelta < deadzonePx) return safeBase;
  const stepDelta = Math.sign(deltaX) * (1 + Math.trunc((absDelta - deadzonePx) / stepPx));
  return clampMessageIndent(safeBase + stepDelta);
};

export const computeRulerPointerX = (
  baseIndent: number,
  deltaX: number,
  stepPx = MESSAGE_INDENT_STEP_PX,
  deadzoneSteps = ONE_LEVEL_STEPS,
): number => {
  const safeBase = clampMessageIndent(baseIndent);
  const basePx = safeBase * stepPx;
  if (!Number.isFinite(deltaX) || !Number.isFinite(stepPx) || stepPx <= 0) {
    return basePx;
  }
  let effectiveDeltaX = deltaX;
  if (deadzoneSteps > ONE_LEVEL_STEPS) {
    const deadzonePx = deadzoneSteps * stepPx;
    const absDelta = Math.abs(deltaX);
    if (absDelta < deadzonePx) {
      effectiveDeltaX = deltaX * (RULER_TRAVEL_INSIDE_DEADZONE_STEPS / deadzoneSteps);
    } else {
      effectiveDeltaX = Math.sign(deltaX) * (absDelta - (deadzoneSteps - ONE_LEVEL_STEPS) * stepPx);
    }
  }
  return Math.max(0, Math.min(MAX_MESSAGE_INDENT * stepPx, basePx + effectiveDeltaX));
};

export const resolveDragIndent = ({
  baseIndent,
  deltaX,
  stepPx,
  positionChanged,
  isKeyboardDrag,
}: {
  baseIndent: number;
  deltaX: number;
  stepPx: number;
  positionChanged: boolean;
  isKeyboardDrag: boolean;
}): { indent: number; rulerPointerX: number } => {
  const deadzoneSteps =
    positionChanged && !isKeyboardDrag ? POINTER_REORDER_DEADZONE_STEPS : ONE_LEVEL_STEPS;
  return {
    indent: computeDraggedIndent(baseIndent, deltaX, stepPx, deadzoneSteps),
    rulerPointerX: computeRulerPointerX(baseIndent, deltaX, stepPx, deadzoneSteps),
  };
};

export const stepKeyboardIndentX = ({
  initialX,
  currentX,
  baseIndent,
  direction,
  stepPx = MESSAGE_INDENT_STEP_PX,
}: {
  initialX: number;
  currentX: number;
  baseIndent: number;
  direction: -1 | 1;
  stepPx?: number;
}): number => {
  if (
    !Number.isFinite(initialX) ||
    !Number.isFinite(currentX) ||
    !Number.isFinite(stepPx) ||
    stepPx <= 0
  ) {
    return currentX;
  }
  const safeBase = clampMessageIndent(baseIndent);
  const minX = initialX - safeBase * stepPx;
  const maxX = initialX + (MAX_MESSAGE_INDENT - safeBase) * stepPx;
  return Math.max(minX, Math.min(maxX, currentX + direction * stepPx));
};

export type DragCommitAction =
  { type: 'NONE' } | { type: 'INDENT_ONLY'; indent: number } | { type: 'MOVE'; indent?: number };

export const classifyDragCommit = ({
  sourceIndex,
  targetIndex,
  baseIndent,
  targetIndent,
}: {
  sourceIndex: number;
  targetIndex: number;
  baseIndent: number;
  targetIndent: number;
}): DragCommitAction => {
  const from = clampMessageIndent(baseIndent);
  const to = clampMessageIndent(targetIndent);
  const positionChanged = sourceIndex !== targetIndex;
  const indentChanged = from !== to;

  if (!positionChanged && !indentChanged) {
    return { type: 'NONE' };
  }
  if (!positionChanged) {
    return { type: 'INDENT_ONLY', indent: to };
  }
  return indentChanged ? { type: 'MOVE', indent: to } : { type: 'MOVE' };
};
