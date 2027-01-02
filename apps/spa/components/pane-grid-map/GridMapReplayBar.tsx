import type { ApiError } from '@boluo/api';
import { gridMapTranscriptFileName, type ReadonlyGridMapStore } from '@boluo/grid-map';
import ChevronFirst from '@boluo/icons/ChevronFirst';
import ChevronLast from '@boluo/icons/ChevronLast';
import ChevronLeft from '@boluo/icons/ChevronLeft';
import ChevronRight from '@boluo/icons/ChevronRight';
import FileDown from '@boluo/icons/FileDown';
import Pause from '@boluo/icons/Pause';
import Play from '@boluo/icons/Play';
import X from '@boluo/icons/X';
import { explainError } from '@boluo/locale/errors';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { Select } from '@boluo/ui/Select';
import { Spinner } from '@boluo/ui/Spinner';
import { Tooltip } from '@boluo/ui/Tooltip';
import {
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { DocumentRef } from '../../documents/transport';
import { downloadBlob } from '../../grid-maps/download';
import {
  createReplayApi,
  loadGridMapReplay,
  type ReplayController,
  type ReplayLoadProgress,
} from '../../grid-maps/replayLoader';

const REPLAY_SPEEDS = [1, 4, 10] as const;
type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];
const BASE_STEPS_PER_SECOND = 2;
const MAX_FRAME_DT_MS = 100;

type ReplayLoadState =
  | { readonly kind: 'loading'; readonly progress: ReplayLoadProgress | null }
  | { readonly kind: 'empty' }
  | { readonly kind: 'ready'; readonly controller: ReplayController }
  | { readonly kind: 'error'; readonly reason: 'api'; readonly error: ApiError }
  | {
      readonly kind: 'error';
      readonly reason: 'incomplete' | 'unsupported-format' | 'broken-content';
    };

interface ReadyControlsProps {
  controller: ReplayController;
  mapName: string;
  gmMode: boolean;
  canViewGm: boolean;
  hasUnsavedEdits: boolean;
  onClose: () => void;
}

