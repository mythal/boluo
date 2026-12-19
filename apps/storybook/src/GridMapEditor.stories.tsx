import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ChangeSet,
  type GridMap,
  type LayerId,
  type MapLogEntry,
  applyCommand,
  createGridMap,
  decodeGridMap,
  encodeGridMap,
  line,
  mergeLogs,
  type Point,
} from '@boluo/grid-map';
import {
  GridMapEditor,
  type LaserStroke,
  type PeerCursor,
  type PeerLaser,
  decodeLaser,
  encodeLaser,
} from '@boluo/grid-map/editor';
import { IsTouchContext } from '@boluo/ui/hooks/useIsTouch';
import { useState } from 'react';

const TWEMOJI_BASE_URL = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@v17.0.2/assets/svg/';

const emptyPresetLayer = (preset: 'effect' | 'overlay'): GridMap['layers'][number] => ({
  id: preset,
  name: { kind: 'preset', preset },
  kind: 'normal',
  icon: null,
  description: '',
  cells: {},
});

const sampleDungeon = (): GridMap => {
  const base = createGridMap(24, 16);
  const map: GridMap = {
    ...base,
    layers: [...base.layers, emptyPresetLayer('effect'), emptyPresetLayer('overlay')],
  };
  const changes = new ChangeSet(map);
  const put = (
    layer: LayerId,
    x: number,
    y: number,
    text: string,
    bg: string | null = null,
    badge = '',
  ) => changes.set(layer, x, y, { text, badge, fg: null, bg });

  for (let x = 2; x <= 13; x++) {
    for (let y = 2; y <= 10; y++) {
      const wall = x === 2 || x === 13 || y === 2 || y === 10;
      put('terrain', x, y, wall ? '🧱' : '', wall ? '#9ca3af' : '#e5e7eb');
    }
  }
  put('terrain', 13, 6, '', '#e5e7eb');
  put('object', 13, 6, '🚪', '#78350f', 'A');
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
  put('object', 4, 4, '📦');
  put('object', 11, 9, '💰');
  put('effect', 7, 3, '🔥', null, '2');
  put('effect', 9, 8, '🪤');
  put('creature', 5, 7, '🧙');
  put('creature', 10, 5, '👹', null, '1');
  put('creature', 11, 5, '👹', null, '2');
  put('overlay', 16, 6, '❗');

  return applyCommand(map, changes.toCommand('paint')!);
};

