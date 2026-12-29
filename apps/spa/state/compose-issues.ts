import { atom, type Atom } from 'jotai';
import {
  resolveDraftSpeaker,
  type SpeakerIssue,
  type SpeakerOptions,
} from '../characters/resolveSpeaker';
import type { ComposeError, ComposeState } from './compose.reducer';
import type { CommandIssue } from '../counters/types';

export type ComposeIssue = ComposeError | CommandIssue | SpeakerIssue | { type: 'SENDING' };

export const isBlockingComposeIssue = (issue: ComposeIssue): boolean => {
  switch (issue.type) {
    case 'LoadingCounters':
    case 'LoadFailed':
    case 'LoadingPresets':
    case 'PresetsLoadFailed':
    case 'NewCounterNamedLikeDisplayName':
      return false;
  }
  if (
    issue.type === 'CharacterReferenceUnavailable' &&
    (issue.reason === 'Loading' || issue.reason === 'Error')
  ) {
    return false;
  }
  return true;
};

export const hasBlockingComposeIssue = (issues: readonly ComposeIssue[]): boolean =>
  issues.some(isBlockingComposeIssue);

export const createComposeIssuesAtom = (
  {
    composeAtom,
    checkComposeAtom,
    commandIssueAtom,
    sendingAtom,
  }: {
    composeAtom: Atom<ComposeState>;
    checkComposeAtom: Atom<ComposeError | null>;
    commandIssueAtom: Atom<CommandIssue | null>;
    sendingAtom: Atom<boolean>;
  },
  speakerOptions: SpeakerOptions,
): Atom<ComposeIssue[]> =>
  atom((get) => {
    const compose = get(composeAtom);
    const { issue: speakerIssue } = resolveDraftSpeaker(compose, speakerOptions);
    const composeError = get(checkComposeAtom);
    const commandIssue = get(commandIssueAtom);
    const issues: ComposeIssue[] = [];
    if (composeError) issues.push(composeError);
    if (speakerIssue) issues.push(speakerIssue);
    if (commandIssue) issues.push(commandIssue);
    if (get(sendingAtom)) issues.push({ type: 'SENDING' });
    return issues;
  });
