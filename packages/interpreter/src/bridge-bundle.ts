import type { ComponentPayload, Entity, EvaluatedExprNode } from '@boluo/api';
import {
  COUNTER_COMPONENT_TYPE,
  formatCounterValue,
  readCounterPayload,
  readCounterPreviewPayload,
} from '@boluo/components/counter';
import type { IntlShape } from 'react-intl';
import { countRollDice, countRollNotices } from './count-roll';
import { evaluate, makeRng } from './evaluate';
import { parseMessageContent, parseModifiers } from './message-parser';
import { nodeToText } from './node-to-text';
import { formatTotal, scriptCallText } from './script';

// QuickJS lacks WHATWG URL; message-parser only checks whether a scheme is valid.
if (typeof globalThis.URL === 'undefined') {
  class MinimalURL {
    constructor(input: string) {
      if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(input)) {
        throw new TypeError(`Invalid URL: ${input}`);
      }
    }
  }
  (globalThis as unknown as { URL: unknown }).URL = MinimalURL;
}

const englishIntl = {
  formatMessage(
    descriptor: { defaultMessage?: string },
    values?: Record<string, string | number | boolean | null | undefined>,
  ): string {
    const template = descriptor.defaultMessage ?? '';
    if (!values) return template;
    return template.replace(/\{(\w+)\}/g, (match, key: string) => {
      const value = values[key];
      return value === undefined || value === null ? match : String(value);
    });
  },
} as unknown as IntlShape;

const INLINE_ROLL_DICE_LIMIT = 4;
const INLINE_POOL_DICE_LIMIT = 5;
const INLINE_REPEAT_TEXT_LIMIT = 60;

interface EvaluatedExprSummary {
  index: number;
  summaryText: string;
  detailText: string | null;
  isComplex: boolean;
  isScript: boolean;
}

interface FormattedReport {
  index: number;
  reportType: 'Snapshot' | 'Change' | 'ChangePreview';
  title: string;
  lines: string[];
}

export interface EntryComponentEffectInput {
  scopeId?: string | null;
  entryId?: string | null;
  componentType: string;
  key: string;
  displayName?: string | null;
  before: ComponentPayload | null;
  after: ComponentPayload | null;
}

interface EvaluateMessageInput {
  text: string;
  entities: Entity[];
  seed: number[];
  entryEffects?: EntryComponentEffectInput[];
}

interface EvaluateMessageOutput {
  exprs: EvaluatedExprSummary[];
  reports: FormattedReport[];
  extraEffectLines: string[];
}

const countRollDiceTotal = (node: EvaluatedExprNode): number => {
  switch (node.type) {
    case 'Roll':
      return node.values.length;
    case 'Binary':
      return countRollDiceTotal(node.l) + countRollDiceTotal(node.r);
    case 'SubExpr':
      return countRollDiceTotal(node.evaluatedNode);
    case 'Repeat':
      return node.evaluated.reduce((sum, item) => sum + countRollDiceTotal(item), 0);
    case 'DicePool':
      return node.values.length;
    case 'CountRoll':
      return node.rounds.reduce((sum, round) => sum + round.length, 0);
    case 'Max':
    case 'Min':
      return node.node.values.length;
    default:
      return 0;
  }
};

const containsStructuredRoll = (node: EvaluatedExprNode): boolean => {
  switch (node.type) {
    case 'Repeat':
    case 'DicePool':
    case 'CountRoll':
      return true;
    case 'Binary':
      return containsStructuredRoll(node.l) || containsStructuredRoll(node.r);
    case 'SubExpr':
      return containsStructuredRoll(node.evaluatedNode);
    default:
      return false;
  }
};

const containsScriptRoll = (node: EvaluatedExprNode): boolean => {
  switch (node.type) {
    case 'ScriptRoll':
      return true;
    case 'Binary':
      return containsScriptRoll(node.l) || containsScriptRoll(node.r);
    case 'SubExpr':
      return containsScriptRoll(node.evaluatedNode);
    case 'Repeat':
      return node.evaluated.some(containsScriptRoll);
    default:
      return false;
  }
};

