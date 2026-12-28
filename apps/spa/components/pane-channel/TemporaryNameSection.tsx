import type { AsTarget } from '@boluo/interpreter';
import Mask from '@boluo/icons/Mask';
import { Disclosure } from '@boluo/ui/Disclosure';
import Icon from '@boluo/ui/Icon';
import { TextInput } from '@boluo/ui/TextInput';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { NameEditContentNameHistory } from './NameEditContentNameHistory';
import {
  getInitialTemporaryNameDisclosure,
  hasCharacterReferencePrefix,
  isValidTemporaryNameInput,
  temporaryNameDisclosureAtom,
  type TemporaryNameDisclosureView,
  toggleTemporaryNameDisclosure,
} from './temporaryNameDisclosure';

const isSameAsTarget = (left: AsTarget | null, right: AsTarget | null): boolean => {
  if (left === right) return true;
  if (left == null || right == null || left.type !== right.type) return false;
  switch (left.type) {
    case 'TemporaryName':
      return right.type === 'TemporaryName' && left.name === right.name;
    case 'CharacterReference':
      return right.type === 'CharacterReference' && left.identifier === right.identifier;
    case 'DefaultCharacter':
      return true;
  }
};

interface Props {
  defaultTemporaryName: string;
  nameHistory: string[];
}

export const TemporaryNameSection: FC<Props> = ({ defaultTemporaryName, nameHistory }) => {
  const intl = useIntl();
  const { composeAtom, asTargetAtom, inGameAtom } = useChannelAtoms();
  const asTarget = useAtomValue(asTargetAtom);
  const inGame = useAtomValue(inGameAtom);
  const dispatch = useSetAtom(composeAtom);

  const isUsingTemporaryTarget = asTarget?.type === 'TemporaryName';
  const isUsingTemporaryDefault =
    inGame &&
    (asTarget == null || asTarget.type === 'DefaultCharacter') &&
    defaultTemporaryName.trim() !== '';
  const isTemporaryActive = isUsingTemporaryTarget || isUsingTemporaryDefault;

  const [persistedDisclosure, setPersistedDisclosure] = useAtom(temporaryNameDisclosureAtom);
  const [disclosure, setDisclosure] = useState<TemporaryNameDisclosureView>(() =>
    getInitialTemporaryNameDisclosure(persistedDisclosure, isTemporaryActive),
  );

  const displayValue = isUsingTemporaryTarget ? asTarget.name : '';
  const [draft, setDraft] = useState<{ target: AsTarget | null; value: string } | null>(null);
  const hasMatchingDraft = draft != null && isSameAsTarget(draft.target, asTarget);
  if (draft != null && !hasMatchingDraft) {
    setDraft(null);
  }
  const localName = hasMatchingDraft ? draft.value : displayValue;

  const hasReservedPrefix = hasCharacterReferencePrefix(localName);

  const applyTemporaryName = (next: string) => {
    if (isValidTemporaryNameInput(next)) setPersistedDisclosure('expanded');
    dispatch({ type: 'setAsTargetText', payload: { text: next, setInGame: true } });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    if (hasCharacterReferencePrefix(next)) {
      setDraft({ target: asTarget, value: next });
      return;
    }
    setDraft(next.trim() !== next ? { target: asTarget, value: next } : null);
    applyTemporaryName(next);
  };

  const handleSelectHistoryName = (name: string) => {
    setDraft(null);
    applyTemporaryName(name);
  };

  const handleToggle = () => {
    const next = toggleTemporaryNameDisclosure(persistedDisclosure, disclosure);
    setDisclosure(next.view);
    setPersistedDisclosure(next.persisted);
  };

  return (
    <Disclosure
      className="border-border-default mt-2 border-t pt-1.5"
      label={<FormattedMessage defaultMessage="Temporary name" />}
      icon={<Icon icon={Mask} />}
      open={disclosure !== 'collapsed'}
      onToggle={handleToggle}
    >
      <TextInput
        autoFocus={disclosure === 'expanded-focused'}
        value={localName}
        variant="normal"
        aria-invalid={hasReservedPrefix || undefined}
        className="w-full"
        placeholder={
          defaultTemporaryName.trim() ||
          intl.formatMessage({ defaultMessage: 'e.g. Guard, Narrator' })
        }
        onChange={handleChange}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && hasReservedPrefix) {
            event.preventDefault();
          }
        }}
      />
      {hasReservedPrefix && (
        <div role="alert" className="text-state-warning-text text-xs">
          <FormattedMessage defaultMessage="Temporary names cannot start with @." />
        </div>
      )}
      <NameEditContentNameHistory names={nameHistory} onSelect={handleSelectHistoryName} />
    </Disclosure>
  );
};
