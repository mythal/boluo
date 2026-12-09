import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ChangeSet,
  type GridMap,
  type LayerId,
  applyCommand,
  createGridMap,
  line,
} from '@boluo/grid-map';
import { GridMapEditor } from '@boluo/grid-map/editor';

/**
 * Twemoji from the jdecked fork. Production will self-host these files;
 * the prototype loads them from a CDN to avoid vendoring thousands of SVGs.
 */
const TWEMOJI_BASE_URL = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@v17.0.2/assets/svg/';

const sampleDungeon = (): GridMap => {
  const map = createGridMap(24, 16);
  const changes = new ChangeSet(map);
  const put = (layer: LayerId, x: number, y: number, text: string, bg: string | null = null) =>
    changes.set(layer, x, y, { text, fg: null, bg });

  // A room with stone walls and a wooden door.
  for (let x = 2; x <= 13; x++) {
    for (let y = 2; y <= 10; y++) {
      const wall = x === 2 || x === 13 || y === 2 || y === 10;
      put('terrain', x, y, wall ? '🧱' : '', wall ? '#9ca3af' : '#e5e7eb');
    }
  }
  put('terrain', 13, 6, '', '#e5e7eb');
  put('object', 13, 6, '🚪', '#78350f');
  // A corridor and a forest outside.
  for (let x = 14; x <= 18; x++) put('terrain', x, 6, '', '#d6b98c');
  for (const [x, y] of [
    [19, 3],
    [21, 4],
    [20, 8],
    [22, 10],
    [19, 12],
  ] as const) {
    put('terrain', x, y, '🌲', '#86efac');
  }
  // Furniture, hazards, and creatures.
  put('object', 4, 4, '📦');
  put('object', 11, 9, '💰');
  put('effect', 7, 3, '🔥');
  put('effect', 9, 8, '🪤');
  put('creature', 5, 7, '🧙');
  put('creature', 10, 5, 'G1', null);
  put('creature', 11, 5, 'G2', null);
  put('overlay', 16, 6, '❗');

  return applyCommand(map, changes.toCommand('paint')!);
};

const sampleWilderness = (): GridMap => {
  const map = createGridMap(20, 14, 'hex');
  const changes = new ChangeSet(map);
  const put = (layer: LayerId, x: number, y: number, text: string, bg: string | null = null) =>
    changes.set(layer, x, y, { text, fg: null, bg });

  // A river running down the map, with a forest on one side and mountains on the other.
  for (const { x, y } of line('hex', { x: 7, y: 0 }, { x: 13, y: 13 })) {
    put('terrain', x, y, '', '#93c5fd');
  }
  for (const [x, y] of [
    [2, 2],
    [3, 2],
    [2, 3],
    [3, 4],
    [4, 3],
    [1, 5],
    [2, 6],
  ] as const) {
    put('terrain', x, y, '🌲', '#86efac');
  }
  for (const [x, y] of [
    [15, 2],
    [16, 3],
    [15, 4],
    [17, 5],
    [16, 9],
  ] as const) {
    put('terrain', x, y, '⛰️', '#d6b98c');
  }
  put('terrain', 9, 4, '🌉', '#78350f');
  put('object', 5, 9, '🛖');
  put('object', 13, 11, '🏰');
  put('creature', 6, 8, '🧙');
  put('creature', 16, 6, '🐉');
  put('overlay', 12, 11, '🚩');

  return applyCommand(map, changes.toCommand('paint')!);
};

const meta: Meta<typeof GridMapEditor> = {
  title: 'Grid Map/Editor',
  component: GridMapEditor,
  parameters: { layout: 'fullscreen' },
  args: { twemojiBaseUrl: TWEMOJI_BASE_URL },
  render: (args) => (
    <div className="h-screen">
      <GridMapEditor {...args} />
    </div>
  ),
};

export default meta;
type Story = StoryObj<typeof GridMapEditor>;

export const Dungeon: Story = {
  args: { initialMap: sampleDungeon() },
};

export const Empty: Story = {
  args: { initialMap: createGridMap(40, 30) },
};

export const HexWilderness: Story = {
  args: { initialMap: sampleWilderness() },
};

export const SystemEmoji: Story = {
  args: { initialMap: sampleDungeon(), twemojiBaseUrl: undefined },
};