const summarizeExpr = (
  sourceText: string,
  evaluated: EvaluatedExprNode,
): Omit<EvaluatedExprSummary, 'index'> => {
  const fullText = nodeToText(englishIntl, evaluated, scriptCallText);
  const isScript = containsScriptRoll(evaluated);

  if (evaluated.type === 'ScriptRoll') {
    return {
      summaryText: fullText,
      detailText: null,
      isComplex: false,
      isScript: true,
    };
  }

  if (evaluated.type === 'Roll') {
    if (evaluated.values.length > INLINE_ROLL_DICE_LIMIT) {
      const filterSuffix = evaluated.filter
        ? ` ${evaluated.filter[0] === 'HIGH' ? 'kh' : 'kl'}${evaluated.filter[1]}`
        : '';
      return {
        summaryText: `${evaluated.counter}d${evaluated.face}${filterSuffix} = ${evaluated.value}`,
        detailText: fullText,
        isComplex: true,
        isScript,
      };
    }
    return { summaryText: fullText, detailText: null, isComplex: false, isScript };
  }

  if (evaluated.type === 'DicePool') {
    if (evaluated.values.length > INLINE_POOL_DICE_LIMIT) {
      return {
        summaryText: `${evaluated.counter}d${evaluated.face} ≥ ${evaluated.min} ⇒ ${evaluated.value}`,
        detailText: fullText,
        isComplex: true,
        isScript,
      };
    }
    return { summaryText: fullText, detailText: null, isComplex: false, isScript };
  }

  if (evaluated.type === 'CountRoll') {
    const diceCount = countRollDiceTotal(evaluated);
    const notices = countRollNotices(englishIntl, evaluated);
    if (diceCount > INLINE_POOL_DICE_LIMIT || notices.length > 0 || evaluated.rounds.length > 1) {
      const name = evaluated.name ? `${evaluated.name}: ` : '';
      return {
        summaryText: `${name}${countRollDice(evaluated)} ⇒ ${evaluated.value}`,
        detailText: fullText,
        isComplex: true,
        isScript,
      };
    }
    return { summaryText: fullText, detailText: null, isComplex: false, isScript };
  }

  if (evaluated.type === 'Repeat') {
    if (evaluated.count > 2 || fullText.length > INLINE_REPEAT_TEXT_LIMIT) {
      const totals = evaluated.evaluated.map((item) => formatTotal(item.value)).join(', ');
      return {
        summaryText: `${evaluated.count}× → [${totals}]`,
        detailText: fullText,
        isComplex: true,
        isScript,
      };
    }
    return { summaryText: fullText, detailText: null, isComplex: false, isScript };
  }

  if (evaluated.type === 'Binary' || evaluated.type === 'SubExpr') {
    const diceCount = countRollDiceTotal(evaluated);
    if (diceCount > INLINE_ROLL_DICE_LIMIT || containsStructuredRoll(evaluated)) {
      const cleaned = sourceText
        .trim()
        .replace(/^[{【｛]|[}】｝]$/g, '')
        .trim();
      const label = cleaned || 'roll';
      return {
        summaryText: `${label} = ${formatTotal(evaluated.value)}`,
        detailText: fullText,
        isComplex: true,
        isScript,
      };
    }
    return { summaryText: fullText, detailText: null, isComplex: false, isScript };
  }

  return { summaryText: fullText, detailText: null, isComplex: false, isScript };
};

const formatPayload = (componentType: string, payload: ComponentPayload | null): string => {
  if (payload == null) return 'Absent';
  if (payload.payloadType === 'ASSET') return `asset:${payload.assetId}`;
  if (componentType === COUNTER_COMPONENT_TYPE) {
    const counter = readCounterPreviewPayload(payload);
    if (counter) {
      return formatCounterValue(counter.value);
    }
  }
  return JSON.stringify(payload.data);
};

const formatChangeLine = (
  componentType: string,
  label: string,
  before: ComponentPayload | null,
  after: ComponentPayload | null,
): string => {
  const base = `${label}: ${formatPayload(componentType, before)} → ${formatPayload(componentType, after)}`;
  if (componentType !== COUNTER_COMPONENT_TYPE) return base;
  const beforeCounter = readCounterPayload(before);
  const afterCounter = readCounterPreviewPayload(after);
  if (beforeCounter == null || afterCounter == null) return base;
  const limitChanges: string[] = [];
  if (beforeCounter.min !== afterCounter.min) {
    limitChanges.push(`Min ${beforeCounter.min ?? 'No limit'} → ${afterCounter.min ?? 'No limit'}`);
  }
  if (beforeCounter.max !== afterCounter.max) {
    limitChanges.push(`Max ${beforeCounter.max ?? 'No limit'} → ${afterCounter.max ?? 'No limit'}`);
  }
  return limitChanges.length === 0 ? base : `${base} (${limitChanges.join(', ')})`;
};