const ReadyReplayControls: FC<ReadyControlsProps> = ({
  controller,
  mapName,
  gmMode,
  canViewGm,
  hasUnsavedEdits,
  onClose,
}) => {
  const intl = useIntl();
  const currentSeq = useSyncExternalStore(controller.subscribeSeq, controller.getCurrentSeq);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const speedRef = useRef(speed);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(MAX_FRAME_DT_MS, Math.max(0, now - lastTime));
      lastTime = now;
      carry += (dt / 1000) * BASE_STEPS_PER_SECOND * speedRef.current;
      const steps = Math.floor(carry);
      if (steps > 0) {
        carry -= steps;
        const nextSeq = controller.seekTo(controller.getCurrentSeq() + steps);
        if (nextSeq >= controller.headSeq) {
          setIsPlaying(false);
          return;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [controller, isPlaying]);

  const { startSeq, headSeq, totalSteps, truncatedHistory, namedVersions } = controller;
  const currentStep = currentSeq - startSeq;
  const authorName = controller.getAuthorName(currentSeq);
  const activeVersion = namedVersions.find((v) => v.seq === currentSeq);
  const stepLabel = intl.formatMessage(
    { defaultMessage: 'Step {current} / {total}' },
    { current: currentStep, total: totalSteps },
  );
  const ariaValueText = [stepLabel, activeVersion?.name, authorName]
    .filter((part): part is string => part != null && part.length > 0)
    .join(' · ');
  const jumpToStartLabel = intl.formatMessage({ defaultMessage: 'Jump to start' });
  const prevStepLabel = intl.formatMessage({ defaultMessage: 'Previous step' });
  const nextStepLabel = intl.formatMessage({ defaultMessage: 'Next step' });
  const jumpToEndLabel = intl.formatMessage({ defaultMessage: 'Jump to end' });
  const jumpToVersionLabel = intl.formatMessage({ defaultMessage: 'Jump to version…' });
  const transcribeLabel = intl.formatMessage({ defaultMessage: 'Transcribe steps' });

  const handleTranscribe = () => {
    const resolvedName = mapName.trim() || intl.formatMessage({ defaultMessage: 'Map' });
    const text = controller.transcribe({ name: resolvedName, gmMode });
    const file = new Blob([text], { type: 'text/plain;charset=utf-8' });
    downloadBlob(file, gridMapTranscriptFileName(resolvedName, new Date()));
  };

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (controller.getCurrentSeq() >= headSeq) {
      controller.seekTo(startSeq);
    }
    setIsPlaying(true);
  };

  const seek = (seq: number) => {
    setIsPlaying(false);
    controller.seekTo(seq);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="font-medium tabular-nums">{stepLabel}</span>
        {authorName != null && <span className="text-text-secondary truncate">· {authorName}</span>}
        {activeVersion?.name != null && (
          <Badge className="max-w-48">
            <span className="truncate">{activeVersion.name}</span>
          </Badge>
        )}
        {truncatedHistory && (
          <span className="text-text-muted">
            <FormattedMessage
              defaultMessage="Showing last {totalSteps} steps"
              values={{ totalSteps }}
            />
          </span>
        )}
        {hasUnsavedEdits && (
          <span className="text-state-warning-text">
            <FormattedMessage defaultMessage="Unsaved edits are not included." />
          </span>
        )}
        <div className="grow" />
        <Tooltip
          placement="top-end"
          showsOnTouch
          content={
            <>
              <FormattedMessage defaultMessage="Download a plain-text log of each step" />
              {canViewGm && !gmMode && (
                <>
                  {' · '}
                  <FormattedMessage defaultMessage="GM mode is off. The export won’t include hidden content." />
                </>
              )}
            </>
          }
        >
          <Button
            small
            aria-label={transcribeLabel}
            onClick={handleTranscribe}
            className="px-2 @md:px-3"
          >
            <Icon icon={FileDown} />
            <span className="hidden @md:inline">
              <FormattedMessage defaultMessage="Transcribe steps" />
            </span>
          </Button>
        </Tooltip>
        <Button small onClick={onClose}>
          <Icon icon={X} />
          <FormattedMessage defaultMessage="Exit replay" />
        </Button>
      </div>

      <input
        type="range"
        min={startSeq}
        max={headSeq}
        value={currentSeq}
        aria-label={intl.formatMessage({ defaultMessage: 'Replay timeline' })}
        aria-valuetext={ariaValueText}
        onChange={(event) => seek(Number(event.target.value))}
        className="w-full cursor-pointer"
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          small
          variant="primary"
          aria-label={
            isPlaying
              ? intl.formatMessage({ defaultMessage: 'Pause' })
              : intl.formatMessage({ defaultMessage: 'Play' })
          }
          onClick={togglePlay}
        >
          <Icon icon={isPlaying ? Pause : Play} />
          {isPlaying ? (
            <FormattedMessage defaultMessage="Pause" />
          ) : (
            <FormattedMessage defaultMessage="Play" />
          )}
        </Button>
        <div className="flex items-center gap-0.5">
          <Button
            small
            disabled={currentSeq <= startSeq}
            aria-label={jumpToStartLabel}
            title={jumpToStartLabel}
            onClick={() => seek(startSeq)}
          >
            <Icon icon={ChevronFirst} />
          </Button>
          <Button
            small
            disabled={currentSeq <= startSeq}
            aria-label={prevStepLabel}
            title={prevStepLabel}
            onClick={() => seek(currentSeq - 1)}
          >
            <Icon icon={ChevronLeft} />
          </Button>
          <Button
            small
            disabled={currentSeq >= headSeq}
            aria-label={nextStepLabel}
            title={nextStepLabel}
            onClick={() => seek(currentSeq + 1)}
          >
            <Icon icon={ChevronRight} />
          </Button>
          <Button
            small
            disabled={currentSeq >= headSeq}
            aria-label={jumpToEndLabel}
            title={jumpToEndLabel}
            onClick={() => seek(headSeq)}
          >
            <Icon icon={ChevronLast} />
          </Button>
        </div>
        <div
          role="group"
          aria-label={intl.formatMessage({ defaultMessage: 'Playback speed' })}
          className="flex items-center gap-0.5"
        >
          {REPLAY_SPEEDS.map((option) => (
            <Button
              key={option}
              small
              on={speed === option}
              onClick={() => setSpeed(option)}
              className="tabular-nums"
            >
              {option}×
            </Button>
          ))}
        </div>
        {namedVersions.length > 0 && (
          <div className="ml-auto max-w-52 min-w-0">
            <Select
              aria-label={jumpToVersionLabel}
              className="h-7 truncate py-0 text-sm"
              value={activeVersion != null ? String(activeVersion.seq) : ''}
              onChange={(event) => {
                if (event.target.value !== '') seek(Number(event.target.value));
              }}
            >
              <option value="" hidden>
                {jumpToVersionLabel}
              </option>
              {namedVersions.map((version) => (
                <option key={version.seq} value={String(version.seq)}>
                  {version.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
    </div>
  );
};

interface Props {
  refDoc: DocumentRef;
  mapName: string;
  gmMode: boolean;
  canViewGm: boolean;
  hasUnsavedEdits: boolean;
  onReload?: () => void;
  onStoreReady: (store: ReadonlyGridMapStore | null) => void;
  onClose: () => void;
}

export const GridMapReplayBar: FC<Props> = ({
  refDoc,
  mapName,
  gmMode,
  canViewGm,
  hasUnsavedEdits,
  onReload,
  onStoreReady,
  onClose,
}) => {
  const intl = useIntl();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ReplayLoadState>({ kind: 'loading', progress: null });
  const api = useMemo(
    () => createReplayApi({ spaceId: refDoc.spaceId, documentId: refDoc.documentId }),
    [refDoc.spaceId, refDoc.documentId],
  );
  const onStoreReadyRef = useRef(onStoreReady);
  const onReloadRef = useRef(onReload);
  useEffect(() => {
    onStoreReadyRef.current = onStoreReady;
    onReloadRef.current = onReload;
  }, [onStoreReady, onReload]);

  const startLoad = useCallback(() => {
    onReloadRef.current?.();
    setState({ kind: 'loading', progress: null });
    onStoreReadyRef.current(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const abortController = new AbortController();
    void loadGridMapReplay({
      api,
      signal: abortController.signal,
      onProgress: (progress) => {
        if (!abortController.signal.aborted) {
          setState({ kind: 'loading', progress });
        }
      },
    }).then((result) => {
      if (abortController.signal.aborted || result.kind === 'aborted') return;
      if (result.kind === 'ready') {
        onStoreReadyRef.current(result.controller.store);
        setState({ kind: 'ready', controller: result.controller });
      } else {
        onStoreReadyRef.current(null);
        setState(result);
      }
    });
    return () => {
      abortController.abort();
      onStoreReadyRef.current(null);
    };
  }, [api, attempt]);

  return (
    <div
      role="region"
      aria-label={intl.formatMessage({ defaultMessage: 'Timeline replay' })}
      className="border-border-default bg-pane-bg shrink-0 border-t px-3 py-2 text-sm"
    >
      {state.kind === 'loading' && (
        <div className="flex flex-wrap items-center gap-2">
          <Spinner className="h-4 w-4 shrink-0" />
          <span className="text-text-secondary text-xs tabular-nums">
            {state.progress == null ? (
              <FormattedMessage defaultMessage="Loading timeline…" />
            ) : (
              <FormattedMessage
                defaultMessage="Loading replay… {loaded} / {total} steps"
                values={{ loaded: state.progress.loaded, total: state.progress.total }}
              />
            )}
          </span>
          <div className="grow" />
          <Button small onClick={onClose}>
            <FormattedMessage defaultMessage="Cancel" />
          </Button>
        </div>
      )}

      {state.kind === 'empty' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-text-secondary text-xs">
            <FormattedMessage defaultMessage="No edit history to replay yet." />
          </span>
          <div className="grow" />
          <Button small onClick={onClose}>
            <Icon icon={X} />
            <FormattedMessage defaultMessage="Close" />
          </Button>
        </div>
      )}

      {state.kind === 'error' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-state-danger-text text-xs">
            {state.reason === 'api' ? (
              explainError(intl, state.error)
            ) : state.reason === 'incomplete' ? (
              <FormattedMessage defaultMessage="Replay history was incomplete and could not be loaded." />
            ) : state.reason === 'unsupported-format' ? (
              <FormattedMessage defaultMessage="This map history uses a newer version of Boluo. Refresh the page to replay." />
            ) : (
              <FormattedMessage defaultMessage="Could not read replay history." />
            )}
          </span>
          <div className="grow" />
          <Button small onClick={startLoad}>
            <FormattedMessage defaultMessage="Retry" />
          </Button>
          <Button small onClick={onClose}>
            <Icon icon={X} />
            <FormattedMessage defaultMessage="Close" />
          </Button>
        </div>
      )}

      {state.kind === 'ready' && (
        <ReadyReplayControls
          controller={state.controller}
          mapName={mapName}
          gmMode={gmMode}
          canViewGm={canViewGm}
          hasUnsavedEdits={hasUnsavedEdits}
          onClose={onClose}
        />
      )}
    </div>
  );
};
