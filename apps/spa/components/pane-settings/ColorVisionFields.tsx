import { palette, type ColorVision } from '@boluo/color';
import { mapDisplayColor, PALETTE } from '@boluo/grid-map';
import { useQueryCharacters } from '@boluo/hooks/useQueryCharacters';
import { classifyLightOrDark } from '@boluo/theme';
import { ChoiceField } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import { useAtom, useAtomValue } from 'jotai';
import { useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { resolveCharacterDisplayColor } from '../../characters/color';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { colorVisionAtom, type VisionSettings } from '../../state/colorVision';
import { routeAtom } from '../../state/view.atoms';
import { NamePreview } from '../NamePreview';
import { SettingsRow, SettingsSection } from './SettingsLayout';

const MAX_PREVIEW_NAMES = 6;

function PreviewNames({
  spaceId,
  showOriginalColors,
}: {
  spaceId?: string;
  showOriginalColors: boolean;
}) {
  const theme = useResolvedTheme();
  const tone = classifyLightOrDark(theme);
  const { data: activeCharacters } = useQueryCharacters({ spaceId });
  const samples = [];
  for (const character of activeCharacters ?? []) {
    const color = resolveCharacterDisplayColor(character, tone);
    if (!color) continue;
    samples.push({ id: character.id, name: character.name, color });
    if (samples.length === MAX_PREVIEW_NAMES) break;
  }
  const names = samples.length
    ? samples
    : ['Aria', 'Finn', 'Mira', 'Kai'].map((name, i) => ({
        name,
        id: name,
        color: [palette.red, palette.green, palette.blue, palette.purple][i]![tone],
      }));
  return (
    <div className="flex flex-wrap gap-2">
      {names.map(({ name, id, color }) => (
        <NamePreview
          key={id}
          name={name}
          color={color}
          theme={theme}
          showOriginalColors={showOriginalColors}
          hasBox
        />
      ))}
    </div>
  );
}

function Preview({ settings }: { settings: VisionSettings }) {
  const [showOriginalColors, setShowOriginalColors] = useState(false);
  const route = useAtomValue(routeAtom);
  return (
    <div className="border-border-default flex flex-col gap-3 rounded-md border p-3">
      <PreviewNames
        spaceId={route.type === 'SPACE' ? route.spaceId : undefined}
        showOriginalColors={showOriginalColors}
      />
      <div className="grid grid-cols-8 gap-0.5" aria-hidden>
        {PALETTE.map(({ color }) => (
          <span
            key={color}
            className="h-6 rounded-xs"
            style={{
              backgroundColor:
                showOriginalColors || !settings.maps ? color : mapDisplayColor(color, settings),
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="self-start text-sm underline"
        onClick={() => setShowOriginalColors(!showOriginalColors)}
      >
        {showOriginalColors ? (
          <FormattedMessage defaultMessage="Show adjusted colors" />
        ) : (
          <FormattedMessage defaultMessage="Show original colors" />
        )}
      </button>
    </div>
  );
}

export function ColorVisionFields() {
  const [settings, set] = useAtom(colorVisionAtom);
  const update = (patch: Partial<VisionSettings>) => set((previous) => ({ ...previous, ...patch }));
  const percent = Math.round(settings.strength * 100);
  return (
    <SettingsSection title={<FormattedMessage defaultMessage="Color vision assistance" />}>
      <SettingsRow label={<FormattedMessage defaultMessage="Mode" />}>
        {(control) => (
          <Select
            className="text-sm"
            {...control}
            value={settings.mode}
            onChange={(e) => update({ mode: e.target.value as ColorVision['mode'] })}
          >
            <option value="none">
              <FormattedMessage defaultMessage="Off" />
            </option>
            <option value="protan">
              <FormattedMessage defaultMessage="Protan (red)" />
            </option>
            <option value="deutan">
              <FormattedMessage defaultMessage="Deutan (green)" />
            </option>
            <option value="tritan">
              <FormattedMessage defaultMessage="Tritan (blue)" />
            </option>
          </Select>
        )}
      </SettingsRow>
      {settings.mode !== 'none' && (
        <>
          <SettingsRow label={<FormattedMessage defaultMessage="Strength" />}>
            {(control) => (
              <div className="flex items-center gap-2">
                <input
                  {...control}
                  className="min-w-0 flex-1"
                  type="range"
                  min={0}
                  max={100}
                  value={percent}
                  onChange={(e) => update({ strength: e.target.valueAsNumber / 100 })}
                />
                <span className="text-sm tabular-nums">{percent}%</span>
              </div>
            )}
          </SettingsRow>
          <ChoiceField label={<FormattedMessage defaultMessage="Character and player names" />}>
            {(control) => (
              <input
                {...control}
                type="checkbox"
                checked={settings.names}
                onChange={(e) => update({ names: e.target.checked })}
              />
            )}
          </ChoiceField>
          <ChoiceField label={<FormattedMessage defaultMessage="Grid maps" />}>
            {(control) => (
              <input
                {...control}
                type="checkbox"
                checked={settings.maps}
                onChange={(e) => update({ maps: e.target.checked })}
              />
            )}
          </ChoiceField>
          <Preview settings={settings} />
          <p className="text-text-secondary text-sm">
            <FormattedMessage defaultMessage="Only changes how colors appear in this browser." />
          </p>
        </>
      )}
    </SettingsSection>
  );
}
