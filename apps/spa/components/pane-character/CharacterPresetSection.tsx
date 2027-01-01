import Dice from '@boluo/icons/Dice';
import Plus from '@boluo/icons/Plus';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Failed } from '@boluo/ui/Failed';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import type { ScopeEntry } from '../../entries/scope-entries';
import { PresetList } from '../presets/PresetList';

interface Props {
  presets: readonly ScopeEntry[];
  isLoading: boolean;
  errorCode?: string;
  /** Absent if the user may not edit them. */
  onEdit?: (existingEntryId: string | null) => void;
}

export const CharacterPresetSection: FC<Props> = ({ presets, isLoading, errorCode, onEdit }) => {
  if (errorCode == null && (isLoading || (presets.length === 0 && onEdit == null))) return null;
  return (
    <section className="space-y-2 @lg:space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Dice className="text-text-secondary h-4 w-4 shrink-0" />
          <h3 className="text-text-primary text-sm font-semibold">
            <FormattedMessage defaultMessage="Dice presets" />
          </h3>
          <span className="text-text-muted text-xs tabular-nums">({presets.length})</span>
        </div>
        {onEdit != null && errorCode == null && (
          <ButtonInline small onClick={() => onEdit(null)}>
            <Plus className="h-3 w-3" />
            <FormattedMessage defaultMessage="New preset" />
          </ButtonInline>
        )}
      </div>
      {errorCode != null ? (
        <Failed
          code={errorCode}
          title={<FormattedMessage defaultMessage="Dice presets could not be loaded." />}
        />
      ) : (
        presets.length > 0 && <PresetList small presets={presets} onSelect={onEdit} />
      )}
    </section>
  );
};
