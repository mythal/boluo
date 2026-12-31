import type { EvaluatedExprNode } from '@boluo/api';

export type AccessPolicy = 'Public' | 'Collaborative' | 'Personal' | 'Secret' | 'GameMaster';
export type ChannelType = 'in_game' | 'out_of_game' | 'document';

export interface UserFixture {
  key: string;
  email: string;
  username: string;
  nickname: string;
  bio: string;
  defaultColor: string;
  /** Offset in days before now() for joined timestamp. */
  joinedDaysAgo: number;
  settings: Record<string, unknown>;
  emailVerified: boolean;
  /** Short note shown in 0-users.sql header comment for local developers. */
  devNote: string;
}

export interface SpaceMemberFixture {
  userKey: string;
  isAdmin?: boolean;
  isGameMaster?: boolean;
  joinedDaysAgo: number;
}

export interface RestrainedMemberFixture {
  userKey: string;
  operatorKey: string;
  blocked: boolean;
  muted: boolean;
  restrainedDaysAgo: number;
}

export interface ChannelFixture {
  key: string;
  name: string;
  topic: string;
  isPublic: boolean;
  defaultDiceType: string;
  defaultRollCommand?: string;
  isDocument?: boolean;
  type: ChannelType;
  isArchived?: boolean;
  createdDaysAgo: number;
  members: Array<{
    userKey: string;
    characterKey?: string;
    characterName?: string;
    textColor?: string;
    isMaster?: boolean;
    joinedDaysAgo: number;
  }>;
  messages: MessageFixture[];
  deletedMessages?: DeletedMessageFixture[];
}

export interface CounterDef {
  key: string;
  aliases?: string[];
  displayName: string;
  value: number;
  min?: number;
  max?: number;
  tags?: string[];
  referenceDocumentKey?: string;
}

export interface ExtraCharacterScopeFixture {
  purpose: string;
  ownerKey: string;
  accessPolicy: AccessPolicy;
  accessChannelKey?: string;
  counters: CounterDef[];
}

export interface CharacterFixture {
  key: string;
  name: string;
  ident: string;
  aliases?: string[];
  description: string;
  color: string;
  ownerKey: string;
  accessPolicy: AccessPolicy;
  accessChannelKey?: string;
  tags?: string[];
  archivedDaysAgo?: number;
  createdDaysAgo: number;
  counters: CounterDef[];
  extraScopes?: ExtraCharacterScopeFixture[];
}

export interface DocumentRevisionFixture {
  operatorKey: string;
  title: string;
  text: string;
  createdMinutesAgo: number;
}

export interface DocumentFixture {
  key: string;
  creatorKey: string;
  keywords: string[];
  tags: string[];
  accessPolicy: AccessPolicy;
  accessChannelKey?: string;
  archivedDaysAgo?: number;
  revisions: [DocumentRevisionFixture, ...DocumentRevisionFixture[]];
}

export interface MessageFixture {
  key: string;
  senderKey: string;
  /** Character key if speaking IC as a Character. Omit for OOC, GM narration, or ad-hoc `.as` NPC. */
  characterKey?: string;
  /** Explicit display name override (e.g. ad-hoc NPC name or GM narrator label). */
  speakerName?: string;
  /** Override color when not using character's color. */
  color?: string;
  /** Explicit IC/OOC flag; defaults to channel.type === 'in_game'. */
  inGame?: boolean;
  /** Raw Boluo message source parsed by @boluo/interpreter. */
  source: string;
  /** Minutes before now() for created timestamp (must increase monotonically or be strictly ordered). */
  minutesAgo: number;
  /** Optional revision count (>0 marks message as edited). */
  rev?: number;
  editedMinutesAgo?: number;
  pinned?: boolean;
  folded?: boolean;
  tags?: string[];
  /** Override fractional position (pos_p / pos_q) to exercise non-integer message ordering. */
  posOverride?: [number, number];
  /** Place this message at (prev + 0.5) to exercise fractional ordering without hardcoding coordinates. */
  fractionalAfterPrev?: boolean;
  /** Optional predicate on evaluated Expr nodes so the deterministic seed matches the story. */
  rollMatcher?: (results: EvaluatedExprNode[]) => boolean;
}

export interface DeletedMessageFixture {
  key: string;
  senderKey: string;
  deletedByKey: string;
  characterKey?: string;
  inGame: boolean;
  source: string;
  minutesAgo: number;
  deletedMinutesAgo: number;
}

export interface EventFixture {
  key: string;
  type: 'Joined' | 'Left' | 'NewMaster' | 'NewAdmin';
  channelKey?: string;
  receiverKey: string;
  payload: Record<string, unknown>;
  daysAgo: number;
}

export interface SpaceFixture {
  key: string;
  name: string;
  description: string;
  ownerKey: string;
  language: string;
  defaultDiceType: string;
  isPublic: boolean;
  explorable: boolean;
  allowSpectator: boolean;
  createdDaysAgo: number;
  members: SpaceMemberFixture[];
  restrainedMembers?: RestrainedMemberFixture[];
  spaceCounters: CounterDef[];
  channels: ChannelFixture[];
  characters: CharacterFixture[];
  documents: DocumentFixture[];
  events?: EventFixture[];
}
