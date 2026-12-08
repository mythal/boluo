import type { AsTarget } from '@boluo/interpreter';
import Mask from '@boluo/icons/Mask';
import { Disclosure } from '@boluo/ui/Disclosure';
import Icon from '@boluo/ui/Icon';
import { TextInput } from '@boluo/ui/TextInput';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { NameEditContentNameHistory } from './NameEditContentNameHistory';

type DisclosureState = 'collapsed' | 'expanded' | 'expanded-focused';

const hasCharacterReferencePrefix = (value: string): boolean => value.trimStart().startsWith('@');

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

  const [disclosure, setDisclosure] = useState<DisclosureState>(() =>
    isTemporaryActive ? 'expanded' : 'collapsed',
  );

  const displayValue = isUsingTemporaryTarget ? asTarget.name : '';
  const [draft, setDraft] = useState<{ target: AsTarget | null; value: string } | null>(null);
  const hasMatchingDraft = draft != null && isSameAsTarget(draft.target, asTarget);
  if (draft != null && !hasMatchingDraft) {
    setDraft(null);
  }
  const localName = hasMatchingDraft ? draft.value : displayValue;

  const hasReservedPrefix = hasCharacterReferencePrefix(localName);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    if (hasCharacterReferencePrefix(next)) {
      setDraft({ target: asTarget, value: next });
      return;
    }
    setDraft(next.trim() !== next ? { target: asTarget, value: next } : null);
    dispatch({ type: 'setAsTargetText', payload: { text: next, setInGame: true } });
  };

  const handleToggle = () => {
    setDisclosure((state) => (state === 'collapsed' ? 'expanded-focused' : 'collapsed'));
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
      <NameEditContentNameHistory names={nameHistory} />
    </Disclosure>
  );
};
