import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import HelpCircle from '@boluo/icons/HelpCircle';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { Kbd } from '@boluo/ui/Kbd';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { type FC, Fragment, useState } from 'react';
import { type MessageDescriptor, useIntl } from 'react-intl';
import { helpMessages, optionMessages, selectionActionMessages, uiMessages } from './messages';

/** A key is shown as a keycap, and a pointer gesture as a word. */
type Input = string | MessageDescriptor;

interface Row {
  /** Alternative combinations, each pressed or performed together. */
  readonly inputs: readonly (readonly Input[])[];
  readonly action: MessageDescriptor;
}

interface Section {
  readonly title: MessageDescriptor;
  readonly rows: readonly Row[];
}

const m = helpMessages;
const ARROWS = '↑↓←→';

const DESKTOP_VIEW: Section = {
  title: m.view,
  rows: [
    { inputs: [[m.space, m.drag], [m.middleDrag]], action: m.pan },
    { inputs: [[m.scroll]], action: m.pan },
    { inputs: [['Shift', m.scroll]], action: m.panSideways },
    { inputs: [['Ctrl', m.scroll], [m.pinch]], action: m.zoom },
    { inputs: [[ARROWS]], action: m.panUnselected },
  ],
};

const DESKTOP_EDITING: readonly Section[] = [
  {
    title: m.editing,
    rows: [
      { inputs: [['Ctrl', 'Z']], action: uiMessages.undo },
      {
        inputs: [
          ['Ctrl', 'Shift', 'Z'],
          ['Ctrl', 'Y'],
        ],
        action: uiMessages.redo,
      },
      { inputs: [['Enter']], action: m.editText },
      { inputs: [['['], [']']], action: m.switchLayer },
    ],
  },
  {
    title: m.selection,
    rows: [
      { inputs: [['Ctrl', m.drag]], action: optionMessages.modeAdd },
      { inputs: [['Shift', m.drag]], action: optionMessages.modeSubtract },
      { inputs: [['Ctrl', 'Shift', m.drag]], action: optionMessages.modeXor },
      { inputs: [[m.doubleClick]], action: m.selectContiguous },
      { inputs: [[m.tripleClick]], action: m.selectAllSimilar },
      { inputs: [['Ctrl', 'A']], action: m.selectAll },
      { inputs: [['Esc']], action: selectionActionMessages.deselect },
      { inputs: [['Delete']], action: m.clearSelection },
      { inputs: [[ARROWS]], action: m.nudge },
      { inputs: [['Ctrl', ARROWS]], action: m.nudgeCopy },
      { inputs: [['Ctrl', m.drag]], action: m.moveCopy },
    ],
  },
  {
    title: m.painting,
    rows: [
      { inputs: [['1–0']], action: m.pickColor },
      { inputs: [['Shift', '1–0']], action: m.pickOtherColor },
      { inputs: [['Shift', m.drag]], action: m.paintOther },
      { inputs: [['+'], ['-']], action: m.brushSize },
    ],
  },
];

const touchSection = (readOnly: boolean): Section => ({
  title: m.view,
  rows: [
    // Read-only maps use the pan tool.
    { inputs: [[m.drag]], action: readOnly ? m.pan : m.useTool },
    { inputs: [[m.twoFingerDrag]], action: m.pan },
    { inputs: [[m.pinch]], action: m.zoom },
  ],
});

const sectionsFor = (isTouch: boolean, readOnly: boolean): readonly Section[] => {
  if (isTouch) return [touchSection(readOnly)];
  return readOnly ? [DESKTOP_VIEW] : [DESKTOP_VIEW, ...DESKTOP_EDITING];
};

interface HelpButtonProps {
  isTouch: boolean;
  readOnly: boolean;
  /** Called after the help closes, so keyboard shortcuts reach the editor again. */
  onClose: () => void;
}

/** Lists shortcuts on desktop and gestures on touch devices. */
export const HelpButton: FC<HelpButtonProps> = ({ isTouch, readOnly, onClose }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) onClose();
  };
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: changeOpen,
    placement: 'top-end',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  const label = intl.formatMessage(m.open);
  // Formatted text doubles as React keys, since message ids are only assigned at build time.
  const text = (input: Input) => (typeof input === 'string' ? input : intl.formatMessage(input));
  const comboText = (combo: readonly Input[]) => combo.map(text).join('+');

  return (
    <>
      <PaneHeaderButton
        ref={setReference}
        active={open}
        aria-label={label}
        title={label}
        {...getReferenceProps()}
      >
        <Icon icon={HelpCircle} />
      </PaneHeaderButton>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={label}
              className="z-10 flex max-h-[70vh] w-80 max-w-[calc(100vw-16px)] flex-col gap-3 overflow-y-auto p-3 text-sm"
              {...getFloatingProps()}
            >
              {sectionsFor(isTouch, readOnly).map((section) => (
                <section key={text(section.title)} className="flex flex-col gap-1">
                  <h3 className="text-text-secondary text-xs font-semibold">
                    {intl.formatMessage(section.title)}
                  </h3>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                    {section.rows.map((row) => (
                      <Fragment key={`${row.inputs.map(comboText).join('/')}:${text(row.action)}`}>
                        <dt className="text-text-secondary flex flex-wrap items-center gap-x-1 text-xs whitespace-nowrap">
                          {row.inputs.map((combo, comboIndex) => (
                            <Fragment key={comboText(combo)}>
                              {comboIndex > 0 && <span>/</span>}
                              {combo.map((input, inputIndex) => (
                                <Fragment key={text(input)}>
                                  {inputIndex > 0 && <span>+</span>}
                                  {typeof input === 'string' ? (
                                    <Kbd variant="small">{input}</Kbd>
                                  ) : (
                                    <span>{text(input)}</span>
                                  )}
                                </Fragment>
                              ))}
                            </Fragment>
                          ))}
                        </dt>
                        <dd>{intl.formatMessage(row.action)}</dd>
                      </Fragment>
                    ))}
                  </dl>
                </section>
              ))}
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
