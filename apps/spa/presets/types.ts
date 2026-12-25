import type { PresetIssue } from '@boluo/interpreter';
import type { ScopeEntry } from '../entries/scope-entries';

export type SpacePresetsState =
  | { type: 'Loading' }
  | { type: 'Error' }
  | {
      type: 'Ready';
      entries: readonly ScopeEntry[];
      isRefreshing: boolean;
      lastRefreshFailed: boolean;
    };

export type PresetCallIssue =
  | PresetIssue
  | { type: 'PresetNeedsCharacter'; preset: string; state: string }
  | { type: 'SamePresetState'; states: readonly [string, string] }
  | { type: 'PresetNeedsEditPermission' | 'PresetWhileEditing'; preset: string }
  | { type: 'PresetUnavailable'; preset: string; reason: 'Engine' | 'Script' }
  | { type: 'LoadingPresets' | 'PresetsLoadFailed' };