export function evaluateMessage(inputJson: string): string {
  const { text, entities, seed, entryEffects = [] } = JSON.parse(inputJson) as EvaluateMessageInput;
  const rng = makeRng(seed);
  const exprs: EvaluatedExprSummary[] = [];
  const reports: FormattedReport[] = [];
  const consumedEffectIndices = new Set<number>();

  const matchEffect = (
    effect: EntryComponentEffectInput,
    item: { scopeId: string; entryId: string | null; key: string; componentType: string },
  ): boolean => {
    if (effect.key !== item.key || effect.componentType !== item.componentType) {
      return false;
    }
    if (effect.scopeId != null && effect.scopeId !== item.scopeId) {
      return false;
    }
    if (effect.entryId != null && item.entryId != null && effect.entryId !== item.entryId) {
      return false;
    }
    return true;
  };

  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index]!;
    if (entity.type === 'Expr') {
      const evaluated = evaluate(entity.node, rng);
      const raw = text.slice(entity.start, entity.start + entity.len);
      exprs.push({
        index,
        ...summarizeExpr(raw, evaluated),
      });
    } else if (entity.type === 'ComponentReport') {
      const report = entity.report;
      if (report.type === 'Snapshot') {
        const lines = report.items.map((item) => {
          const label = item.displayName || item.component.key;
          if (item.component.componentType === COUNTER_COMPONENT_TYPE) {
            const counter = readCounterPayload(item.payload);
            if (counter) {
              const maxSuffix = counter.max != null ? ` / ${counter.max}` : '';
              return `${label}: ${formatCounterValue(counter.value)}${maxSuffix}`;
            }
          }
          return `${label}: ${formatPayload(item.component.componentType, item.payload)}`;
        });
        reports.push({
          index,
          reportType: 'Snapshot',
          title: `State snapshot (${lines.length})`,
          lines: lines.length > 0 ? lines : ['No components.'],
        });
      } else if (report.type === 'ChangePreview') {
        const lines = report.items.map((item) => {
          const label = item.displayName || item.component.key;
          return formatChangeLine(item.component.componentType, label, item.before, item.after);
        });
        reports.push({
          index,
          reportType: 'ChangePreview',
          title: `State preview (${lines.length})`,
          lines: lines.length > 0 ? lines : ['No components.'],
        });
      } else if (report.type === 'Change') {
        const matched: EntryComponentEffectInput[] = [];
        for (let effectIndex = 0; effectIndex < entryEffects.length; effectIndex += 1) {
          if (consumedEffectIndices.has(effectIndex)) continue;
          const effect = entryEffects[effectIndex]!;
          if (report.items.some((item) => matchEffect(effect, item))) {
            consumedEffectIndices.add(effectIndex);
            matched.push(effect);
          }
        }
        if (matched.length > 0) {
          const lines = matched.map((effect) => {
            const label = effect.displayName || effect.key;
            return formatChangeLine(effect.componentType, label, effect.before, effect.after);
          });
          reports.push({
            index,
            reportType: 'Change',
            title: `State changes (${lines.length})`,
            lines,
          });
        } else {
          const isCounters = report.items.every(
            (item) => item.componentType === COUNTER_COMPONENT_TYPE,
          );
          const prefix = isCounters ? 'State update' : 'Component update';
          const keys = report.items.map((item) => item.key).join(', ');
          reports.push({
            index,
            reportType: 'Change',
            title: prefix,
            lines: [keys ? `${prefix}: ${keys}` : prefix],
          });
        }
      }
    }
  }

  const extraEffectLines = entryEffects
    .filter((_, effectIndex) => !consumedEffectIndices.has(effectIndex))
    .map((effect) => {
      const label = effect.displayName || effect.key;
      return formatChangeLine(effect.componentType, label, effect.before, effect.after);
    });

  const output: EvaluateMessageOutput = { exprs, reports, extraEffectLines };
  return JSON.stringify(output);
}

interface ParseModifiersInput {
  text: string;
  defaultDiceFace: number;
}

interface ParseModifiersOutput {
  prefixLen: number;
  rest: string;
  mode: 'message' | 'roll' | 'check' | 'pool';
  isAction: boolean;
  inGame: boolean | null;
  characterName: string;
  isWhisper: boolean;
}

export function parseModifiersOnly(inputJson: string): string {
  const { text, defaultDiceFace } = JSON.parse(inputJson) as ParseModifiersInput;
  const result = parseModifiers(text, { defaultDiceFace });
  const mode = result.isCheck
    ? 'check'
    : result.isPool
      ? 'pool'
      : result.isRoll
        ? 'roll'
        : 'message';
  const output: ParseModifiersOutput = {
    prefixLen: result.text.length,
    rest: result.rest,
    mode,
    isAction: Boolean(result.action),
    inGame: result.inGame ? result.inGame.inGame : null,
    characterName: result.characterName,
    isWhisper: result.isWhisper,
  };
  return JSON.stringify(output);
}

interface ParseSegmentInput {
  text: string;
  mode: 'message' | 'roll' | 'check' | 'pool';
  defaultDiceFace: number;
}

export function parseSegment(inputJson: string): string {
  const { text, mode, defaultDiceFace } = JSON.parse(inputJson) as ParseSegmentInput;
  const result = parseMessageContent({ text: '', rest: text }, mode, { defaultDiceFace });
  const entities = result ? result[0] : [{ type: 'Text', start: 0, len: text.length }];
  return JSON.stringify({ entities });
}
