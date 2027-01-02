import {
  type GridMap,
  gridMapFileName,
  gridMapImageFileName,
  withoutHiddenContent,
  writeGridMapFile,
} from '@boluo/grid-map';
import { type GridMapEditorHandle } from '@boluo/grid-map/editor';
import Archive from '@boluo/icons/Archive';
import ArchiveRestore from '@boluo/icons/ArchiveRestore';
import FileDown from '@boluo/icons/FileDown';
import ImageIcon from '@boluo/icons/Image';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { Tooltip } from '@boluo/ui/Tooltip';
import clsx from 'clsx';
import {
  type ComponentType,
  type FC,
  type ReactNode,
  type RefObject,
  type SVGProps,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { captureException } from '../../error';
import { downloadBlob } from '../../grid-maps/download';
import { useSetBanner } from '../../hooks/useBanner';
import { GridMapSize } from './GridMapSize';

type LabelBreakpoint = '2xl' | '3xl' | '5xl';

const BUTTON_PADDING: Record<LabelBreakpoint, string> = {
  '2xl': 'px-2 @2xl:px-3',
  '3xl': 'px-2 @3xl:px-3',
  '5xl': 'px-2 @5xl:px-3',
};

const LABEL_VISIBILITY: Record<LabelBreakpoint, string> = {
  '2xl': 'hidden @2xl:inline',
  '3xl': 'hidden @3xl:inline',
  '5xl': 'hidden @5xl:inline',
};

export const GridMapHeaderAction: FC<{
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  labelAt?: LabelBreakpoint;
  tooltip?: ReactNode;
  showsTooltipOnTouch?: boolean;
  disabled?: boolean;
  isBusy?: boolean;
  on?: boolean;
  onClick: () => void;
}> = ({
  icon,
  label,
  labelAt = '5xl',
  tooltip,
  showsTooltipOnTouch = false,
  disabled = false,
  isBusy = false,
  on,
  onClick,
}) => (
  <Tooltip content={tooltip ?? label} placement="bottom" showsOnTouch={showsTooltipOnTouch}>
    <Button
      small
      on={on}
      disabled={disabled || isBusy}
      aria-busy={isBusy || undefined}
      aria-label={label}
      onClick={onClick}
      className={clsx(BUTTON_PADDING[labelAt])}
    >
      <Icon icon={icon} />
      <span className={LABEL_VISIBILITY[labelAt]}>{label}</span>
    </Button>
  </Tooltip>
);

const ExportButton: FC<{
  icon: typeof FileDown;
  label: string;
  run: () => Promise<void> | void;
  note?: ReactNode;
}> = ({ icon, label, run, note }) => {
  const [running, setRunning] = useState(false);
  const setBanner = useSetBanner();
  const handleClick = async () => {
    setRunning(true);
    try {
      await run();
    } catch (error) {
      captureException(error);
      setBanner({
        level: 'ERROR',
        content: <FormattedMessage defaultMessage="The map could not be exported." />,
      });
    } finally {
      setRunning(false);
    }
  };
  return (
    <GridMapHeaderAction
      icon={icon}
      label={label}
      labelAt="3xl"
      isBusy={running}
      showsTooltipOnTouch={note != null}
      tooltip={
        note == null ? (
          label
        ) : (
          <>
            {label} · {note}
          </>
        )
      }
      onClick={() => void handleClick()}
    />
  );
};

export const ArchiveMapButton: FC<{
  isArchived: boolean;
  isSaving: boolean;
  disabled?: boolean;
  onToggle: () => void;
}> = ({ isArchived, isSaving, disabled = false, onToggle }) => {
  const intl = useIntl();
  const label = isArchived
    ? intl.formatMessage({ defaultMessage: 'Unarchive' })
    : intl.formatMessage({ defaultMessage: 'Archive' });
  return (
    <GridMapHeaderAction
      icon={isArchived ? ArchiveRestore : Archive}
      label={label}
      labelAt="5xl"
      disabled={disabled}
      isBusy={isSaving}
      onClick={onToggle}
    />
  );
};

interface Props {
  name: string;
  gmMode: boolean;
  map: GridMap;
  readLocalMap: () => GridMap;
  editorRef: RefObject<GridMapEditorHandle | null>;
  children?: ReactNode;
}

export const GridMapHeaderMore: FC<Props> = ({
  name,
  gmMode,
  map,
  readLocalMap,
  editorRef,
  children,
}) => {
  const intl = useIntl();
  const exportData = () => {
    const localMap = readLocalMap();
    const file = writeGridMapFile({
      name,
      map: gmMode ? localMap : withoutHiddenContent(localMap),
    });
    const fileName = gmMode
      ? name
      : intl.formatMessage({ defaultMessage: '{mapName} (player version)' }, { mapName: name });
    downloadBlob(file, gridMapFileName(fileName, new Date()));
  };
  const exportImage = async () => {
    const image = await editorRef.current?.renderImage();
    if (image != null) downloadBlob(image, gridMapImageFileName(name, new Date()));
  };
  return (
    <div className="pl-pane flex flex-wrap items-center gap-1 py-2 pr-2">
      <ExportButton
        icon={FileDown}
        label={intl.formatMessage({ defaultMessage: 'Export' })}
        run={exportData}
        note={
          gmMode ? undefined : (
            <FormattedMessage defaultMessage="GM mode is off. The export won’t include hidden content." />
          )
        }
      />
      <ExportButton
        icon={ImageIcon}
        label={intl.formatMessage({ defaultMessage: 'Save as image' })}
        run={exportImage}
      />
      <span className="text-text-muted hidden px-1 text-xs @lg:inline">
        <GridMapSize map={map} />
      </span>
      {children != null && (
        <div className="ml-auto flex flex-wrap items-center gap-1">{children}</div>
      )}
    </div>
  );
};
