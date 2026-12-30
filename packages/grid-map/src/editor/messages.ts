import { type IntlShape, defineMessages, type MessageDescriptor } from 'react-intl';
import { type CommandKind } from '../command';
import { type LayerIcon, type LayerName, type PresetLayer } from '../model';
import { type PresetColor, type SymbolGroupId } from '../presets';
import { type Tool } from './state';

export const toolMessages = defineMessages({
  brush: { defaultMessage: 'Brush' },
  text: { defaultMessage: 'Text' },
  eraser: { defaultMessage: 'Eraser' },
  select: { defaultMessage: 'Select' },
  move: { defaultMessage: 'Move' },
  picker: { defaultMessage: 'Eyedropper' },
  pan: { defaultMessage: 'Pan' },
  laser: { defaultMessage: 'Laser' },
}) satisfies Record<Tool, MessageDescriptor>;

const toolDescriptionMessages = defineMessages({
  brush: { defaultMessage: 'Paint background or text color on cells.' },
  text: { defaultMessage: 'Place text, symbols, badges, or auto walls.' },
  eraser: { defaultMessage: 'Clear cells on the current layer.' },
  select: { defaultMessage: 'Select cells to move, copy, fill, or clear.' },
  picker: { defaultMessage: 'Pick color, text, and layer from a cell.' },
  pan: { defaultMessage: 'Drag to move the view.' },
  laser: { defaultMessage: 'Draw temporary pointers or measure distance and area.' },
}) satisfies Record<Exclude<Tool, 'move'>, MessageDescriptor>;

export const formatToolDescription = (
  intl: IntlShape,
  tool: Tool,
  mod: string,
  alt: string,
): string =>
  tool === 'move'
    ? intl.formatMessage(
        { defaultMessage: 'Drag cells or the selection. Hold {mod} to copy, {alt} to set facing.' },
        { mod, alt },
      )
    : intl.formatMessage(toolDescriptionMessages[tool]);

export const layerMessages = defineMessages({
  terrain: { defaultMessage: 'Terrain' },
  object: { defaultMessage: 'Objects' },
  effect: { defaultMessage: 'Effects' },
  creature: { defaultMessage: 'Creatures' },
  overlay: { defaultMessage: 'Overlay' },
}) satisfies Record<PresetLayer, MessageDescriptor>;

export const formatLayerName = (intl: IntlShape, name: LayerName): string =>
  name.kind === 'preset' ? intl.formatMessage(layerMessages[name.preset]) : name.text;

export const formatLaserDistance = (intl: IntlShape, count: number): string =>
  intl.formatMessage(
    { defaultMessage: '{count, plural, one {# cell} other {# cells}}' },
    { count },
  );

export const commandMessages = defineMessages({
  paint: { defaultMessage: 'Paint' },
  text: { defaultMessage: 'Place Text' },
  facing: { defaultMessage: 'Set Facing' },
  erase: { defaultMessage: 'Erase' },
  fill: { defaultMessage: 'Fill Selection' },
  clear: { defaultMessage: 'Clear Selection' },
  move: { defaultMessage: 'Move', description: 'Map edit, as in "Undo Move"' },
  copy: { defaultMessage: 'Copy', description: 'Map edit, as in "Undo Copy"' },
  addLayer: { defaultMessage: 'Add Layer' },
  removeLayer: { defaultMessage: 'Delete Layer' },
  updateLayer: { defaultMessage: 'Update Layer' },
  moveLayer: { defaultMessage: 'Reorder Layer' },
  setDefaultLayer: { defaultMessage: 'Set Default Layer' },
}) satisfies Record<CommandKind, MessageDescriptor>;

