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
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { Tooltip } from '@boluo/ui/Tooltip';
import { type FC, type ReactNode, type RefObject, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { captureException } from '../../error';
import { downloadBlob } from '../../grid-maps/download';
import { useSetBanner } from '../../hooks/useBanner';
import { GridMapSize } from './GridMapSize';

const ExportButton: FC<{
  icon: typeof FileDown;
  label: ReactNode;
  run: () => Promise<void> | void;
  tooltip?: ReactNode;
}> = ({ icon, label, run, tooltip }) => {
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
    <Tooltip content={tooltip} placement="bottom-start" showsOnTouch>
      <Button small disabled={running} onClick={() => void handleClick()}>
        <Icon icon={icon} />
        {label}
      </Button>
    </Tooltip>
  );
};

export const ArchiveMapButton: FC<{
  isArchived: boolean;
  isSaving: boolean;
  onToggle: () => void;
}> = ({ isArchived, isSaving, onToggle }) => {
  const intl = useIntl();
  const label = isArchived
    ? intl.formatMessage({ defaultMessage: 'Unarchive' })
    : intl.formatMessage({ defaultMessage: 'Archive' });
  return (
    <PaneHeaderButton isLoading={isSaving} aria-label={label} onClick={onToggle}>
      <Icon icon={isArchived ? ArchiveRestore : Archive} />
      <span className="hidden @xl:inline">{label}</span>
    </PaneHeaderButton>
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
        label={<FormattedMessage defaultMessage="Export" />}
        run={exportData}
        tooltip={
          gmMode ? undefined : (
            <FormattedMessage defaultMessage="GM mode is off. The export won’t include hidden content." />
          )
        }
      />
      <ExportButton
        icon={ImageIcon}
        label={<FormattedMessage defaultMessage="Save as image" />}
        run={exportImage}
      />
      <span className="text-text-muted px-1 text-xs">
        <GridMapSize map={map} />
      </span>
      <div className="grow" />
      {children}
    </div>
  );
};
