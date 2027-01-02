import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ChangeSet,
  type GridMap,
  type LayerId,
  applyCommand,
  createGridMap,
  createLocalGridMapStore,
  riverCrossing,
  decodeGridMap,
  encodeGridMap,
  line,
  type Point,
  type LaserStroke,
  type PeerLaser,
  decodeLaser,
  encodeLaser,
} from '@boluo/grid-map';
import {
  GridMapEditor,
  type GridMapEditorProps,
  type LayerShiftMode,
  type PeerCursor,
} from '@boluo/grid-map/editor';
import { IsTouchContext } from '@boluo/ui/hooks/useIsTouch';
import { type ReactNode, useMemo, useState, useSyncExternalStore } from 'react';
import { useIntl } from 'react-intl';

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

type StoryArgs = Omit<GridMapEditorProps, 'store' | 'layerShift' | 'onLayerShiftChange'> & {
  map: GridMap;
};

const LocalStoryEditor = ({ map, ...rest }: StoryArgs) => {
  const store = useMemo(() => createLocalGridMapStore(map), [map]);
  return <GridMapEditor {...rest} store={store} />;
};

const meta: Meta<StoryArgs> = {
  title: 'Grid Map/Editor',
  component: LocalStoryEditor,
  parameters: { layout: 'fullscreen' },
  args: { twemojiBaseUrl: TWEMOJI_BASE_URL },
  render: (args) => (
    <div className="h-dvh">
      <LocalStoryEditor {...args} />
    </div>
  ),
};

export default meta;
type Story = StoryObj<StoryArgs>;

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

const sized = (width: number, height: number): Story => ({
  args: { map: sampleDungeon() },
  render: (args) => (
    <div style={{ width, height }}>
      <LocalStoryEditor {...args} />
    </div>
  ),
});

export const FloatingWindow = sized(718, 600);
export const NarrowPane = sized(378, 700);
export const SmallWindow = sized(300, 320);

export const Phone: Story = { ...sized(390, 620), decorators: TouchScreen.decorators };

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

const useEncodedSharedStore = (init: () => GridMap) => {
  const [store] = useState(() => {
    const inner = createLocalGridMapStore(init());
    const syncCodec = () => {
      const { map, history } = inner.getSnapshot();
      inner.replaceMap(decodeGridMap(encodeGridMap(map)), history);
    };
    return {
      ...inner,
      execute: (base: GridMap, command: Parameters<typeof applyCommand>[1]) => {
        const applied = inner.execute(base, command);
        if (applied != null) syncCodec();
        return applied;
      },
      resize: (...args: Parameters<typeof inner.resize>) => {
        inner.resize(...args);
        syncCodec();
      },
      appendLog: (...args: Parameters<typeof inner.appendLog>) => {
        inner.appendLog(...args);
        syncCodec();
      },
    };
  });
  return store;
};

