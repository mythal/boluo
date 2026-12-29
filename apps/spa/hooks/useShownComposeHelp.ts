import { useAtomValue } from 'jotai';
import type { ComposeHelp } from '../state/compose-help';
import { modalPaneAtom } from '../state/view.atoms';
import { useChannelAtoms } from './useChannelAtoms';

export const useShownComposeHelp = <T extends ComposeHelp['type']>(
  type: T,
): Extract<ComposeHelp, { type: T }> | null => {
  const help = useAtomValue(useChannelAtoms().composeHelpAtom);
  const hasModal = useAtomValue(modalPaneAtom) != null;
  if (help?.type !== type || hasModal) return null;
  return help as Extract<ComposeHelp, { type: T }>;
};
