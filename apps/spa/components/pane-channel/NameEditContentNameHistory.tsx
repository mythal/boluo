import { ButtonInline } from '@boluo/ui/ButtonInline';
import { atom, useAtomValue } from 'jotai';
import { type FC, useMemo, useState } from 'react';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';

const NameButton: FC<{ name: string; onSelect: (name: string) => void }> = ({ name, onSelect }) => {
  const { asTargetTextAtom } = useChannelAtoms();
  const pressedAtom = useMemo(
    () =>
      atom((read) => {
        const targetText = read(asTargetTextAtom);
        return targetText === name;
      }),
    [asTargetTextAtom, name],
  );
  const pressed = useAtomValue(pressedAtom);
  return (
    <ButtonInline
      key={name}
      data-active={pressed}
      onClick={() => {
        onSelect(name);
      }}
    >
      {name}
    </ButtonInline>
  );
};

interface Props {
  names: string[];
  onSelect: (name: string) => void;
}

export const NameEditContentNameHistory: FC<Props> = ({ names, onSelect }) => {
  const [showAllNames, setShowAllNames] = useState(false);
  if (names.length === 0) return null;

  const visibleNames = showAllNames ? names : names.slice(0, 5);

  return (
    <div className="flex flex-wrap gap-1">
      {visibleNames.map((name) => (
        <NameButton key={name} name={name} onSelect={onSelect} />
      ))}
      {!showAllNames && names.length > 5 && (
        <ButtonInline
          onClick={() => {
            setShowAllNames(true);
          }}
        >
          ...
        </ButtonInline>
      )}
    </div>
  );
};