const SyncedEditors = () => {
  const store = useEncodedSharedStore(sampleDungeon);
  const [editorHover, setEditorHover] = useState<Point | null>(null);
  const [viewerHover, setViewerHover] = useState<Point | null>(null);
  const [editorLaser, setEditorLaser] = useState<LaserStroke | null>(null);
  const [viewerLaser, setViewerLaser] = useState<LaserStroke | null>(null);
  return (
    <div className="grid h-screen grid-cols-2 gap-1">
      <GridMapEditor
        store={store}
        actor={{ id: 'editor', name: 'Editor' }}
        onHoverChange={setEditorHover}
        peers={peerAt(viewerHover, 'viewer', '#1d4ed8', 'Viewer')}
        laserColor="#b91c1c"
        onLaserChange={setEditorLaser}
        peerLasers={peerLaserFrom(viewerLaser, 'viewer', '#1d4ed8', 'Viewer')}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
      />
      <GridMapEditor
        store={store}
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
  const store = useEncodedSharedStore(sampleDungeonWithFog);
  return (
    <div className="grid h-screen grid-cols-2 gap-1">
      <GridMapEditor
        store={store}
        actor={{ id: 'gm', name: 'GM' }}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
      />
      <GridMapEditor
        store={store}
        actor={{ id: 'alice', name: 'Alice' }}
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

const watchtower = (): GridMap => {
  const base = createGridMap(15, 10);
  const changes = new ChangeSet(base);
  const put = (
    layer: LayerId,
    x: number,
    y: number,
    text: string,
    bg: string | null = null,
    badge = '',
  ) => changes.set(layer, x, y, { text, bg, fg: null, badge });
  const walls = [
    '╭━━━━┳━━━━╮',
    '┃    │    ┃',
    '┃         ┃',
    '┃    │    ┃',
    '┣── ─┻════┫',
    '┃         ┃',
    '┃         ┃',
    '┗━━━━ ━━━━┛',
  ];
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 15; x++) {
      const wall = walls[y - 1]?.[x - 1];
      const grass = (x + y) % 2 ? '#b7ce96' : '#b1c890';
      put('terrain', x, y, wall?.trim() ?? '', wall ? '#eadbbc' : x === 13 ? '#77bec6' : grass);
    }
  }
  put('object', 2, 2, '📦');
  put('object', 4, 3, '💰');
  put('object', 8, 2, '🔒\n宝箱 · The brass lock bears the seal of the old watch.');
  put('object', 6, 8, '🚪');
  put('creature', 3, 6, '🧙', null, 'A');
  put('creature', 5, 7, '🏹');
  put('creature', 9, 4, '👹', null, '2');
  put('creature', 9, 3, '👹', null, '1');
  put('creature', 11, 2, '🐺');
  for (const y of [1, 4, 7, 8]) put('object', 12, y, '🌲');
  for (const [x, y] of [
    [0, 2],
    [14, 5],
    [12, 9],
  ] as const)
    put('object', x, y, '🌳');
  for (const [x, y] of [
    [0, 7],
    [14, 1],
    [12, 5],
  ] as const)
    put('object', x, y, '🪨');
  const map = applyCommand(base, changes.toCommand('paint')!);
  const fog = { text: '', bg: '#8796ae', fg: null, badge: '' };
  return {
    ...map,
    layers: [
      ...map.layers,
      {
        ...emptyPresetLayer('overlay'),
        kind: 'mask',
        cells: { '10,1': fog, '10,2': fog, '11,1': fog, '11,2': fog },
      },
    ],
  };
};
export const Watchtower: Story = { args: { map: watchtower() } };

const foggedPieces = (): GridMap => {
  const map = watchtower();
  const fog = map.layers.at(-1)!;
  const piece = (text: string, badge = '') => ({ text, bg: null, fg: null, badge });
  return {
    ...map,
    layers: [
      ...map.layers.slice(0, -1),
      { ...fog, cells: { ...fog.cells, '10,1': { ...fog.cells['10,1']!, text: '?' } } },
      {
        ...emptyPresetLayer('overlay'),
        id: 'party',
        name: { kind: 'custom', text: 'Party' },
        cells: { '10,2': piece('🧙', 'A'), '11,2': piece('🏹') },
      },
      {
        ...emptyPresetLayer('overlay'),
        id: 'turn',
        name: { kind: 'custom', text: 'Turn' },
        cells: { '10,2': piece('', '1') },
      },
    ],
  };
};
export const PiecesOnFog: Story = { args: { map: foggedPieces() } };

const symbolModels = (grid: GridMap['grid'], badges = false): GridMap => {
  const map: GridMap = { ...createGridMap(11, 13), grid };
  const changes = new ChangeSet(map);
  const rows = [
    ['🌲', '🌳', '🪨', '📦', '🚪', '🪦', '💰', '🧱', '🔥'],
    ['树', '⚰️', '📚', '📜', '🛏️', '🌾', '🪟', '草', '🌫️'],
    ['🧱', '🚪', '🧱', '🧱', '🪜'],
    ['🏔️', '⛰️', '🕳️', '🪑', '🗝️', '💎', '🕯️', '🍄', '🍄‍🟫'],
    ['！', '？', '❗', '❓', '❕', '❔', '‼️', '⁉️', '🪧'],
    ['🌿', '🪵', '🛋️', '🛢️', '🍺', '🍷', '⛺', '⛩️'],
  ];
  const labels = ['1', '2', '12', 'A', '甲', '★', '🔥', '3', '4'];
  const put = (x: number, y: number, text: string, badge = '') =>
    changes.set('object', x, y, { text, bg: null, fg: null, badge });
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++)
      changes.set('terrain', x, y, {
        text: '',
        bg: (x + y) % 2 ? '#d9cdb0' : '#e0d6bd',
        fg: null,
        badge: '',
      });
  rows.forEach((row, y) =>
    row.forEach((text, x) => put(x + 1, y * 2 + 1, text, badges ? labels[x] : '')),
  );
  if (grid === 'square') {
    ['┏', '━', '🚪', '━', '┓'].forEach((text, x) => put(x + 6, 4, text));
    put(6, 5, '门');
    for (const x of [7, 8, 9]) put(x, 5, '🌫️');
    put(10, 5, '窗');
    ['┗', '━', '🪟', '━', '┛'].forEach((text, x) => put(x + 6, 6, text));
  }
  return applyCommand(map, changes.toCommand('paint')!);
};
export const SymbolModels: Story = { args: { map: symbolModels('square') } };
export const ModelBadges: Story = { args: { map: symbolModels('square', true) } };
export const HexSymbolModels: Story = { args: { map: symbolModels('hex') } };