export const colorNameMessages = defineMessages({
  charcoal: { defaultMessage: 'Charcoal' },
  gray: { defaultMessage: 'Gray' },
  lightGray: { defaultMessage: 'Light gray' },
  brown: { defaultMessage: 'Brown' },
  sand: { defaultMessage: 'Sand' },
  darkGreen: { defaultMessage: 'Dark green' },
  lightGreen: { defaultMessage: 'Light green' },
  blue: { defaultMessage: 'Blue' },
  lightBlue: { defaultMessage: 'Light blue' },
  red: { defaultMessage: 'Red' },
  lightRed: { defaultMessage: 'Light red' },
  orange: { defaultMessage: 'Orange' },
  yellow: { defaultMessage: 'Yellow' },
  purple: { defaultMessage: 'Purple' },
  lightPurple: { defaultMessage: 'Light purple' },
  white: { defaultMessage: 'White' },
}) satisfies Record<PresetColor['name'], MessageDescriptor>;

export const colorUseMessages = defineMessages({
  charcoal: { defaultMessage: 'Text, walls' },
  gray: { defaultMessage: 'Stone, concrete, paved roads' },
  lightGray: { defaultMessage: 'Tiles, indoor floors' },
  brown: { defaultMessage: 'Doors, furniture, wood' },
  sand: { defaultMessage: 'Sand, dirt roads, wooden floors' },
  darkGreen: { defaultMessage: 'Forests, bushes' },
  lightGreen: { defaultMessage: 'Grass' },
  blue: { defaultMessage: 'Deep water, allies' },
  lightBlue: { defaultMessage: 'Shallow water, ice, glass' },
  red: { defaultMessage: 'Enemies, danger' },
  lightRed: { defaultMessage: 'Danger zones' },
  orange: { defaultMessage: 'Fire, explosions' },
  yellow: { defaultMessage: 'Light, important items' },
  purple: { defaultMessage: 'Magic, anomalies' },
  lightPurple: { defaultMessage: 'Areas of effect' },
  white: { defaultMessage: 'Snow, text on dark colors' },
}) satisfies Record<PresetColor['name'], MessageDescriptor>;

export const symbolGroupMessages = defineMessages({
  line: { defaultMessage: 'Lines' },
  terrain: { defaultMessage: 'Terrain' },
  object: { defaultMessage: 'Objects' },
  effect: { defaultMessage: 'Effects' },
  creature: { defaultMessage: 'Creatures' },
  marker: { defaultMessage: 'Markers' },
}) satisfies Record<SymbolGroupId, MessageDescriptor>;

export const helpMessages = defineMessages({
  open: { defaultMessage: 'Shortcuts and gestures' },
  view: { defaultMessage: 'View' },
  editing: { defaultMessage: 'Editing' },
  selection: { defaultMessage: 'Selection' },
  painting: { defaultMessage: 'Painting' },
  space: { defaultMessage: 'Space', description: 'The space bar key' },
  drag: { defaultMessage: 'Drag' },
  rightDrag: { defaultMessage: 'Right-drag', description: 'Drag with the right mouse button' },
  middleDrag: { defaultMessage: 'Middle-drag', description: 'Drag with the middle mouse button' },
  scroll: { defaultMessage: 'Scroll' },
  doubleClick: { defaultMessage: 'Double-click' },
  tripleClick: { defaultMessage: 'Triple-click' },
  twoFingerDrag: { defaultMessage: 'Two-finger drag' },
  pinch: { defaultMessage: 'Pinch' },
  pan: { defaultMessage: 'Pan' },
  drawLaser: { defaultMessage: 'Draw a temporary line or ping' },
  panSideways: { defaultMessage: 'Pan sideways' },
  panUnselected: { defaultMessage: 'Pan when nothing is selected' },
  zoom: { defaultMessage: 'Zoom' },
  useTool: { defaultMessage: 'Use the current tool' },
  selectAll: { defaultMessage: 'Select all' },
  clearSelection: { defaultMessage: 'Clear the selected cells' },
  editText: { defaultMessage: 'Edit text' },
  switchLayer: { defaultMessage: 'Previous or next layer' },
  selectContiguous: { defaultMessage: 'Select connected similar cells' },
  selectAllSimilar: { defaultMessage: 'Select all similar cells on the layer' },
  nudge: { defaultMessage: 'Nudge the selection' },
  nudgeCopy: { defaultMessage: 'Nudge a copy of the selection' },
  moveCopy: { defaultMessage: 'Copy with the move tool' },
  moveFacing: { defaultMessage: 'Set or clear facing with the move tool' },
  pickColor: { defaultMessage: 'Pick a palette color. Press again for the one below it.' },
  pickOtherColor: { defaultMessage: 'Pick it for the other color' },
  paintOther: { defaultMessage: 'Paint the other color with the brush' },
  brushSize: { defaultMessage: 'Brush size' },
});

