import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { type FC, type Ref } from 'react';
import { useIntl } from 'react-intl';
import { LayerShiftModeIcon, LayerShiftOptions } from './LayerShiftOptions';
import { EditorMenu, useEditorMenu } from './EditorMenu';
import { helpMessages, layerShiftMessages } from './messages';
import { type LayerShiftMode } from './state';
import { Tooltip } from './Tooltip';

interface Props {
  readonly buttonRef: Ref<HTMLButtonElement>;
  readonly readOnly: boolean;
  readonly layerShift: LayerShiftMode;
  readonly onLayerShiftChange: (mode: LayerShiftMode) => void;
  readonly onOpen3D: () => void;
  readonly onClose: () => void;
}

export const ViewMenu: FC<Props> = ({
  buttonRef,
  readOnly,
  layerShift,
  onLayerShiftChange,
  onOpen3D,
  onClose,
}) => {
  const intl = useIntl();
  const menu = useEditorMenu({
    placement: 'top-end',
    returnFocusToEditor: onClose,
    triggerRef: buttonRef,
  });
  const view = intl.formatMessage(helpMessages.view);
  const label = readOnly
    ? view
    : `${view} · ${intl.formatMessage(layerShiftMessages.title)}: ${intl.formatMessage(layerShiftMessages[layerShift])}`;

  return (
    <>
      <Tooltip label={label} placement="top-end" disabled={menu.open}>
        <PaneHeaderButton active={menu.open} aria-label={label} {...menu.triggerProps}>
          <LayerShiftModeIcon mode={layerShift} />
        </PaneHeaderButton>
      </Tooltip>
      {menu.open && (
        <EditorMenu
          menu={menu}
          label={view}
          className="flex w-72 max-w-[calc(100vw-16px)] flex-col gap-1.5 p-2 text-sm"
        >
          {!readOnly && (
            <>
              <LayerShiftOptions
                mode={layerShift}
                onChange={(mode) => {
                  onLayerShiftChange(mode);
                  menu.close();
                }}
              />
              <hr className="opacity-20" />
            </>
          )}
          <button
            type="button"
            className="hover:bg-surface-selectable-hover cursor-pointer rounded-sm px-2 py-2 text-left font-medium"
            onClick={() => {
              menu.close();
              onOpen3D();
            }}
          >
            {intl.formatMessage({ defaultMessage: '3D Diorama' })}
          </button>
        </EditorMenu>
      )}
    </>
  );
};
