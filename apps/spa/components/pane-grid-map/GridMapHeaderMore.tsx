import {
  autoUpdate,
  FloatingPortal,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import type { Entry } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { type GridMap, gridMapFileName, writeGridMapFile } from '@boluo/grid-map';
import { renderGridMapImage } from '@boluo/grid-map/editor';
import { matchesEntryComponentQueries } from '@boluo/hooks/entryQueryKeys';
import FileDown from '@boluo/icons/FileDown';
import ImageIcon from '@boluo/icons/Image';
import Trash from '@boluo/icons/Trash';
import { Button } from '@boluo/ui/Button';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useTooltip } from '@boluo/ui/hooks/useTooltip';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { type FC, type ReactNode, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import { captureException } from '../../error';
import { TWEMOJI_BASE_URL, downloadBlob } from '../../grid-maps/download';
import { useSetBanner } from '../../hooks/useBanner';
import { usePaneClose } from '../../hooks/usePaneClose';
import { GridMapSize } from './GridMapSize';

const ExportButton: FC<{
  icon: typeof FileDown;
  label: ReactNode;
  run: () => Promise<void> | void;
  disabledReason?: ReactNode;
}> = ({ icon, label, run, disabledReason }) => {
  const [running, setRunning] = useState(false);
  const setBanner = useSetBanner();
  const {
    showTooltip,
    floatingStyles,
    getReferenceProps,
    getFloatingProps,
    setReference,
    setFloating,
  } = useTooltip('bottom-start');
  const unavailable = disabledReason != null;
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
    <span
      ref={setReference}
      {...getReferenceProps()}
      className={unavailable ? 'inline-flex cursor-not-allowed' : 'inline-flex'}
    >
      <Button
        small
        disabled={running || unavailable}
        // Let the wrapper receive the hover that a disabled button would swallow.
        className={unavailable ? 'pointer-events-none' : undefined}
        onClick={() => void handleClick()}
      >
        <Icon icon={icon} />
        {label}
      </Button>
      <TooltipBox
        show={showTooltip && unavailable}
        ref={setFloating}
        style={floatingStyles}
        {...getFloatingProps()}
        defaultStyle
      >
        {disabledReason}
      </TooltipBox>
    </span>
  );
};

export const DeleteMapButton: FC<{ entry: Entry; spaceId: string }> = ({ entry, spaceId }) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { mutate } = useSWRConfig();
  const closePane = usePaneClose();
  const setBanner = useSetBanner();
  const intl = useIntl();
  const { refs, context, floatingStyles } = useFloating({
    open: confirmOpen,
    placement: 'bottom-end',
    onOpenChange: setConfirmOpen,
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
  ]);
  const remove = async () => {
    setDeleting(true);
    const result = await post('/entries/delete', null, {
      spaceId,
      scopeId: entry.scopeId,
      entryId: entry.id,
      expectedMetadataVersion: entry.metadataVersion,
      messageId: null,
    });
    setDeleting(false);
    if (!result.isOk) {
      setConfirmOpen(false);
      setBanner({
        level: 'ERROR',
        content: <FormattedMessage defaultMessage="The map could not be deleted." />,
      });
      return;
    }
    void mutate(matchesEntryComponentQueries(spaceId, entry.scopeId));
    closePane();
  };
  return (
    <>
      <PaneHeaderButton
        isLoading={deleting}
        aria-label={intl.formatMessage({ defaultMessage: 'Delete' })}
        ref={setReference}
        {...getReferenceProps()}
      >
        <Icon icon={Trash} />
        <span className="hidden @xl:inline">
          <FormattedMessage defaultMessage="Delete" />
        </span>
      </PaneHeaderButton>
      {confirmOpen && (
        <FloatingPortal>
          <div
            style={floatingStyles}
            ref={setFloating}
            {...getFloatingProps()}
            className="z-overlay w-54"
          >
            <FloatingBox className="p-3">
              <FormattedMessage
                defaultMessage='Delete the map "{mapName}"?'
                values={{ mapName: entry.displayName }}
              />
              <div className="pt-2 text-right">
                <Button variant="danger" disabled={deleting} onClick={() => void remove()}>
                  <FormattedMessage defaultMessage="Delete" />
                </Button>
              </div>
            </FloatingBox>
          </div>
        </FloatingPortal>
      )}
    </>
  );
};

interface Props {
  name: string;
  gmMode: boolean;
  map: GridMap;
  readLocalMap: () => GridMap;
  children?: ReactNode;
}

export const GridMapHeaderMore: FC<Props> = ({ name, gmMode, map, readLocalMap, children }) => {
  const exportData = () => {
    const file = writeGridMapFile({ name, map: readLocalMap() });
    downloadBlob(file, gridMapFileName(name));
  };
  const exportImage = async () => {
    const image = await renderGridMapImage(readLocalMap(), {
      twemojiBaseUrl: TWEMOJI_BASE_URL,
      gmMode,
    });
    downloadBlob(image, gridMapFileName(name, '.png'));
  };
  return (
    <div className="pl-pane flex flex-wrap items-center gap-1 py-2 pr-2">
      <ExportButton
        icon={FileDown}
        label={<FormattedMessage defaultMessage="Export" />}
        run={exportData}
        disabledReason={
          gmMode ? undefined : (
            <FormattedMessage defaultMessage="Turn on GM mode to export the map." />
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