export const optionMessages = defineMessages({
  paintTarget: { defaultMessage: 'Paint' },
  targetBg: { defaultMessage: 'Background' },
  targetFg: { defaultMessage: 'Text color' },
  targetBgTip: { defaultMessage: 'Paint cell backgrounds.' },
  targetFgTip: { defaultMessage: 'Paint the color of text and symbols in cells.' },
  paletteBgTip: { defaultMessage: 'Pick the background color for cells.' },
  paletteFgTip: { defaultMessage: 'Pick the color for text, symbols, and walls.' },
  targetBgShort: {
    defaultMessage: 'Back',
    description: 'Short for the background color, on a button next to its swatch',
  },
  targetFgShort: {
    defaultMessage: 'Text',
    description: 'Short for the text color, on a button next to its swatch',
  },
  selectionMode: { defaultMessage: 'Selection mode' },
  modeReplace: { defaultMessage: 'Replace' },
  modeAdd: { defaultMessage: 'Add' },
  modeSubtract: { defaultMessage: 'Subtract' },
  modeXor: { defaultMessage: 'Toggle' },
  moveLayerMode: { defaultMessage: 'Layers' },
  moveLayerAuto: { defaultMessage: 'Auto', description: 'Move tool layer mode' },
  moveLayerCurrent: { defaultMessage: 'Current', description: 'Move tool layer mode' },
  moveLayerAll: { defaultMessage: 'All', description: 'Move tool layer mode' },
  moveLayerAutoTip: {
    defaultMessage: 'Grab from the uppermost visible layer under the pointer and switch to it.',
  },
  moveLayerCurrentTip: {
    defaultMessage: 'Move only cells on the current layer.',
  },
  moveLayerAllTip: {
    defaultMessage: 'Move cells across all visible layers together.',
  },
  setFacing: { defaultMessage: 'Set facing' },
});

export const wallMessages = defineMessages({
  textMode: { defaultMessage: 'Text tool mode' },
  wall: { defaultMessage: 'Auto Wall' },
  wallTip: { defaultMessage: 'Drag across cells to draw or remove connected walls.' },
  style: { defaultMessage: 'Wall style' },
  light: { defaultMessage: 'Thin' },
  heavy: { defaultMessage: 'Thick' },
  double: { defaultMessage: 'Double' },
  rounded: { defaultMessage: 'Rounded' },
  operation: { defaultMessage: 'Wall action' },
  draw: { defaultMessage: 'Draw' },
  remove: { defaultMessage: 'Remove' },
  lockDirection: { defaultMessage: 'Lock wall direction' },
});

export const laserMessages = defineMessages({
  mode: { defaultMessage: 'Laser mode' },
  freehand: { defaultMessage: 'Freehand' },
  ruler: { defaultMessage: 'Ruler' },
  cone: { defaultMessage: 'Cone' },
  circle: { defaultMessage: 'Circle' },
  angle: { defaultMessage: 'Cone angle' },
});

export const selectionActionMessages = defineMessages({
  group: { defaultMessage: 'Selection actions' },
  duplicate: { defaultMessage: 'Duplicate' },
  fill: { defaultMessage: 'Fill' },
  moveToLayer: { defaultMessage: 'Move to layer' },
  clear: { defaultMessage: 'Clear' },
  deselect: { defaultMessage: 'Deselect' },
});

