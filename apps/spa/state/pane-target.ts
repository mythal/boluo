import { isUuid } from '@boluo/utils/id';
import { Err, Ok, type Result } from '@boluo/utils/result';

const definePaneTarget = <const TParameters extends readonly string[]>(
  code: string,
  parameters: TParameters,
) => ({ code, parameters });

export const paneTargetDefinitions = {
  SPACE: definePaneTarget('space', ['spaceId']),
  CHANNEL: definePaneTarget('channel', ['channelId']),
  CHARACTER: definePaneTarget('character', ['spaceId', 'characterId']),
  EMPTY: definePaneTarget('empty', []),
  SETTINGS: definePaneTarget('settings', []),
  HELP: definePaneTarget('help', []),
  WELCOME: definePaneTarget('welcome', []),
  SPACE_SETTINGS: definePaneTarget('space-settings', ['spaceId']),
  SPACE_GREETING: definePaneTarget('space-greeting', ['spaceId']),
  CHANNEL_SETTINGS: definePaneTarget('channel-settings', ['channelId']),
  CHANNEL_TOPIC: definePaneTarget('channel-topic', ['channelId']),
  CREATE_CHANNEL: definePaneTarget('create-channel', ['spaceId']),
  CREATE_SPACE: definePaneTarget('create-space', []),
  LOGIN: definePaneTarget('login', []),
  SIGN_UP: definePaneTarget('sign-up', []),
  RESET_PASSWORD: definePaneTarget('reset-password', []),
  PROFILE: definePaneTarget('profile', ['userId']),
  CHANNEL_EXPORT: definePaneTarget('channel-export', ['channelId']),
  SPACE_MEMBERS: definePaneTarget('space-members', ['spaceId']),
} as const;

type PaneTargetDefinitions = typeof paneTargetDefinitions;

export type PaneTargetType = keyof PaneTargetDefinitions;

export type PaneTargetOf<TType extends PaneTargetType> = {
  [T in TType]: { type: T } & Record<PaneTargetDefinitions[T]['parameters'][number], string>;
}[TType];

export type PaneTarget = PaneTargetOf<PaneTargetType>;

type PaneTargetParameterName = PaneTargetDefinitions[PaneTargetType]['parameters'][number];

export type PaneTargetError =
  | { type: 'INVALID_TARGET'; paneIndex: number; targetType: unknown }
  | {
      type: 'INVALID_TARGET_ID';
      paneIndex: number;
      targetType: PaneTargetType;
      field: PaneTargetParameterName;
      value: unknown;
    }
  | { type: 'INVALID_ENCODING'; value: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const isPaneTargetType = (value: string): value is PaneTargetType =>
  Object.hasOwn(paneTargetDefinitions, value);

export const parsePaneTarget = (
  value: unknown,
  paneIndex: number,
): Result<PaneTarget, PaneTargetError> => {
  if (!isRecord(value) || typeof value.type !== 'string' || !isPaneTargetType(value.type)) {
    return new Err({
      type: 'INVALID_TARGET',
      paneIndex,
      targetType: isRecord(value) ? value.type : undefined,
    });
  }
  const targetType = value.type;
  const definition = paneTargetDefinitions[targetType];
  const target: Record<string, unknown> = { type: targetType };
  for (const parameter of definition.parameters) {
    const parameterValue = value[parameter];
    if (!isUuid(parameterValue)) {
      return new Err({
        type: 'INVALID_TARGET_ID',
        paneIndex,
        targetType,
        field: parameter,
        value: parameterValue,
      });
    }
    target[parameter] = parameterValue;
  }
  return new Ok(target as PaneTarget);
};

export const paneTargetsEqual = (left: PaneTarget, right: PaneTarget): boolean => {
  if (left.type !== right.type) return false;
  return paneTargetDefinitions[left.type].parameters.every(
    (parameter) => Reflect.get(left, parameter) === Reflect.get(right, parameter),
  );
};

export const encodePaneTarget = (
  target: PaneTarget,
  paneIndex: number,
  currentSpaceId?: string,
): Result<string, PaneTargetError> => {
  const parsed = parsePaneTarget(target, paneIndex);
  if (parsed.isErr) return parsed;
  const definition = paneTargetDefinitions[parsed.some.type];
  const segments: string[] = [];
  for (const parameter of definition.parameters) {
    const value = Reflect.get(parsed.some, parameter) as string;
    if (parameter === 'spaceId' && value === currentSpaceId) continue;
    segments.push(value);
  }
  return new Ok([definition.code, ...segments].join('.'));
};

export const decodePaneTarget = (
  value: string,
  paneIndex: number,
  currentSpaceId?: string,
): Result<PaneTarget, PaneTargetError> => {
  const [code, ...segments] = value.split('.');
  let targetType: PaneTargetType | undefined;
  for (const candidate in paneTargetDefinitions) {
    if (isPaneTargetType(candidate) && paneTargetDefinitions[candidate].code === code) {
      targetType = candidate;
      break;
    }
  }
  if (targetType == null) return new Err({ type: 'INVALID_ENCODING', value });

  const definition = paneTargetDefinitions[targetType];
  const currentSpaceParameterIndex = definition.parameters.findIndex(
    (parameter) => parameter === 'spaceId',
  );
  const usesCurrentSpace =
    currentSpaceParameterIndex !== -1 && segments.length === definition.parameters.length - 1;
  if (segments.length !== definition.parameters.length && !usesCurrentSpace) {
    return new Err({ type: 'INVALID_ENCODING', value });
  }

  const target: Record<string, unknown> = { type: targetType };
  let argumentIndex = 0;
  definition.parameters.forEach((parameter, parameterIndex) => {
    target[parameter] =
      usesCurrentSpace && parameterIndex === currentSpaceParameterIndex
        ? currentSpaceId
        : segments[argumentIndex++];
  });
  return parsePaneTarget(target, paneIndex);
};
