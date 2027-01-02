import { assistColor, daltonize, palette, simulateVision, type Deficiency } from '@boluo/color';
import { PALETTE, createLocalGridMapStore, mapDisplayColor, riverCrossing } from '@boluo/grid-map';
import { GridMapEditor } from '@boluo/grid-map/editor';
import { NameBox } from '@boluo/ui/chat/NameBox';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { useIntl } from 'react-intl';

function Lab({ mode, strength }: { mode: Deficiency; strength: number }) {
  const intl = useIntl();
  const map = useMemo(() => riverCrossing(intl), [intl]);
  const store = useMemo(() => createLocalGridMapStore(map), [map]);
  const vision = useMemo(() => ({ mode, strength }), [mode, strength]);
  const [custom, setCustom] = useState('#ad3289');
  const colors = [...PALETTE.map((p) => p.color), custom];
  const columns = [
    { label: 'Original', colors },
    { label: 'Daltonization', colors: colors.map((c) => daltonize(c, vision)) },
    { label: 'OKLCH', colors: colors.map((c) => assistColor(c, vision)) },
    { label: 'Map palette + OKLCH', colors: colors.map((c) => mapDisplayColor(c, vision)) },
  ];
  return (
    <div className="flex flex-col gap-4 p-4">
      <label className="flex items-center gap-2">
        Custom swatch{' '}
        <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} />
        {custom}
      </label>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] table-fixed text-left text-sm">
          <thead>
            <tr>
              <th className="w-28">Map colors</th>
              {columns.map(({ label }) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[false, true].map((simulate) => (
              <tr key={String(simulate)}>
                <th>{simulate ? 'Simulated' : 'Displayed'}</th>
                {columns.map(({ label, colors }) => (
                  <td key={label} className="p-1">
                    <div className="grid grid-cols-8 gap-0.5">
                      {colors.map((c, i) => {
                        const shown = simulate ? simulateVision(c, mode) : c;
                        return (
                          <span
                            key={i}
                            title={`${PALETTE[i]?.name ?? 'Custom'} · ${shown}`}
                            className="h-8 rounded-xs last:col-span-8"
                            style={{ backgroundColor: shown }}
                          />
                        );
                      })}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="font-bold">Adjusted names</h3>
      {(['light', 'dark'] as const).map((theme) => (
        <div
          key={theme}
          className="flex flex-wrap gap-3 p-3"
          style={{ background: theme === 'light' ? 'white' : '#171923' }}
        >
          {Object.entries(palette).map(([key, value]) => (
            <NameBox key={key} theme={theme} color={assistColor(value[theme], vision)} inGame>
              {key}
            </NameBox>
          ))}
        </div>
      ))}
      <div className="h-[36rem]">
        <GridMapEditor store={store} colorVision={vision} />
      </div>
    </div>
  );
}

const meta = {
  title: 'Accessibility/Color vision',
  component: Lab,
  parameters: { layout: 'fullscreen' },
  args: { mode: 'protan', strength: 1 },
  argTypes: {
    mode: { control: 'radio', options: ['protan', 'deutan', 'tritan'] },
    strength: { control: { type: 'range', min: 0, max: 1, step: 0.05 } },
  },
} satisfies Meta<typeof Lab>;
export default meta;
export const Comparison: StoryObj<typeof meta> = {};
