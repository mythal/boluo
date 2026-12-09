import { defineMessages, type MessageDescriptor } from 'react-intl';
import { type CommandKind } from '../command';
import { type LayerId } from '../model';
import { type EmojiGroupId } from '../presets';
import { type Tool } from './state';

export const toolMessages = defineMessages({
  brush: { defaultMessage: 'Brush' },
  text: { defaultMessage: 'Text' },
  eraser: { defaultMessage: 'Eraser' },
  select: { defaultMessage: 'Select' },
  move: { defaultMessage: 'Move' },
  picker: { defaultMessage: 'Eyedropper' },
  pan: { defaultMessage: 'Pan' },
}) satisfies Record<Tool, MessageDescriptor>;

export const layerMessages = defineMessages({
  terrain: { defaultMessage: 'Terrain' },
  object: { defaultMessage: 'Objects' },
  effect: { defaultMessage: 'Effects' },
  creature: { defaultMessage: 'Creatures' },
  overlay: { defaultMessage: 'Overlay' },
}) satisfies Record<LayerId, MessageDescriptor>;

export const commandMessages = defineMessages({
  paint: { defaultMessage: 'Paint' },
  text: { defaultMessage: 'Place Text' },
  erase: { defaultMessage: 'Erase' },
  fill: { defaultMessage: 'Fill Selection' },
  clear: { defaultMessage: 'Clear Selection' },
  move: { defaultMessage: 'Move Selection' },
  copy: { defaultMessage: 'Copy Selection' },
}) satisfies Record<CommandKind, MessageDescriptor>;

export const emojiGroupMessages = defineMessages({
  terrain: { defaultMessage: 'Terrain' },
  object: { defaultMessage: 'Objects' },
  effect: { defaultMessage: 'Effects' },
  creature: { defaultMessage: 'Creatures' },
  marker: { defaultMessage: 'Markers' },
}) satisfies Record<EmojiGroupId, MessageDescriptor>;

/** Status bar hints. They follow the tool, its options, and held modifier keys. */
export const hintMessages = defineMessages({
  brushBg: { defaultMessage: 'Drag to paint the background color.' },
  brushFg: { defaultMessage: 'Drag to paint the text color.' },
  brushTip: { defaultMessage: 'Hold Shift to paint the other color.' },
  text: {
    defaultMessage:
      'Click to place the text. End it with ++ to number each placement, e.g. Goblin++.',
  },
  eraserLayer: { defaultMessage: 'Drag to erase the current layer.' },
  eraserAll: { defaultMessage: 'Drag to erase all layers.' },
  eraserTip: { defaultMessage: 'Hold Shift to switch between the current layer and all layers.' },
  select: {
    defaultMessage:
      'Drag to select. Double-click selects similar connected cells, triple-click all similar cells. Drag inside the selection to move it.',
  },
  selectTip: {
    defaultMessage: 'Ctrl adds, Shift subtracts, both toggle. Ctrl-drag inside copies.',
  },
  selectAdd: { defaultMessage: 'Drag to add to the selection.' },
  selectSubtract: { defaultMessage: 'Drag to remove from the selection.' },
  selectXor: { defaultMessage: 'Drag to toggle cells in the selection.' },
  move: { defaultMessage: 'Drag to move the selection on the current layer. Arrow keys nudge it.' },
  moveTip: { defaultMessage: 'Hold Ctrl to copy.' },
  moveCtrl: { defaultMessage: 'Drag to copy the selection.' },
  moveEmpty: { defaultMessage: 'Select some cells first, then drag to move them.' },
  picker: { defaultMessage: 'Click a cell to pick its text and colors.' },
  pan: {
    defaultMessage:
      'Drag to pan. Pinch or Ctrl + scroll to zoom. Hold Space with another tool to pan.',
  },
});

export const optionMessages = defineMessages({
  paintTarget: { defaultMessage: 'Paint' },
  targetBg: { defaultMessage: 'Background' },
  targetFg: { defaultMessage: 'Text color' },
  eraseScope: { defaultMessage: 'Erase' },
  scopeLayer: { defaultMessage: 'Current layer' },
  scopeAll: { defaultMessage: 'All layers' },
  selectionMode: { defaultMessage: 'Selection mode' },
  modeReplace: { defaultMessage: 'Replace' },
  modeAdd: { defaultMessage: 'Add' },
  modeSubtract: { defaultMessage: 'Subtract' },
  modeXor: { defaultMessage: 'Toggle' },
});

export const selectionActionMessages = defineMessages({
  group: { defaultMessage: 'Selection actions' },
  duplicate: { defaultMessage: 'Duplicate' },
  fill: { defaultMessage: 'Fill' },
  clear: { defaultMessage: 'Clear' },
  deselect: { defaultMessage: 'Deselect' },
});

export const uiMessages = defineMessages({
  undo: { defaultMessage: 'Undo' },
  redo: { defaultMessage: 'Redo' },
  zoomIn: { defaultMessage: 'Zoom In' },
  zoomOut: { defaultMessage: 'Zoom Out' },
  fitView: { defaultMessage: 'Fit to View' },
  layer: { defaultMessage: 'Layer' },
  palette: { defaultMessage: 'Colors' },
  brushSize: { defaultMessage: 'Brush size' },
  smallerBrush: { defaultMessage: 'Smaller brush' },
  largerBrush: { defaultMessage: 'Larger brush' },
  textInput: { defaultMessage: 'Text or emoji' },
});
