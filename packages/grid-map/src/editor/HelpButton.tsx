import HelpCircle from '@boluo/icons/HelpCircle';
import Icon from '@boluo/ui/Icon';
import { Kbd } from '@boluo/ui/Kbd';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { isApple } from '@boluo/utils/browser';
import { KEY } from '@boluo/utils/keys';
import { type FC, Fragment } from 'react';
import { type MessageDescriptor, useIntl } from 'react-intl';
import { COLOR_PAIRS } from '../presets';
import { EditorMenu, useEditorMenu } from './EditorMenu';
import {
  helpMessages,
  optionMessages,
  selectionActionMessages,
  uiMessages,
  wallMessages,
} from './messages';
import { Tooltip } from './Tooltip';

/** Ctrl+Y is not a redo shortcut on Apple platforms. */
const REDO_COMBOS: readonly (readonly string[])[] = isApple()
  ? [[KEY.mod, KEY.shift, 'Z']]
  : [
      [KEY.mod, KEY.shift, 'Z'],
      [KEY.mod, 'Y'],
    ];

interface AnyKeyOf {
  readonly keys: readonly string[];
}

type Input = string | AnyKeyOf | MessageDescriptor;

interface Row {
  readonly inputs: readonly (readonly Input[])[];
  readonly action: MessageDescriptor;
}

interface Section {
  readonly title: MessageDescriptor;
  readonly rows: readonly Row[];
}

const COLOR_KEYS = `1–${COLOR_PAIRS.length}`;
const m = helpMessages;
const ARROWS: AnyKeyOf = { keys: ['↑', '↓', '←', '→'] };

const DESKTOP_VIEW: Section = {
  title: m.view,
  rows: [
    { inputs: [[m.rightDrag], [m.middleDrag]], action: m.pan },
    { inputs: [[m.scroll]], action: m.pan },
    { inputs: [[KEY.shift, m.scroll]], action: m.panSideways },
    { inputs: [[KEY.mod, m.scroll], [m.pinch]], action: m.zoom },
    { inputs: [[ARROWS]], action: m.panUnselected },
    { inputs: [[m.space, m.drag]], action: m.drawLaser },
  ],
};

const DESKTOP_EDITING: readonly Section[] = [
  {
    title: m.editing,
    rows: [
      { inputs: [[KEY.mod, 'Z']], action: uiMessages.undo },
      { inputs: REDO_COMBOS, action: uiMessages.redo },
      { inputs: [['Enter']], action: m.editText },
      { inputs: [['['], [']']], action: m.switchLayer },
    ],
  },
  {
    title: m.selection,
    rows: [
      { inputs: [[KEY.shift, m.drag]], action: optionMessages.modeAdd },
      { inputs: [[KEY.alt, m.drag]], action: optionMessages.modeSubtract },
      { inputs: [[KEY.shift, KEY.alt, m.drag]], action: optionMessages.modeXor },
      { inputs: [[m.doubleClick]], action: m.selectContiguous },
      { inputs: [[m.tripleClick]], action: m.selectAllSimilar },
      { inputs: [[KEY.mod, 'A']], action: m.selectAll },
      { inputs: [['Esc']], action: selectionActionMessages.deselect },
      { inputs: [['Delete']], action: m.clearSelection },
      { inputs: [[ARROWS]], action: m.nudge },
      { inputs: [[KEY.mod, ARROWS]], action: m.nudgeCopy },
      { inputs: [[KEY.mod, m.drag]], action: m.moveCopy },
      { inputs: [[KEY.alt, m.drag]], action: m.moveFacing },
    ],
  },
  {
    title: m.painting,
    rows: [
      { inputs: [[COLOR_KEYS]], action: m.pickColor },
      { inputs: [[KEY.shift, COLOR_KEYS]], action: m.pickOtherColor },
      { inputs: [[KEY.shift, m.drag]], action: m.paintOther },
      { inputs: [[KEY.shift, m.drag]], action: wallMessages.lockDirection },
      { inputs: [['+'], ['-']], action: m.brushSize },
    ],
  },
];

const TOUCH_VIEW: Section = {
  title: m.view,
  rows: [
    { inputs: [[m.drag]], action: m.useTool },
    { inputs: [[m.twoFingerDrag]], action: m.pan },
    { inputs: [[m.pinch]], action: m.zoom },
  ],
};

const keysOf = (input: Input): readonly string[] | null => {
  if (typeof input === 'string') return [input];
  return 'keys' in input ? input.keys : null;
};

const sectionsFor = (isTouch: boolean, readOnly: boolean): readonly Section[] => {
  if (isTouch) return [TOUCH_VIEW];
  return readOnly ? [DESKTOP_VIEW] : [DESKTOP_VIEW, ...DESKTOP_EDITING];
};

interface HelpButtonProps {
  isTouch: boolean;
  readOnly: boolean;
  onClose: () => void;
}

export const HelpButton: FC<HelpButtonProps> = ({ isTouch, readOnly, onClose }) => {
  const intl = useIntl();
  const menu = useEditorMenu({ placement: 'top-end', returnFocusToEditor: onClose });
  const label = intl.formatMessage(m.open);
  // Formatted text doubles as React keys, since message ids are only assigned at build time.
  const text = (input: Input) => {
    if (typeof input === 'string') return input;
    return 'keys' in input ? input.keys.join('') : intl.formatMessage(input);
  };
  const comboText = (combo: readonly Input[]) => combo.map(text).join('+');

  return (
    <>
      <Tooltip label={label} placement="top-end" disabled={menu.open}>
        <PaneHeaderButton aria-label={label} {...menu.triggerProps}>
          <Icon icon={HelpCircle} />
        </PaneHeaderButton>
      </Tooltip>
      {menu.open && (
        <EditorMenu
          menu={menu}
          label={label}
          className="grid max-h-[70vh] w-88 max-w-[calc(100vw-16px)] grid-cols-[fit-content(9rem)_1fr] gap-3 overflow-y-auto p-3 text-sm"
        >
          {sectionsFor(isTouch, readOnly).map((section) => (
            <section
              key={text(section.title)}
              className="col-span-2 grid grid-cols-subgrid gap-y-1"
            >
              <h3 className="text-text-secondary col-span-2 text-xs font-semibold">
                {intl.formatMessage(section.title)}
              </h3>
              <dl className="col-span-2 grid grid-cols-subgrid items-baseline gap-y-1">
                {section.rows.map((row) => (
                  <Fragment key={`${row.inputs.map(comboText).join('/')}:${text(row.action)}`}>
                    <dt className="text-text-secondary flex flex-wrap items-center gap-1 text-xs whitespace-nowrap">
                      {row.inputs.map((combo, comboIndex) => (
                        <span key={comboText(combo)} className="flex items-center gap-x-1">
                          {combo.map((input, inputIndex) => (
                            <Fragment key={text(input)}>
                              {inputIndex > 0 && <span>+</span>}
                              <span>
                                {keysOf(input)?.map((key) => (
                                  <Kbd key={key} variant="small">
                                    {key}
                                  </Kbd>
                                )) ?? text(input)}
                              </span>
                            </Fragment>
                          ))}
                          {comboIndex < row.inputs.length - 1 && <span>/</span>}
                        </span>
                      ))}
                    </dt>
                    <dd>{intl.formatMessage(row.action)}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          ))}
        </EditorMenu>
      )}
    </>
  );
};
