import ArrowLeft from '@boluo/icons/ArrowLeft';
import ArrowLeftRight from '@boluo/icons/ArrowLeftRight';
import ArrowUpDown from '@boluo/icons/ArrowUpDown';
import Columns3 from '@boluo/icons/Columns3';
import PanelRight from '@boluo/icons/PanelRight';
import PanelsTopLeft from '@boluo/icons/PanelsTopLeft';
import PictureInPicture2 from '@boluo/icons/PictureInPicture2';
import Pill from '@boluo/icons/Pill';
import SplitHorizontal from '@boluo/icons/SplitHorizontal';
import SplitVertical from '@boluo/icons/SplitVertical';
import SquareArrowDownRight from '@boluo/icons/SquareArrowDownRight';
import X from '@boluo/icons/X';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingList,
  FloatingPortal,
  offset,
  type OpenChangeReason,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useListItem,
  useListNavigation,
  useRole,
} from '@floating-ui/react';
import clsx from 'clsx';
import {
  type ComponentType,
  createContext,
  type FC,
  type HTMLProps,
  type ReactNode,
  type SVGProps,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { PaneTooltip } from './PaneTooltip';

interface PaneMenuContextValue {
  activeIndex: number | null;
  getItemProps: (userProps?: HTMLProps<HTMLElement>) => Record<string, unknown>;
}

const PaneMenuContext = createContext<PaneMenuContextValue | null>(null);

export const PaneMenuItemButton: FC<{
  onSelect: () => void;
  className?: string;
  children: ReactNode;
}> = ({ onSelect, className, children }) => {
  const menu = use(PaneMenuContext);
  const { ref, index } = useListItem();
  const isActive = menu != null && menu.activeIndex === index;
  const itemProps = menu?.getItemProps({ onClick: onSelect }) ?? { onClick: onSelect };

  return (
    <button
      ref={ref}
      type="button"
      role="menuitem"
      tabIndex={isActive ? 0 : -1}
      {...itemProps}
      className={clsx('focus:bg-surface-interactive-hover focus:outline-none', className)}
    >
      {children}
    </button>
  );
};

const MenuAction: FC<{
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  active?: boolean;
  onSelect: () => void;
  children: ReactNode;
}> = ({ icon, active = false, onSelect, children }) => (
  <PaneMenuItemButton
    onSelect={onSelect}
    className={clsx(
      'flex w-full cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-left text-xs',
      active
        ? 'bg-surface-selectable-selected text-text-primary font-medium'
        : 'hover:bg-surface-interactive-hover text-text-primary',
    )}
  >
    <Icon icon={icon} className="text-text-muted h-3.5 w-3.5 shrink-0" />
    <span>{children}</span>
  </PaneMenuItemButton>
);

interface PaneLayoutActions {
  onFloat?: () => void;
  floatLabel?: ReactNode;
  floatIcon?: ComponentType<SVGProps<SVGSVGElement>>;
  onCollapseToPill?: () => void;
  onDockToLayout?: () => void;
  dockLabel?: ReactNode;
  onEnterTiled?: () => void;
  onMoveToMain?: () => void;
  onMoveToSub?: () => void;
  onSwapMainSub?: () => void;
  swapLabel?: ReactNode;
  onSwapVertical?: () => void;
  onDetachBottom?: () => void;
  onSplitHorizontally?: () => void;
  onSplitVertically?: () => void;
  verticalSplitActive?: boolean;
  onCloseOtherColumns?: () => void;
}

interface MenuItem {
  key: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: ReactNode;
  onSelect: (() => void) | undefined;
  active?: boolean;
}

type SelectAction = (action: () => void) => void;

const buildMenuGroups = (actions: PaneLayoutActions): MenuItem[][] => {
  const groups: MenuItem[][] = [
    [
      {
        key: 'float',
        icon: actions.floatIcon ?? PictureInPicture2,
        label: actions.floatLabel ?? <FormattedMessage defaultMessage="Move to Floating Window" />,
        onSelect: actions.onFloat,
      },
      {
        key: 'pill',
        icon: Pill,
        label: <FormattedMessage defaultMessage="Collapse to pill" />,
        onSelect: actions.onCollapseToPill,
      },
      {
        key: 'dock',
        icon: SquareArrowDownRight,
        label: actions.dockLabel ?? <FormattedMessage defaultMessage="Move to Secondary Pane" />,
        onSelect: actions.onDockToLayout,
      },
      {
        key: 'tiled',
        icon: Columns3,
        label: <FormattedMessage defaultMessage="Switch to Tiled View" />,
        onSelect: actions.onEnterTiled,
      },
      {
        key: 'to-main',
        icon: ArrowLeft,
        label: <FormattedMessage defaultMessage="Move to Main Pane" />,
        onSelect: actions.onMoveToMain,
      },
      {
        key: 'to-sub',
        icon: PanelRight,
        label: <FormattedMessage defaultMessage="Place in Secondary Pane" />,
        onSelect: actions.onMoveToSub,
      },
      {
        key: 'swap',
        icon: ArrowLeftRight,
        label: actions.swapLabel ?? <FormattedMessage defaultMessage="Swap with Secondary Pane" />,
        onSelect: actions.onSwapMainSub,
      },
      {
        key: 'swap-vertical',
        icon: ArrowUpDown,
        label: <FormattedMessage defaultMessage="Swap upper and lower panes" />,
        onSelect: actions.onSwapVertical,
      },
      {
        key: 'detach',
        icon: SplitHorizontal,
        label: <FormattedMessage defaultMessage="Detach to new column" />,
        onSelect: actions.onDetachBottom,
      },
    ],
    [
      {
        key: 'split-h',
        icon: SplitHorizontal,
        label: <FormattedMessage defaultMessage="Split Horizontally" />,
        onSelect: actions.onSplitHorizontally,
      },
      {
        key: 'split-v',
        icon: SplitVertical,
        label: <FormattedMessage defaultMessage="Split Vertically" />,
        onSelect: actions.onSplitVertically,
        active: actions.verticalSplitActive,
      },
    ],
    [
      {
        key: 'close-others',
        icon: X,
        label: <FormattedMessage defaultMessage="Close Other Columns" />,
        onSelect: actions.onCloseOtherColumns,
      },
    ],
  ];
  return groups
    .map((group) => group.filter((item) => item.onSelect != null))
    .filter((group) => group.length > 0);
};

const MenuGroups: FC<{ groups: MenuItem[][]; select: SelectAction }> = ({ groups, select }) => (
  <>
    {groups.map((group, idx) => (
      <div
        key={group[0]!.key}
        className={clsx('space-y-0.5 p-1', idx > 0 && 'border-border-subtle border-t')}
      >
        {group.map(({ key, icon, label, onSelect, active }) => (
          <MenuAction key={key} icon={icon} active={active} onSelect={() => select(onSelect!)}>
            {label}
          </MenuAction>
        ))}
      </div>
    ))}
  </>
);

interface PaneLayoutMenuProps extends PaneLayoutActions {
  label?: string;
  showText?: boolean;
  renderExtra?: (select: SelectAction) => ReactNode;
}

export const PaneLayoutMenu: FC<PaneLayoutMenuProps> = ({
  label,
  showText = true,
  renderExtra,
  ...actions
}) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<Array<HTMLElement | null>>([]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean, event?: Event, reason?: OpenChangeReason) => {
      if (!nextOpen && reason === 'escape-key') {
        event?.preventDefault();
      }
      setOpen(nextOpen);
      if (!nextOpen) setActiveIndex(null);
    },
    [],
  );

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: handleOpenChange,
    placement: 'bottom-end',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'menu' });
  const listNavigation = useListNavigation(context, {
    listRef,
    activeIndex,
    onNavigate: setActiveIndex,
    loop: true,
  });
  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    click,
    dismiss,
    role,
    listNavigation,
  ]);
  const select: SelectAction = useCallback((action) => {
    setOpen(false);
    setActiveIndex(null);
    action();
  }, []);
  const menuContext = useMemo<PaneMenuContextValue>(
    () => ({ activeIndex, getItemProps }),
    [activeIndex, getItemProps],
  );

  const groups = buildMenuGroups(actions);
  if (groups.length === 0 && !renderExtra) {
    return null;
  }

  const resolvedLabel = label ?? intl.formatMessage({ defaultMessage: 'Pane Layout' });

  return (
    <>
      <PaneTooltip label={resolvedLabel} disabled={open}>
        <PaneHeaderButton
          ref={setReference}
          size="small"
          active={open}
          {...getReferenceProps()}
          aria-pressed={undefined}
          aria-label={resolvedLabel}
          aria-expanded={open}
          className={clsx('px-1.5 py-1.5', showText && '@2xl:px-2')}
        >
          <Icon icon={PanelsTopLeft} className="h-3.5 w-3.5" />
          {showText && (
            <span className="hidden text-xs @2xl:inline">
              <FormattedMessage defaultMessage="Layout" />
            </span>
          )}
        </PaneHeaderButton>
      </PaneTooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              {...getFloatingProps()}
              className="bg-pane-bg z-overlay max-h-[calc(100dvh-16px)] w-52 overflow-y-auto shadow-lg focus:outline-none"
            >
              <PaneMenuContext value={menuContext}>
                <FloatingList elementsRef={listRef}>
                  <MenuGroups groups={groups} select={select} />
                  {renderExtra?.(select)}
                </FloatingList>
              </PaneMenuContext>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