const sampleWilderness = (grid: 'hex' | 'flat-hex'): GridMap => {
  const base = createGridMap(20, 14, grid);
  const map: GridMap = {
    ...base,
    layers: [...base.layers, emptyPresetLayer('overlay')],
  };
  const changes = new ChangeSet(map);
  const put = (
    layer: LayerId,
    x: number,
    y: number,
    text: string,
    bg: string | null = null,
    badge = '',
  ) => changes.set(layer, x, y, { text, badge, fg: null, bg });

  for (const { x, y } of line(grid, { x: 7, y: 0 }, { x: 13, y: 13 })) {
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
  put('creature', 16, 6, '🐉', null, '1');
  put('overlay', 12, 11, '🚩');

  return applyCommand(map, changes.toCommand('paint')!);
};

const meta: Meta<typeof GridMapEditor> = {
  title: 'Grid Map/Editor',
  component: GridMapEditor,
  parameters: { layout: 'fullscreen' },
  args: { twemojiBaseUrl: TWEMOJI_BASE_URL },
  render: (args) => (
    <div className="h-dvh">
      <GridMapEditor {...args} />
    </div>
  ),
};

export default meta;
type Story = StoryObj<typeof GridMapEditor>;

export const Dungeon: Story = {
  args: { map: sampleDungeon() },
};

export const Empty: Story = {
  args: { map: createGridMap(40, 30) },
};

export const HexWilderness: Story = {
  args: { map: sampleWilderness('hex') },
};

export const FlatHexWilderness: Story = {
  args: { map: sampleWilderness('flat-hex') },
};

export const SystemEmoji: Story = {
  args: { map: sampleDungeon(), twemojiBaseUrl: undefined },
};

export const TouchScreen: Story = {
  args: { map: sampleWilderness('hex') },
  decorators: [
    (Story) => (
      <IsTouchContext.Provider value={true}>
        <Story />
      </IsTouchContext.Provider>
    ),
  ],
};

const samplePeers: readonly PeerCursor[] = [
  { id: 'a', x: 5, y: 6, color: '#b91c1c', label: 'Alice' },
  { id: 'g', x: 5, y: 6, color: '#b45309', label: 'Carol' },
  { id: 'b', x: 10, y: 5, color: '#1d4ed8', label: 'Bob' },
  { id: 'c', x: 0, y: 0, color: '#047857', label: 'At the corner' },
  { id: 'd', x: 23, y: 15, color: '#7c3aed', label: 'A rather long nickname here' },
  { id: 'e', x: 16, y: 7, color: '#4b5563', label: '' },
  { id: 'f', x: 99, y: 99, color: '#b91c1c', label: 'Outside the map' },
];

export const Peers: Story = {
  args: { map: sampleDungeon(), peers: samplePeers },
};

export const HexPeers: Story = {
  args: {
    map: sampleWilderness('hex'),
    peers: [
      { id: 'a', x: 6, y: 7, color: '#b91c1c', label: 'Alice' },
      { id: 'b', x: 19, y: 13, color: '#1d4ed8', label: 'Bob' },
    ],
  },
};

const peerAt = (cell: Point | null, id: string, color: string, label: string) =>
  cell == null ? [] : [{ id, x: cell.x, y: cell.y, color, label }];

const peerLaserFrom = (
  stroke: LaserStroke | null,
  id: string,
  color: string,
  label: string,
): readonly PeerLaser[] => {
  if (stroke == null) return [];
  const roundTripped = decodeLaser(encodeLaser(stroke));
  return roundTripped == null ? [] : [{ id, color, label, stroke: roundTripped }];
};

const useEncodedSharedMap = (init: () => GridMap) => {
  const [shared, setShared] = useState(init);
  const save = (command: Parameters<typeof applyCommand>[1]) =>
    setShared((map) => decodeGridMap(encodeGridMap(applyCommand(map, command))));
  const saveLog = (entry: MapLogEntry) =>
    setShared((map) => decodeGridMap(encodeGridMap({ ...map, log: mergeLogs(map.log, [entry]) })));
  const replace = (map: GridMap) => setShared(decodeGridMap(encodeGridMap(map)));
  return { shared, save, saveLog, replace };
};

const SyncedEditors = () => {
  const { shared, save, saveLog, replace } = useEncodedSharedMap(sampleDungeon);
  const [editorHover, setEditorHover] = useState<Point | null>(null);
  const [viewerHover, setViewerHover] = useState<Point | null>(null);
  const [editorLaser, setEditorLaser] = useState<LaserStroke | null>(null);
  const [viewerLaser, setViewerLaser] = useState<LaserStroke | null>(null);
  return (
    <div className="grid h-screen grid-cols-2 gap-1">
      <GridMapEditor
        map={shared}
        actor={{ id: 'editor', name: 'Editor' }}
        onCommand={save}
        onLog={saveLog}
        onReplace={replace}
        onHoverChange={setEditorHover}
        peers={peerAt(viewerHover, 'viewer', '#1d4ed8', 'Viewer')}
        laserColor="#b91c1c"
        onLaserChange={setEditorLaser}
        peerLasers={peerLaserFrom(viewerLaser, 'viewer', '#1d4ed8', 'Viewer')}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
      />
      <GridMapEditor
        map={shared}
        actor={{ id: 'viewer', name: 'Viewer' }}
        readOnly
        onHoverChange={setViewerHover}
        peers={peerAt(editorHover, 'editor', '#b91c1c', 'Editor')}
        laserColor="#1d4ed8"
        onLaserChange={setViewerLaser}
        peerLasers={peerLaserFrom(editorLaser, 'editor', '#b91c1c', 'Editor')}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
      />
    </div>
  );
};

export const EditorAndViewer: Story = {
  render: () => <SyncedEditors />,
};

const sampleDungeonWithFog = (): GridMap => {
  const base = sampleDungeon();
  const maskCells: Record<string, { text: string; badge: string; fg: null; bg: string }> = {};
  for (let y = 0; y < base.height; y++) {
    for (let x = 8; x < base.width; x++) {
      maskCells[`${x},${y}`] = { text: '', badge: '', fg: null, bg: '#9ca3af' };
    }
  }
  return {
    ...base,
    layers: [
      ...base.layers,
      {
        id: 'ambush',
        name: { kind: 'custom', text: 'Ambush' },
        kind: 'draft',
        icon: 'paw',
        description: 'Hidden reinforcement squad waiting behind the door.',
        cells: {
          '14,5': { text: '🐺', badge: '1', fg: null, bg: null },
          '14,7': { text: '🐺', badge: '2', fg: null, bg: null },
        },
      },
      {
        id: 'fog',
        name: { kind: 'custom', text: 'Fog of War' },
        kind: 'mask',
        icon: 'cloud',
        description: 'Unexplored rooms. Players may erase cells as they advance.',
        cells: maskCells,
      },
    ],
  };
};

const CollaborativeFogDemo = () => {
  const { shared, save, saveLog, replace } = useEncodedSharedMap(sampleDungeonWithFog);
  return (
    <div className="grid h-screen grid-cols-2 gap-1">
      <GridMapEditor
        map={shared}
        actor={{ id: 'gm', name: 'GM' }}
        onCommand={save}
        onLog={saveLog}
        onReplace={replace}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
      />
      <GridMapEditor
        map={shared}
        actor={{ id: 'alice', name: 'Alice' }}
        onCommand={save}
        onLog={saveLog}
        onReplace={replace}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
      />
    </div>
  );
};

export const FogAndDrafts: Story = {
  render: () => <CollaborativeFogDemo />,
};

const sampleDetailedTextMap = (): GridMap => {
  const base = sampleDungeon();
  const changes = new ChangeSet(base);
  const put = (
    layer: LayerId,
    x: number,
    y: number,
    text: string,
    bg: string | null = null,
    badge = '',
  ) => changes.set(layer, x, y, { text, badge, fg: null, bg });

  for (const [x, y] of [
    [19, 3],
    [21, 4],
    [20, 8],
    [22, 10],
    [19, 12],
  ] as const) {
    put('terrain', x, y, '🌲 Dense woods\nDifficult terrain · Half cover', '#86efac');
  }
  put(
    'object',
    13,
    6,
    '🚪 Oak Guardhouse Door\nLocked (DC 15). Faint green light under the sill.',
    '#78350f',
    'A',
  );
  put('object', 4, 4, '📦 Supply Crates\nContains 3 oil flasks and a crowbar.', null, 'B');
  put('effect', 9, 8, '🪤 Hidden Bear Trap\nPerception DC 13 · 1d6 piercing + restrained');
  put(
    'creature',
    9,
    8,
    '👹 Goblin Scout\nHP 7/7 · AC 15 · Standing right over the trap',
    null,
    '1',
  );
  put('creature', 11, 5, '👹 Goblin Archer\nHP 4/7 · Prone', null, '2');
  put('creature', 5, 7, '🧙 Cultist Leader\nHP 28/28 · Concentrating on Bless');
  put('overlay', 7, 6, 'GrandLibrary');

  return applyCommand(base, changes.toCommand('paint')!);
};

export const DetailedTextAndNotes: Story = {
  args: { map: sampleDetailedTextMap() },
};

const sampleManyDetailedNotesMap = (): GridMap => {
  const base = sampleDetailedTextMap();
  const changes = new ChangeSet(base);
  const put = (
    layer: LayerId,
    x: number,
    y: number,
    text: string,
    bg: string | null = null,
    badge = '',
  ) => changes.set(layer, x, y, { text, badge, fg: null, bg });

  // Left half additions (total ~13 on left)
  put('object', 3, 3, '🕯️ Wall Sconce\nFlickers with blue flame; dims when undead approach.');
  put('object', 6, 3, '📚 Arcane Bookshelf\nInvestigation DC 14 reveals a hollow ledger.');
  put('effect', 8, 3, '❄️ Frost Rune\nTriggers on touch · 2d6 cold (CON DC 13 half).');
  put('creature', 4, 5, '🛡️ Armored Guard\nHP 22/22 · AC 18 · Holding choke point.', null, '3');
  put('object', 6, 5, '🪑 Council Table\nCovered in troop movement maps and wax seals.');
  put(
    'effect',
    3,
    6,
    '💨 Drafty Vent\nConnects to the cistern below; Small creatures can squeeze through.',
  );
  put(
    'object',
    10,
    4,
    '🗝️ Iron Key Rack\nMissing cell key #4; guardhouse master key hangs at the back.',
  );
  put('creature', 8, 6, '🐺 Guard Hound\nHP 11/11 · Keen hearing and smell.', null, '4');
  put('object', 3, 9, '⛓️ Rusty Shackles\nBolted to the masonry; Athletics DC 16 to wrench free.');
  put(
    'effect',
    6,
    9,
    '🛢️ Spilled Pitch\nFlammable surface · Ignites for 1d4 fire per turn.',
    '#71717a',
  );
  put('object', 11, 9, '💰 Locked Coffer\nThieves’ Tools DC 14 · 85 gp and a silver signet ring.');
  put('overlay', 4, 12, '1 South Watchpost\nLow stone parapet overlooking the ravine.');
  put(
    'terrain',
    8,
    13,
    '🌊 Flooded Ditch\nWaist-deep freezing runoff · Difficult terrain.',
    '#93c5fd',
  );

  // Right half additions (total ~11 on right)
  put('terrain', 15, 2, '🪨 Loose Scree\nAcrobatics DC 12 or slide 10 ft downslope.', '#d6d3d1');
  put('object', 17, 4, '⛺ Campfire Pit\nStill warm; footprints head east into the trees.');
  put('creature', 16, 6, '🏹 Bandit Lookout\nHP 16/16 · AC 14 · Perched with longbow.', null, '5');
  put('effect', 15, 7, '🕸️ Tripwire Bell\nPerception DC 14 · Alerts guards inside the keep.');
  put('object', 21, 6, '🪧 Weathered Signpost\nPoints north to Old Mill, east to Blackwood.');
  put(
    'creature',
    18,
    9,
    '🐗 Wild Boar\nHP 11/11 · Charges anyone disturbing the underbrush.',
    null,
    '6',
  );
  put('object', 14, 11, '🪦 Mossy Cairn\nInscribed with a warning in Dwarvish.');
  put(
    'terrain',
    16,
    13,
    '🍄 Glowing Spores\nDim light 10 ft · Poisoned on failed CON DC 12.',
    '#c4b5fd',
  );
  put('object', 22, 13, '🚣 Moored Skiff\nLeaks slowly; fits up to three Medium travelers.');

  return applyCommand(base, changes.toCommand('paint')!);
};

export const ManyDetailedNotes: Story = {
  args: { map: sampleManyDetailedNotesMap() },
};