const denseMap = (): GridMap => {
  const map = createGridMap(100, 100);
  const changes = new ChangeSet(map);
  for (let y = 0; y < 100; y++)
    for (let x = 0; x < 100; x++) {
      const piece = (x + y) % 7 === 0;
      changes.set(piece ? 'creature' : 'terrain', x, y, {
        text: piece ? '🐺' : '草',
        badge: '',
        fg: null,
        bg: (x + y) % 2 ? '#b7ce96' : '#b1c890',
      });
    }
  return applyCommand(map, changes.toCommand('paint')!);
};
export const DenseBoard: Story = { args: { map: denseMap(), readOnly: true } };

const courtyard = (): GridMap => {
  const map = createGridMap(11, 15);
  const layer = (
    id: string,
    text: string,
    icon: GridMap['layers'][number]['icon'],
  ): GridMap['layers'][number] => ({
    ...emptyPresetLayer('overlay'),
    id,
    name: { kind: 'custom', text },
    icon,
  });
  const base = {
    ...map,
    layers: [
      layer('yard', '院落', 'mountain'),
      layer('guard', '巡逻', 'users'),
      layer('turn', '本轮', 'flag'),
      { ...layer('draft', '伏兵', 'paw'), kind: 'draft' as const },
    ],
  };
  const changes = new ChangeSet(base);
  const put = (
    id: string,
    x: number,
    y: number,
    text: string,
    bg: string | null = null,
    badge = '',
  ) => changes.set(id, x, y, { text, bg, fg: null, badge });
  for (let y = 1; y < 14; y++) {
    for (let x = 1; x < 10; x++) {
      const path = x === 4 || y === 10;
      put('yard', x, y, '', path ? '#ead4a0' : (x + y) % 2 ? '#b4d29e' : '#c2dba9');
    }
  }
  for (const [x, y] of [
    [2, 3],
    [5, 7],
    [8, 5],
    [7, 12],
  ] as const)
    put('yard', x, y, '树', '#b4d29e');
  for (let x = 2; x <= 8; x++) put('yard', x, 1, x === 2 ? '┌' : x === 8 ? '┐' : '─', '#d4cabe');
  put('guard', 5, 7, '甲', null, '2');
  put('guard', 6, 4, '乙\n向北巡逻');
  put('guard', 7, 9, '丙');
  put('guard', 2, 8, '🐺');
  put('turn', 5, 7, '', null, '3');
  put('turn', 7, 9, '火', '#f9a78e');
  put('turn', 3, 11, '树');
  put('draft', 5, 7, '伏兵');
  return applyCommand(base, changes.toCommand('paint')!);
};