export const uiMessages = defineMessages({
  undo: { defaultMessage: 'Undo' },
  redo: { defaultMessage: 'Redo' },
  zoomIn: { defaultMessage: 'Zoom In' },
  zoomOut: { defaultMessage: 'Zoom Out' },
  fitView: { defaultMessage: 'Fit to View' },
  showCoordinates: { defaultMessage: 'Show coordinates' },
  hideCoordinates: { defaultMessage: 'Hide coordinates' },
  layer: { defaultMessage: 'Layer' },
  showAllLayers: { defaultMessage: 'Show all' },
  palette: { defaultMessage: 'Colors' },
  customColor: { defaultMessage: 'Custom color' },
  brushSize: { defaultMessage: 'Brush size' },
  brushShape: { defaultMessage: 'Brush shape' },
  squareBrush: { defaultMessage: 'Square brush' },
  hexBrush: { defaultMessage: 'Hexagonal brush' },
  circleBrush: { defaultMessage: 'Circular brush' },
  brushSizeShort: { defaultMessage: 'Size' },
  smallerBrush: { defaultMessage: 'Smaller brush' },
  largerBrush: { defaultMessage: 'Larger brush' },
  textInput: { defaultMessage: 'Text or symbol' },
  textPlaceholder: { defaultMessage: 'G / 🌲 Forest…' },
  textPlaceholderLine1: { defaultMessage: '🌲 Forest' },
  textPlaceholderLine2: { defaultMessage: 'Difficult terrain…' },
  clearText: { defaultMessage: 'Clear text' },
  save: { defaultMessage: 'Save' },
  cancel: { defaultMessage: 'Cancel' },
  close: { defaultMessage: 'Close' },
  badge: { defaultMessage: 'Badge' },
  incrementBadge: { defaultMessage: 'Next badge' },
  incrementBadgeTip: { defaultMessage: 'Advance the badge by one (1 → 2, A → B).' },
  chooseSymbol: { defaultMessage: 'Choose symbol' },
  chooseFacing: { defaultMessage: 'Choose facing' },
  clearFacing: { defaultMessage: 'Clear facing' },
  keepOpen: { defaultMessage: 'Keep open' },
  keepOpenTip: { defaultMessage: 'Choose and place one after another.' },
  chooseBadgeSymbol: { defaultMessage: 'Choose symbol for the badge' },
  recentSymbols: { defaultMessage: 'Recent' },
  showPanel: { defaultMessage: 'Show panel' },
  hidePanel: { defaultMessage: 'Hide panel' },
  moveCancelled: {
    defaultMessage: 'Someone else changed what you were moving, so the move was cancelled.',
  },
});

export const formatMultilineTextPlaceholder = (intl: IntlShape): string =>
  `${intl.formatMessage(uiMessages.textPlaceholderLine1)}\n${intl.formatMessage(uiMessages.textPlaceholderLine2)}`;

export const layerShiftMessages = defineMessages({
  title: {
    defaultMessage: 'Layer shift',
    description: 'Setting for sliding map layers other than the active one aside',
  },
  off: { defaultMessage: 'Off', description: 'Layer shift setting' },
  offDescription: { defaultMessage: 'Layers stay in place.' },
  editing: { defaultMessage: 'While editing', description: 'Layer shift setting' },
  editingDescription: {
    defaultMessage: 'Shift other layers while editing or switching layers.',
  },
  always: { defaultMessage: 'Always', description: 'Layer shift setting' },
  alwaysDescription: { defaultMessage: 'Keep other layers shifted.' },
});

export const resizeMessages = defineMessages({
  title: { defaultMessage: 'Resize map' },
  width: { defaultMessage: 'Width' },
  height: { defaultMessage: 'Height' },
  anchor: { defaultMessage: 'Anchor' },
  anchorTopLeft: { defaultMessage: 'Top left' },
  anchorTop: { defaultMessage: 'Top' },
  anchorTopRight: { defaultMessage: 'Top right' },
  anchorLeft: { defaultMessage: 'Left' },
  anchorCenter: { defaultMessage: 'Center' },
  anchorRight: { defaultMessage: 'Right' },
  anchorBottomLeft: { defaultMessage: 'Bottom left' },
  anchorBottom: { defaultMessage: 'Bottom' },
  anchorBottomRight: { defaultMessage: 'Bottom right' },
  apply: { defaultMessage: 'Apply' },
});

