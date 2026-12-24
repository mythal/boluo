import { atomWithStorage } from 'jotai/utils';
import { createSafeSessionStorage } from '../../state/safe-session-storage';

type PersistedTemporaryNameDisclosure = 'untracked' | 'expanded' | 'collapsed';
export type TemporaryNameDisclosureView = 'collapsed' | 'expanded' | 'expanded-focused';

export const parsePersistedTemporaryNameDisclosure = (
  value: unknown,
): PersistedTemporaryNameDisclosure =>
  value === 'expanded' || value === 'collapsed' ? value : 'untracked';

export const hasCharacterReferencePrefix = (value: string): boolean =>
  value.trimStart().startsWith('@');

export const isValidTemporaryNameInput = (value: string): boolean =>
  value.trim() !== '' && !hasCharacterReferencePrefix(value);

export const getInitialTemporaryNameDisclosure = (
  persisted: PersistedTemporaryNameDisclosure,
  isTemporaryActive: boolean,
): TemporaryNameDisclosureView =>
  isTemporaryActive || persisted === 'expanded' ? 'expanded' : 'collapsed';

export const toggleTemporaryNameDisclosure = (
  persisted: PersistedTemporaryNameDisclosure,
  currentView: TemporaryNameDisclosureView,
): { persisted: PersistedTemporaryNameDisclosure; view: TemporaryNameDisclosureView } => {
  const nextOpen = currentView === 'collapsed';
  return {
    persisted: persisted === 'untracked' ? 'untracked' : nextOpen ? 'expanded' : 'collapsed',
    view: nextOpen ? 'expanded-focused' : 'collapsed',
  };
};

export const temporaryNameDisclosureAtom = atomWithStorage<PersistedTemporaryNameDisclosure>(
  'boluo:temporary-name-disclosure',
  'untracked',
  createSafeSessionStorage(parsePersistedTemporaryNameDisclosure),
  { getOnInit: true },
);