function LayerDemo() {
  const [store] = useState(() => createLocalGridMapStore(courtyard()));
  const { map } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [readOnly, setReadOnly] = useState(true);
  const layers = map.layers;
  const first = layers[0]!;
  const replace = (next: GridMap['layers']) => store.replaceMap({ ...map, layers: next });
  return (
    <div className="flex h-dvh flex-col">
      <div className="flex flex-wrap items-center gap-3 px-3 py-1 text-xs">
        <strong>Remote changes</strong>
        <label>
          <input
            type="checkbox"
            checked={readOnly}
            onChange={(e) => setReadOnly(e.target.checked)}
          />{' '}
          Read only
        </label>
        <button type="button" onClick={() => replace([...layers].reverse())}>
          Reverse order
        </button>
        <button
          type="button"
          onClick={() =>
            replace([{ ...first, name: { kind: 'custom', text: 'Renamed' } }, ...layers.slice(1)])
          }
        >
          Rename bottom
        </button>
        <button
          type="button"
          disabled={layers.length >= 20}
          onClick={() => replace([...layers, { ...first, id: crypto.randomUUID(), cells: {} }])}
        >
          Duplicate empty
        </button>
        <button
          type="button"
          disabled={layers.length <= 1}
          onClick={() => replace(layers.slice(1))}
        >
          Delete bottom
        </button>
        <button
          type="button"
          disabled={layers.length >= 20}
          onClick={() =>
            replace([
              first,
              {
                ...first,
                id: crypto.randomUUID(),
                kind: 'mask',
                icon: 'mask',
                name: { kind: 'custom', text: 'Fog' },
                cells: { '5,7': { text: '', bg: null, fg: null, badge: '' } },
              },
              ...layers.slice(1),
            ])
          }
        >
          Mask F8
        </button>
        <button type="button" onClick={() => store.replaceMap(courtyard())}>
          Restore
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <GridMapEditor store={store} readOnly={readOnly} twemojiBaseUrl={TWEMOJI_BASE_URL} />
      </div>
    </div>
  );
}
export const LayerStack: Story = { render: () => <LayerDemo /> };

const fogLayer: GridMap['layers'][number] = {
  ...emptyPresetLayer('overlay'),
  id: 'fog',
  name: { kind: 'custom', text: 'Fog' },
  kind: 'mask',
  icon: 'mask',
};

const STACK_LAYERS = [
  { id: 'bottom', mark: 'B', emoji: '🌊', bg: '#93c5fd', icon: 'mountain' },
  { id: 'middle', mark: 'M', emoji: '🌳', bg: '#86efac', icon: 'users' },
  { id: 'top', mark: 'T', emoji: '🔥', bg: '#fca5a5', icon: 'flag' },
] as const;

// One column for every combination of layers that has content in a cell.
const STACK_COLUMNS = [[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]] as const;

const STACK_ROWS = [
  'Background',
  'Text',
  'Text and background',
  'Text, badge and background',
  'Emoji',
  'Emoji over the background of the lowest layer',
  'Text and background under the fog',
] as const;

const layerStacking = (): GridMap => {
  const map = createGridMap(STACK_COLUMNS.length + 2, STACK_ROWS.length + 2);
  const fogRow = STACK_ROWS.length;
  const base: GridMap = {
    ...map,
    layers: [
      ...STACK_LAYERS.map(({ id, icon }) => ({
        ...emptyPresetLayer('overlay'),
        id,
        name: { kind: 'custom' as const, text: id[0]!.toUpperCase() + id.slice(1) },
        icon,
      })),
      fogLayer,
    ],
    defaultLayer: 'middle',
  };
  const changes = new ChangeSet(base);
  STACK_COLUMNS.forEach((column, i) => {
    const x = i + 1;
    for (const index of column) {
      const { id, mark, emoji, bg } = STACK_LAYERS[index]!;
      const put = (y: number, text: string, cellBg: string | null, badge = '') =>
        changes.set(id, x, y, { text, bg: cellBg, fg: null, badge });
      put(1, '', bg);
      put(2, mark, null);
      put(3, mark, bg);
      put(4, mark, bg, String(index + 1));
      put(5, emoji, null);
      if (index === column[0]) put(6, '', bg);
      else put(6, emoji, null);
      put(fogRow, mark, bg);
    }
    changes.set('fog', x, fogRow, { text: '', bg: '#475569', fg: null, badge: '' });
  });
  return applyCommand(base, changes.toCommand('paint')!);
};

const LAYER_SHIFT_MODES: readonly LayerShiftMode[] = ['off', 'editing', 'always'];