export const gmModeMessages = defineMessages({
  toggle: { defaultMessage: 'GM mode' },
  enableTip: {
    defaultMessage: 'Show draft layers, see through masks, and manage layers. Recorded in map log.',
  },
  disableTip: {
    defaultMessage: 'Return to player view to preview what players see.',
  },
  confirmTitle: { defaultMessage: 'Enable GM mode?' },
  confirmDescription: {
    defaultMessage:
      'GM mode reveals draft layers and content beneath masks, unlocks layer management, and records an entry in the map log.',
  },
  confirm: { defaultMessage: 'Enable GM mode' },
  cancel: { defaultMessage: 'Cancel' },
});

export const layerManageMessages = defineMessages({
  addLayer: { defaultMessage: 'New layer' },
  create: { defaultMessage: 'Create' },
  cancel: { defaultMessage: 'Cancel' },
  fillMapWithFog: { defaultMessage: 'Fill map with fog' },
  settings: { defaultMessage: 'Layer settings' },
  name: { defaultMessage: 'Name' },
  description: { defaultMessage: 'Description' },
  descriptionPlaceholder: { defaultMessage: 'Optional note about this layer' },
  kind: { defaultMessage: 'Type' },
  kindNormal: { defaultMessage: 'Normal' },
  kindDraft: { defaultMessage: 'Draft' },
  kindMask: { defaultMessage: 'Mask' },
  kindNormalHint: { defaultMessage: 'Visible to everyone.' },
  kindDraftHint: { defaultMessage: 'Hidden from players until switched to Normal.' },
  kindMaskHint: { defaultMessage: 'Covers layers below it; players can erase cells to reveal.' },
  kindDraftDisabled: { defaultMessage: 'At least one non-draft layer is required.' },
  maskLayerTitle: { defaultMessage: 'Mask layer' },
  maskLockedVisibility: {
    defaultMessage: 'Covers layers below it. GM mode sees through it.',
  },
  icon: { defaultMessage: 'Icon' },
  moveUp: { defaultMessage: 'Move up' },
  moveDown: { defaultMessage: 'Move down' },
  deleteLayer: { defaultMessage: 'Delete' },
  emptyLayer: { defaultMessage: 'Empty layer' },
  defaultLayer: { defaultMessage: 'Default layer' },
  defaultLayerHint: { defaultMessage: 'Everyone starts on this layer when opening the map.' },
  defaultLayerMaskHint: { defaultMessage: 'A mask layer cannot be the default layer.' },
  defaultLayerDraftHint: {
    defaultMessage: 'Players cannot see a draft layer, so they start on the bottom layer.',
  },
  maxLayersReached: { defaultMessage: 'Maximum number of layers reached.' },
});

export const layerIconMessages = defineMessages({
  layers: { defaultMessage: 'Layers' },
  mountain: { defaultMessage: 'Terrain' },
  wall: { defaultMessage: 'Structure' },
  package: { defaultMessage: 'Objects' },
  sparkles: { defaultMessage: 'Effects' },
  paw: { defaultMessage: 'Creatures' },
  users: { defaultMessage: 'Characters' },
  flag: { defaultMessage: 'Markers' },
  cloud: { defaultMessage: 'Fog' },
  mask: { defaultMessage: 'Mask' },
  scroll: { defaultMessage: 'Notes' },
  key: { defaultMessage: 'Clues' },
  alert: { defaultMessage: 'Hazards' },
  sun: { defaultMessage: 'Light', description: 'Layer icon for lighting or sun' },
}) satisfies Record<LayerIcon, MessageDescriptor>;

export const logMessages = defineMessages({
  title: { defaultMessage: 'Map log' },
  empty: { defaultMessage: 'No log entries yet.' },
  enabledGmMode: { defaultMessage: 'enabled GM mode' },
  muteSection: { defaultMessage: 'Mute:' },
  showOwn: { defaultMessage: 'Show mine' },
});

export const noteMessages = defineMessages({
  notes: { defaultMessage: 'Notes' },
  editNote: { defaultMessage: 'Edit text' },
  targetCells: { defaultMessage: 'Cells to update' },
  allCells: { defaultMessage: 'All' },
  collapse: { defaultMessage: 'Collapse' },
  staleNote: { defaultMessage: 'This note changed on the map and can no longer be saved.' },
});
