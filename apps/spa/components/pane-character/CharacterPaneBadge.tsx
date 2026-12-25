import { readCounterPayload } from '@boluo/components/counter';
import { useQueryCharacter } from '@boluo/hooks/useQueryCharacter';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import { formatCounterSide } from '@boluo/ui/entities/EntityComponentReport';
import { type FC, useMemo } from 'react';
import type { CharacterPane } from '../../state/pane-specs';
import { PASSIVE_QUERY_CONFIG } from '../pane/queryConfig';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';

export const CharacterPaneBadge: FC<{ pane: CharacterPane }> = ({ pane }) => {
  const { data: character } = useQueryCharacter(
    pane.spaceId,
    pane.characterId,
    PASSIVE_QUERY_CONFIG,
  );

  const { data: counterEntries } = useQueryEntriesByComponent(
    pane.spaceId,
    character?.scopeId,
    COUNTER_COMPONENT_TYPE,
    PASSIVE_QUERY_CONFIG,
  );

  const primaryCounter = useMemo(() => {
    if (!counterEntries || counterEntries.length === 0) return null;
    const sorted = [...counterEntries].sort((a, b) => a.pos - b.pos);
    for (const match of sorted) {
      const parsed = readCounterPayload(match.component);
      if (parsed) {
        const label = match.displayName || match.key;
        return { label, valueText: formatCounterSide(parsed.value, parsed.max) };
      }
    }
    return null;
  }, [counterEntries]);

  if (!primaryCounter) return null;
  return (
    <span className="bg-surface-muted text-text-secondary text-2xs inline-flex max-w-28 min-w-0 shrink items-center gap-1 rounded px-1.5 py-0.5 font-mono font-medium">
      <span className="min-w-0 truncate">{primaryCounter.label}</span>
      <span className="shrink-0">{primaryCounter.valueText}</span>
    </span>
  );
};