function LayerShiftDemo({ create, children }: { create: () => GridMap; children?: ReactNode }) {
  const [store, setStore] = useState(() => createLocalGridMapStore(create()));
  const [layerShift, setLayerShift] = useState<LayerShiftMode>('editing');
  const [readOnly, setReadOnly] = useState(false);
  const [revision, setRevision] = useState(0);
  return (
    <div className="flex h-dvh flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1 text-xs">
        <label>
          Layer shift{' '}
          <select
            value={layerShift}
            onChange={(e) => setLayerShift(e.target.value as LayerShiftMode)}
          >
            {LAYER_SHIFT_MODES.map((mode) => (
              <option key={mode}>{mode}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={readOnly}
            onChange={(e) => setReadOnly(e.target.checked)}
          />{' '}
          Read only
        </label>
        <button
          type="button"
          onClick={() => {
            setStore(createLocalGridMapStore(create()));
            setRevision(revision + 1);
          }}
        >
          Restore
        </button>
        {children}
      </div>
      <div className="min-h-0 flex-1">
        <GridMapEditor
          key={revision}
          store={store}
          readOnly={readOnly}
          twemojiBaseUrl={TWEMOJI_BASE_URL}
          layerShift={layerShift}
          onLayerShiftChange={setLayerShift}
        />
      </div>
    </div>
  );
}
export const LayerStacking: Story = {
  render: () => (
    <LayerShiftDemo create={layerStacking}>
      <span>
        Columns:{' '}
        {STACK_COLUMNS.map((column) => column.map((i) => STACK_LAYERS[i]!.mark).join('+')).join(
          ' · ',
        )}
      </span>
      <span>Rows: {STACK_ROWS.join(' · ')}</span>
    </LayerShiftDemo>
  ),
};

const hexTrail = (): GridMap => {
  const base = createGridMap(18, 12, 'hex');
  const map: GridMap = {
    ...base,
    layers: [...base.layers, emptyPresetLayer('effect'), fogLayer],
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
  const key = ({ x, y }: Point) => `${x},${y}`;

  for (let y = 0; y < 12; y++) for (let x = 0; x < 18; x++) put('terrain', x, y, '', '#d9f0c4');
  const river = line('hex', { x: 6, y: 0 }, { x: 11, y: 11 });
  for (const { x, y } of river) put('terrain', x, y, '', '#93c5fd');
  for (const [x, y] of [
    [1, 1],
    [2, 1],
    [1, 2],
    [2, 2],
    [3, 2],
    [2, 3],
    [12, 8],
    [13, 8],
    [12, 9],
    [13, 9],
    [14, 9],
    [13, 10],
  ] as const)
    put('terrain', x, y, '🌲', '#86efac');
  for (const [x, y] of [
    [14, 1],
    [15, 1],
    [15, 2],
  ] as const)
    put('terrain', x, y, '⛰️', '#d6b98c');

  const trail = [
    ...line('hex', { x: 0, y: 9 }, { x: 8, y: 6 }),
    ...line('hex', { x: 8, y: 6 }, { x: 17, y: 3 }),
  ];
  const water = new Set(river.map(key));
  for (const cell of trail) {
    if (water.has(key(cell))) put('object', cell.x, cell.y, '🌉', '#78350f');
    else put('object', cell.x, cell.y, '', '#e7c98f');
  }
  put('object', 3, 9, '🪧');
  put('object', 5, 5, '🔥');
  put('object', 13, 3, '🛖');

  const [first, second, third] = trail.slice(2, 5);
  put('creature', first!.x, first!.y, '🧙', null, 'A');
  put('creature', second!.x, second!.y, '🧝', null, 'B');
  put('creature', third!.x, third!.y, '🐴');
  put('creature', 12, 8, '🐺', null, '1');
  put('creature', 13, 9, '🐺', null, '2');
  put('creature', 11, 7, '🐺', null, '3');
  put('creature', 15, 2, '🐻');

  for (const [x, y] of [
    [11, 6],
    [12, 6],
    [11, 7],
    [12, 7],
    [13, 7],
    [11, 8],
    [12, 8],
  ] as const)
    put('effect', x, y, x === 12 && y === 7 ? '💥' : '', '#fca5a5');

  for (let y = 0; y < 6; y++) for (let x = 14; x < 18; x++) put('fog', x, y, '', '#475569');
  put('fog', 16, 2, '?', '#475569');

  return applyCommand(map, changes.toCommand('paint')!);
};
export const HexTrail: Story = { render: () => <LayerShiftDemo create={hexTrail} /> };

const TERRAIN_LEVEL_LAYERS = [
  { id: 'foothills', bg: '#9cba84' },
  { id: 'hills', bg: '#84a06e' },
  { id: 'highlands', bg: '#a89a80' },
  { id: 'summit', bg: '#cfc6b6' },
] as const;

// A digit n stacks the lowest n ground layers, r puts the summit straight on the plain and d is
// draft ground.
const TERRAIN_LEVELS = [
  '..................',
  '.1111111..........',
  '.1222221.....dd...',
  '.1233321.....dd...',
  '.1234321..........',
  '.1233321......111.',
  '.1222.21......111.',
  '.111..11......111.',
  '...rrr44rrr.......',
  '......44..........',
  '..................',
] as const;

const TERRAIN_LEVEL_CASES = [
  'Four ground layers stacked into a mountain',
  'A wall and a facing on raised ground',
  'A pit in its slope',
  'The summit layer at two heights side by side',
  'An effect zone over the slope',
  'A hill under the fog',
  'Draft ground',
] as const;

const terrainLevels = (): GridMap => {
  const base = createGridMap(TERRAIN_LEVELS[0].length, TERRAIN_LEVELS.length);
  const [terrain, object, creature] = base.layers;
  const layer = (
    id: string,
    icon: GridMap['layers'][number]['icon'],
    kind: GridMap['layers'][number]['kind'] = 'normal',
  ): GridMap['layers'][number] => ({
    ...emptyPresetLayer('overlay'),
    id,
    name: { kind: 'custom', text: id[0]!.toUpperCase() + id.slice(1) },
    kind,
    icon,
  });
  const map: GridMap = {
    ...base,
    layers: [
      terrain!,
      ...TERRAIN_LEVEL_LAYERS.map(({ id }) => layer(id, 'mountain')),
      object!,
      creature!,
      emptyPresetLayer('effect'),
      layer('draft', 'paw', 'draft'),
      fogLayer,
    ],
  };
  const changes = new ChangeSet(map);
  const put = (layer: LayerId, x: number, y: number, text: string, bg: string | null = null) =>
    changes.set(layer, x, y, { text, bg, fg: null, badge: '' });

  TERRAIN_LEVELS.forEach((row, y) => {
    [...row].forEach((mark, x) => {
      put('terrain', x, y, '', (x + y) % 2 ? '#c9dfae' : '#c3d9a6');
      const stacked = mark === 'r' ? TERRAIN_LEVEL_LAYERS.slice(-1) : TERRAIN_LEVEL_LAYERS;
      const depth = mark === 'r' ? 1 : Number(mark) || 0;
      for (const { id, bg } of stacked.slice(0, depth)) put(id, x, y, '', bg);
      if (mark === 'd') put('draft', x, y, '', '#e7c98f');
    });
  });

  put('object', 1, 1, '🌲');
  put('object', 6, 7, '🌲');
  put('object', 4, 4, '🚩');
  put('object', 10, 8, '🪨');
  for (const [x, text] of [
    [1, '╶'],
    [2, '─'],
    [3, '╴'],
  ] as const)
    put('object', x, 7, text);
  put('creature', 3, 3, '🧙 [→]');
  put('creature', 4, 8, '🐺');
  put('creature', 7, 9, '🐺');
  put('creature', 9, 4, '🧝');
  put('creature', 15, 6, '🐻');
  put('draft', 13, 2, '🐍');
  for (const [x, y] of [
    [5, 2],
    [6, 2],
    [5, 3],
    [6, 3],
    [6, 4],
  ] as const)
    put('effect', x, y, '', '#fca5a5');
  for (let y = 5; y < 10; y++) for (let x = 13; x < 18; x++) put('fog', x, y, '', '#475569');

  return applyCommand(map, changes.toCommand('paint')!);
};
export const TerrainLevels: Story = {
  render: () => (
    <LayerShiftDemo create={terrainLevels}>
      <span>Cases: {TERRAIN_LEVEL_CASES.join(' · ')}</span>
    </LayerShiftDemo>
  ),
};

const manySheets = (): GridMap => {
  const map = denseMap();
  return {
    ...map,
    layers: Array.from({ length: 20 }, (_, i) => ({
      ...emptyPresetLayer('overlay'),
      id: 'sheet-' + i,
      name: { kind: 'custom' as const, text: 'Level ' + (i + 1) },
      cells: Object.fromEntries(
        Object.entries(map.layers[i % 2 === 0 ? 0 : 2]!.cells).filter(
          (_, j) => j % 10 === Math.floor(i / 2),
        ),
      ),
    })),
  };
};
export const TwentyLayers: Story = { args: { map: manySheets(), readOnly: true } };

export const Sandbox: Story = {
  render: function SandboxEditor(args) {
    const intl = useIntl();
    const map = useMemo(() => riverCrossing(intl), [intl]);
    return (
      <div className="h-dvh">
        <LocalStoryEditor {...args} map={map} initialLayer="creature" />
      </div>
    );
  },
};
