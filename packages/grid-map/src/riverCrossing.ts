import { ChangeSet, applyCommand } from './command';
import { type Facing } from './facing';
import { type GridMap, type Layer, createGridMap } from './model';
import { setCellFacing } from './text';

const ground = {
  '.': '#b9d29f', // grass
  '+': '#96bb89', // woodland
  ':': '#e7cf9e', // road
  ',': '#d6c59b', // riverbank
  '~': '#70accc', // river
  '=': '#a0cfda', // shallows
  '#': '#be8c59', // planks
  _: '#dfbb89', // floor
};

// The river bends around the tollhouse. The ferry is moored below the bridge.
const terrain = [
  '+++.,~~~~,...+++++',
  '++++.,===,..++..++',
  '++....,~~~________',
  '+.....,~~~________',
  '...+.,~~~~________',
  '..++.,~~~~________',
  '::....,~~~,:::::..',
  '::::::#####:::::::',
  '..::::#####:::::::',
  '....::,~~~~,.::...',
  '++...,~~~~,..:..++',
  '+++..,~~~####:..++',
  '++..,~~~~,...+++++',
  '+...,~~~,....+++++',
] as const;

interface SceneIntl {
  formatMessage(message: { defaultMessage: string; description?: string }): string;
}

export const riverCrossing = (intl: SceneIntl): GridMap => {
  const base = createGridMap(terrain[0].length, terrain.length);
  const [terrainLayer, objects, creatures] = base.layers;
  const extra = (
    id: string,
    kind: Layer['kind'],
    name: Layer['name'],
    icon: Layer['icon'],
  ): Layer => ({ id, kind, name, icon, description: '', cells: {} });
  const map = {
    ...base,
    layers: [
      terrainLayer!,
      extra(
        'hill',
        'normal',
        { kind: 'custom', text: intl.formatMessage({ defaultMessage: 'Hill' }) },
        'mountain',
      ),
      objects!,
      extra('effect', 'normal', { kind: 'preset', preset: 'effect' }, null),
      creatures!,
      extra(
        'fog',
        'mask',
        { kind: 'custom', text: intl.formatMessage({ defaultMessage: 'Unexplored' }) },
        'cloud',
      ),
      extra(
        'secrets',
        'draft',
        { kind: 'custom', text: intl.formatMessage({ defaultMessage: 'GM notes' }) },
        'scroll',
      ),
    ],
  };
  const changes = new ChangeSet(map);
  const place = (
    x: number,
    y: number,
    text: string,
    layer = 'object',
    badge = '',
    fg: string | null = null,
  ) => changes.set(layer, x, y, { text, badge, fg, bg: null });
  const face = (x: number, y: number, facing: Facing, layer = 'creature') => {
    const cell = changes.get(layer, x, y)!;
    changes.set(layer, x, y, { ...cell, text: setCellFacing(cell.text, facing, map.grid) });
  };
  terrain.forEach((row, y) => {
    Array.from(row).forEach((tile, x) => {
      changes.set('terrain', x, y, {
        text: '',
        badge: '',
        fg: null,
        bg: ground[tile as keyof typeof ground],
      });
    });
  });

  // The lookout keeps to the wooded hill above the west bank.
  // prettier-ignore
  const hillRows = [[0, 4], [0, 4], [0, 3], [0, 3], [0, 2]] as const;
  hillRows.forEach(([from, to], y) => {
    for (let x = from; x <= to; x++) {
      changes.set('hill', x, y, { text: '', badge: '', fg: null, bg: '#8fae7c' });
    }
  });

  // prettier-ignore
  for (const [symbol, points] of [
    ['🌲', [[0, 0], [1, 1], [3, 1], [0, 3], [2, 5], [1, 11], [2, 12], [14, 0], [16, 1], [17, 10], [15, 12]]],
    ['🌳', [[3, 4], [0, 10], [16, 12]]],
    ['🪨', [[5, 1], [5, 5], [4, 11], [10, 9], [13, 13]]],
    ['📦', [[11, 6], [14, 8], [15, 8], [16, 3]]],
    ['🍄', [[1, 2], [3, 12], [16, 11]]],
    ['🪑', [[11, 3]]], ['🕯️', [[13, 3]]], ['💰', [[15, 3]]], ['⚓', [[11, 11]]],
  ] as const) {
    for (const [x, y] of points) place(x, y, symbol);
  }

  // Both doors face the road. Only the smaller room is masked.
  ['┌───┬──┐', '│   │  │', '│   │  │', '└╴ ╶┴╴ ╵'].forEach((row, y) => {
    Array.from(row).forEach((glyph, x) => {
      if (glyph !== ' ') place(x + 10, y + 2, glyph, 'object', '', '#593c2c');
    });
  });
  place(12, 5, '🚪');
  place(
    16,
    5,
    '🚪 ' +
      intl.formatMessage({
        defaultMessage:
          'Padlocked outside. Muffled kicking and angry yelling about “unlicensed tolls.”',
      }),
  );
  for (const x of [15, 16]) {
    for (const y of [3, 4]) {
      changes.set('fog', x, y, { text: '', badge: '', fg: null, bg: '#64748b' });
    }
  }
  place(
    5,
    9,
    '🪧 ' +
      intl.formatMessage({
        defaultMessage:
          '“Toll: 2 coppers” crossed out in charcoal; underneath: “5 gold. Wizards double.”',
      }),
  );
  place(
    8,
    11,
    '🛶 ' +
      intl.formatMessage({
        defaultMessage: 'Leaks a bit, seats three. Mooring rope is knotted solid.',
      }),
  );
  place(
    8,
    7,
    '🔥 ' +
      intl.formatMessage({
        defaultMessage:
          'Flames have caught the tarred planks. The middle won’t hold past two rounds.',
      }),
    'effect',
  );
  place(9, 7, '🔥', 'effect');

  place(3, 7, '🧙', 'creature');
  place(4, 8, '🛡️', 'creature');
  const thug = intl.formatMessage({
    defaultMessage: 'Thug',
    description: 'Bandit token, at most four characters',
  });
  place(11, 7, thug, 'creature', '1', '#922c24');
  place(13, 4, thug, 'creature', '2', '#922c24');
  place(
    13,
    9,
    intl.formatMessage({ defaultMessage: 'Boss' }) +
      ' ' +
      intl.formatMessage({
        defaultMessage:
          'Oversized toll cap slipping down, iron key on her belt. Yelling at #1 for burning their livelihood.',
      }),
    'creature',
    '',
    '#922c24',
  );
  place(
    15,
    4,
    '🪢 ' +
      intl.formatMessage({
        defaultMessage:
          'The real tollkeeper, tied beside his cashbox. Still clutching his receipt book.',
      }),
    'creature',
  );
  place(
    7,
    1,
    intl.formatMessage({ defaultMessage: 'Ford' }) +
      ' ' +
      intl.formatMessage({
        defaultMessage: 'Knee-deep. Locals wade here to dodge the toll.',
      }),
    'secrets',
    '',
    '#422270',
  );
  place(
    2,
    2,
    thug +
      ' ' +
      intl.formatMessage({
        defaultMessage: 'On lookout. Debating whether the mushroom next to him is edible.',
      }),
    'secrets',
    '3',
    '#922c24',
  );

  // The bandits watch the burning bridge. The sign greets travelers from the west.
  face(11, 7, 'W');
  face(13, 9, 'NW');
  face(13, 4, 'S');
  face(2, 2, 'W', 'secrets');
  face(11, 3, 'E', 'object');
  face(5, 9, 'W', 'object');

  return applyCommand(map, changes.toCommand('paint')!);
};
