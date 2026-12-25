import type { Channel, Character, EntryComponentMatch } from '@boluo/api';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { computeColors, parseGameColor } from '@boluo/color';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { useQueryCharacter } from '@boluo/hooks/useQueryCharacter';
import { useQueryCharacterUsages } from '@boluo/hooks/useQueryCharacterUsages';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import Archive from '@boluo/icons/Archive';
import ChevronLeft from '@boluo/icons/ChevronLeft';
import Crop from '@boluo/icons/Crop';
import Edit from '@boluo/icons/Edit';
import HatGlasses from '@boluo/icons/HatGlasses';
import { classifyLightOrDark } from '@boluo/theme';
import { Badge } from '@boluo/ui/Badge';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { useCopyText } from '@boluo/ui/hooks/useCopyText';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { getNameColorPresentation, nameContrastPlateClassName } from '@boluo/ui/chat/NameBox';
import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import {
  type FC,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { entryLabel, sortEntries } from '../../entries/metadata';
import { buildVariableEnv } from '../../counters/operations';
import { entriesFromMatches } from '../../entries/scope-entries';
import { usePresetEntries } from '../../entries/useScopeEntries';
import { blockingError } from '../../scopes/queryError';
import { useIsMobileViewport } from '../../breakpoint';
import { useCanEditCharacter } from '../../characters/permissions';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import {
  desktopVisibleChannelIdsAtom,
  mobileVisibleChannelIdsAtom,
  openChannelIdsAtom,
} from '../../state/view.atoms';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { LazyPresetEditor } from '../presets/LazyPresetEditor';
import type { PresetEditorHandle } from '../presets/PresetEditor';
import { CharacterAccessSummary } from './CharacterAccessFields';
import { CharacterArchiveButton } from './CharacterArchiveButton';
import { CharacterEditForm } from './CharacterEditForm';
import { CharacterEntryList } from './CharacterEntryList';
import {
  CharacterPortrait,
  portraitSourceFromEntry,
  resolvePortraitSource,
} from './CharacterPortrait';
import { CharacterPortraitEditor, type PendingPortraitCrop } from './CharacterPortraitEditor';
import { CharacterPortraitGallery } from './CharacterPortraitGallery';
import { CharacterPresetSection } from './CharacterPresetSection';
import { CharacterStateEditor, type CharacterStateEditorHandle } from './CharacterStateEditor';
import { CharacterUsageList } from './CharacterUsageList';
import { PORTRAIT_COMPONENT_TYPE, sortPortraitEntries } from './portrait';
import { sortAndInferLogChannels } from './state-mutations';
import { useCharacterMutations } from './useCharacterMutations';
import { useCharacterStateAdjuster } from './useCharacterStateAdjuster';

const WIDE_CHARACTER_VIEW_BREAKPOINT_PX = 640;

/** Re-renders only when the width crosses the breakpoint, not on every resize. */
const useIsWide = (ref: RefObject<HTMLElement | null>): boolean => {
  const [isWide, setIsWide] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el == null) return;
    const measure = () => setIsWide(el.clientWidth >= WIDE_CHARACTER_VIEW_BREAKPOINT_PX);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return isWide;
};

interface CharacterViewContentProps {
  spaceId: string;
  character: Character;
  entries: EntryComponentMatch[] | undefined;
  entriesLoading: boolean;
  entriesErrorCode?: string;
  canEdit: boolean;
  channels: readonly Channel[];
  logChannelId: string | null;
  onChangeLogChannelId: (channelId: string | null) => void;
  onEditStates?: (entryId: string | null) => void;
  presetSection: ReactNode;
  mainPortrait: ReactNode;
  portraitThumbStrip: ReactNode;
  identityMeta: ReactNode;
  descriptionBlock: (clamp: boolean) => ReactNode;
}

const CharacterViewContent: FC<CharacterViewContentProps> = ({
  spaceId,
  character,
  entries,
  entriesLoading,
  entriesErrorCode,
  canEdit,
  channels,
  logChannelId,
  onChangeLogChannelId,
  onEditStates,
  presetSection,
  mainPortrait,
  portraitThumbStrip,
  identityMeta,
  descriptionBlock,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isWide = useIsWide(containerRef);
  const [enteringEditor, setEnteringEditor] = useState(false);
  const {
    displayEntries,
    adjustValue,
    flush,
    pendingEntryIds,
    pendingBatchExpiresAt,
    justSaved,
    error: adjustError,
  } = useCharacterStateAdjuster({
    spaceId,
    character,
    entries,
    logChannelId,
  });

  const handleEditStates =
    onEditStates == null
      ? undefined
      : (entryId: string | null) => {
          if (enteringEditor) return;
          setEnteringEditor(true);
          void flush()
            .then((ok) => {
              if (ok) {
                onEditStates(entryId);
              }
            })
            .finally(() => {
              setEnteringEditor(false);
            });
        };

  const stateSection = (
    <CharacterEntryList
      entries={displayEntries}
      isLoading={entriesLoading}
      errorCode={entriesErrorCode}
      canEdit={canEdit}
      channels={channels}
      logChannelId={logChannelId}
      onChangeLogChannelId={onChangeLogChannelId}
      onEdit={handleEditStates}
      isEnteringEditor={enteringEditor}
      adjustValue={adjustValue}
      pendingEntryIds={pendingEntryIds}
      pendingBatchExpiresAt={pendingBatchExpiresAt}
      justSaved={justSaved}
      adjustError={adjustError}
    />
  );

  return (
    <div ref={containerRef}>
      {isWide ? (
        <div className="p-pane grid grid-cols-[13rem_minmax(0,1fr)] gap-4">
          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="group/portrait relative shrink-0 [&>div]:w-full">{mainPortrait}</div>
            {portraitThumbStrip}
            {identityMeta}
            <CharacterUsageList spaceId={spaceId} characterId={character.id} />
          </div>
          <div className="min-w-0 space-y-3">
            {stateSection}
            {presetSection}
            <div className="border-border-subtle border-t pt-2.5">{descriptionBlock(false)}</div>
          </div>
        </div>
      ) : (
        <div className="space-y-3 p-3.5">
          <div className="flex items-start gap-3">
            <div className="group/portrait relative shrink-0 [&>div]:w-24 @sm:[&>div]:w-28">
              {mainPortrait}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {identityMeta}
              {descriptionBlock(true)}
              {portraitThumbStrip}
            </div>
          </div>
          <div className="border-border-subtle space-y-3 border-t pt-2.5">
            {stateSection}
            {presetSection}
          </div>
          <CharacterUsageList spaceId={spaceId} characterId={character.id} />
        </div>
      )}
    </div>
  );
};

interface Props {
  spaceId: string;
  characterId: string;
}

type CharacterPaneState =
  | { type: 'VIEW' }
  | { type: 'EDIT_CHARACTER' }
  | { type: 'EDIT_STATES'; initialEntryId: string | null }
  | { type: 'EDIT_PRESET'; existingEntryId: string | null }
  | { type: 'EDIT_PORTRAITS'; returnTo: 'VIEW' | 'EDIT_CHARACTER' };

const ArchivedStatus: FC = () => (
  <div className="text-text-muted flex items-center gap-1 text-xs font-medium">
    <Archive className="h-4 w-4" />
    <FormattedMessage defaultMessage="Archived" />
  </div>
);

const CharacterAliasBadge: FC<{ alias: string }> = ({ alias }) => {
  const intl = useIntl();
  const { copied: showCopied, copy } = useCopyText();
  const { refs, floatingStyles } = useFloating({
    open: showCopied,
    placement: 'top',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);

  return (
    <>
      <Badge
        ref={setReference}
        title={intl.formatMessage({ defaultMessage: 'Click to copy' })}
        aria-label={intl.formatMessage({ defaultMessage: 'Copy alias {alias}' }, { alias })}
        onClick={() => void copy(alias)}
      >
        {alias}
      </Badge>
      <TooltipBox defaultStyle show={showCopied} ref={setFloating} style={floatingStyles}>
        <FormattedMessage defaultMessage="Copied" />
      </TooltipBox>
    </>
  );
};

const PaneCharacter: FC<Props> = ({ spaceId, characterId }) => {
  const intl = useIntl();
  const {
    data: character,
    error: characterError,
    isLoading: characterLoading,
  } = useQueryCharacter(spaceId, characterId);
  const {
    data: counterEntries,
    error: entriesError,
    isLoading: entriesLoading,
  } = useQueryEntriesByComponent(spaceId, character?.scopeId, COUNTER_COMPONENT_TYPE);
  const {
    data: portraitEntries,
    error: portraitEntriesError,
    isLoading: portraitEntriesLoading,
  } = useQueryEntriesByComponent(spaceId, character?.scopeId, PORTRAIT_COMPONENT_TYPE);
  const presetQuery = usePresetEntries(spaceId, character?.scopeId);
  const presets = useMemo(() => sortEntries(presetQuery.data), [presetQuery.data]);
  const stateVariables = useMemo(
    () => buildVariableEnv(entriesFromMatches(counterEntries ?? [])),
    [counterEntries],
  );
  const { data: channelList } = useQueryChannelList(spaceId);
  const { data: usages } = useQueryCharacterUsages(spaceId, characterId);
  const isMobile = useIsMobileViewport();
  const openChannelIds = useAtomValue(openChannelIdsAtom);
  const desktopVisibleChannelIds = useAtomValue(desktopVisibleChannelIdsAtom);
  const mobileVisibleChannelIds = useAtomValue(mobileVisibleChannelIdsAtom);
  const visibleChannelIds = isMobile ? mobileVisibleChannelIds : desktopVisibleChannelIds;
  const { data: currentUser } = useQueryCurrentUser();
  const canEditCharacter = useCanEditCharacter(character);
  const { editCharacter, setArchived } = useCharacterMutations(character);
  const resolvedTheme = useResolvedTheme();
  const lightOrDark = classifyLightOrDark(resolvedTheme);

  const [paneState, setPaneState] = useState<CharacterPaneState>({ type: 'VIEW' });
  const [portraitCrop, setPortraitCrop] = useState<PendingPortraitCrop | null>(null);
  const isCropping = paneState.type === 'EDIT_PORTRAITS' && portraitCrop != null;
  const [activePortraitId, setActivePortraitId] = useState<string | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [manualLogChannelId, setManualLogChannelId] = useState<string | null | undefined>(
    undefined,
  );
  const editorRef = useRef<CharacterStateEditorHandle | PresetEditorHandle | null>(null);

  const { sortedChannels, inferredChannelId } = useMemo(
    () =>
      sortAndInferLogChannels({
        accessPolicy: character?.accessPolicy,
        joinedChannels: (channelList ?? [])
          .filter((item) => item.member != null)
          .map((item) => item.channel),
        visibleChannelIds,
        openChannelIds,
        playedChannelIds: (usages ?? []).map((usage) => usage.channel.id),
      }),
    [channelList, character?.accessPolicy, openChannelIds, usages, visibleChannelIds],
  );
  const logChannelId = manualLogChannelId !== undefined ? manualLogChannelId : inferredChannelId;

  const sortedPortraits = useMemo(() => sortPortraitEntries(portraitEntries), [portraitEntries]);
  const activePortraitEntry =
    sortedPortraits.find((entry) => entry.id === activePortraitId) ?? sortedPortraits[0];

  if (characterLoading || character == null) {
    return (
      <PaneBox
        header={
          <PaneHeaderBox icon={<HatGlasses />}>
            <FormattedMessage defaultMessage="Character" />
          </PaneHeaderBox>
        }
      >
        {characterError ? (
          <div className="p-pane">
            <Failed
              code={characterError.code}
              title={<FormattedMessage defaultMessage="Failed to query character" />}
            />
          </div>
        ) : (
          <Loading />
        )}
      </PaneBox>
    );
  }

  const characterDisplayColor =
    character.color === ''
      ? currentUser == null
        ? undefined
        : computeColors(currentUser.id, parseGameColor(currentUser.defaultColor))[lightOrDark]
      : computeColors(character.id, parseGameColor(character.color))[lightOrDark];
  const characterNamePresentation =
    characterDisplayColor == null
      ? null
      : getNameColorPresentation(characterDisplayColor, resolvedTheme, { type: 'pane' });
  const openPortraitEditor = (returnTo: 'VIEW' | 'EDIT_CHARACTER') =>
    setPaneState({ type: 'EDIT_PORTRAITS', returnTo });

  const mainPortraitSource = resolvePortraitSource({
    isLoading: portraitEntriesLoading,
    failed: portraitEntriesError != null,
    entry: activePortraitEntry,
  });

  const isLongBio = character.description.length > 90 || character.description.includes('\n');

  const identityMeta = (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {character.archivedAt != null && <ArchivedStatus />}
          <CharacterAccessSummary
            spaceId={spaceId}
            accessPolicy={character.accessPolicy}
            accessChannelId={character.accessChannelId}
          />
        </div>
        {canEditCharacter && (
          <ButtonInline
            onClick={() => setPaneState({ type: 'EDIT_CHARACTER' })}
            small
            className="gap-1"
          >
            <Edit className="h-3 w-3" />
            <span>
              <FormattedMessage defaultMessage="Edit character" />
            </span>
          </ButtonInline>
        )}
      </div>
      <h2
        className={clsx(
          'truncate text-lg font-bold',
          characterNamePresentation?.useContrastPlate && [
            nameContrastPlateClassName,
            'inline-block rounded-sm px-2 py-0.5',
          ],
        )}
        style={
          characterNamePresentation == null ? undefined : { color: characterNamePresentation.color }
        }
      >
        {character.name}
      </h2>
      {character.aliases.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-text-muted text-[11px]">
            <FormattedMessage defaultMessage="Aliases" />:
          </span>
          {character.aliases.map((alias) => (
            <CharacterAliasBadge key={alias} alias={alias} />
          ))}
        </div>
      )}
    </div>
  );

  const portraitThumbStrip = sortedPortraits.length > 1 && (
    <div className="flex items-center gap-1 overflow-x-auto">
      {sortedPortraits.map((entry) => {
        const isCurrent = activePortraitEntry?.id === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            title={entryLabel(entry)}
            aria-label={entryLabel(entry)}
            aria-pressed={isCurrent}
            onClick={() => setActivePortraitId(entry.id)}
            className={clsx(
              'shrink-0 cursor-pointer rounded-lg p-1 transition-shadow focus-visible:outline-none [&_div]:w-9',
              isCurrent
                ? 'ring-border-focus ring-2 ring-inset'
                : 'focus-visible:ring-border-focus opacity-75 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-inset',
            )}
          >
            <CharacterPortrait
              spaceId={spaceId}
              characterName={character.name}
              source={portraitSourceFromEntry(entry)}
              size="popover"
              loading="lazy"
            />
          </button>
        );
      })}
    </div>
  );

  const descriptionBlock = (clamp: boolean) => (
    <div className="space-y-0.5">
      {character.description !== '' ? (
        <p
          className={clsx(
            'text-text-secondary text-xs leading-relaxed',
            clamp && isLongBio && !bioExpanded ? 'line-clamp-3' : 'whitespace-pre-line',
          )}
        >
          {clamp && isLongBio && !bioExpanded
            ? character.description.replaceAll(/\n+/g, ' ')
            : character.description}
        </p>
      ) : (
        <p className="text-text-muted text-xs">
          <FormattedMessage defaultMessage="No description yet." />
        </p>
      )}
      {clamp && isLongBio && (
        <button
          type="button"
          onClick={() => setBioExpanded((expanded) => !expanded)}
          className="text-text-link hover:text-text-link-hover cursor-pointer text-[11px] font-medium"
        >
          {bioExpanded ? (
            <FormattedMessage defaultMessage="Show less" />
          ) : (
            <FormattedMessage defaultMessage="Show more" />
          )}
        </button>
      )}
    </div>
  );

  const editPortraitOverlayButton = canEditCharacter && (
    <ButtonInline
      onClick={() => openPortraitEditor('VIEW')}
      aria-label={intl.formatMessage({ defaultMessage: 'Edit portraits' })}
      title={intl.formatMessage({ defaultMessage: 'Edit portraits' })}
      className="absolute top-1.5 left-1.5 z-10 opacity-0 shadow-xs transition-opacity group-focus-within/portrait:opacity-100 group-hover/portrait:opacity-100 focus-visible:opacity-100"
    >
      <Edit className="h-3 w-3" />
    </ButtonInline>
  );

  const handleSubViewBack = () => {
    if (isCropping) {
      setPortraitCrop(null);
    } else if (paneState.type === 'EDIT_PORTRAITS') {
      setPaneState({ type: paneState.returnTo });
    } else if (paneState.type === 'EDIT_STATES' || paneState.type === 'EDIT_PRESET') {
      if (editorRef.current != null) {
        editorRef.current.requestExit();
      } else {
        setPaneState({ type: 'VIEW' });
      }
    } else {
      setPaneState({ type: 'VIEW' });
    }
  };

  const operators =
    canEditCharacter && (paneState.type === 'VIEW' || paneState.type === 'EDIT_CHARACTER') ? (
      <CharacterArchiveButton
        character={character}
        onSetArchived={async (archived) => {
          await setArchived(archived);
          setPaneState({ type: 'VIEW' });
        }}
      />
    ) : null;

  const subViewBar =
    paneState.type !== 'VIEW' ? (
      <div className="flex items-center gap-2.5 px-3 pt-0.5 pb-1">
        <ButtonInline small onClick={handleSubViewBack} className="gap-1">
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>
            {isCropping ? (
              <FormattedMessage defaultMessage="Edit portraits" />
            ) : paneState.type === 'EDIT_PORTRAITS' && paneState.returnTo === 'EDIT_CHARACTER' ? (
              <FormattedMessage defaultMessage="Edit character" />
            ) : (
              <FormattedMessage defaultMessage="Character info" />
            )}
          </span>
        </ButtonInline>
        <h2 className="text-text-primary text-sm font-bold">
          {isCropping ? (
            <FormattedMessage defaultMessage="Crop Portrait" />
          ) : paneState.type === 'EDIT_CHARACTER' ? (
            <FormattedMessage defaultMessage="Edit character" />
          ) : paneState.type === 'EDIT_STATES' ? (
            <FormattedMessage defaultMessage="Edit states" />
          ) : paneState.type === 'EDIT_PRESET' ? (
            paneState.existingEntryId === null ? (
              <FormattedMessage defaultMessage="New preset" />
            ) : (
              <FormattedMessage defaultMessage="Edit preset" />
            )
          ) : (
            <FormattedMessage defaultMessage="Edit portraits" />
          )}
        </h2>
      </div>
    ) : null;

  return (
    <PaneBox
      scroll={
        paneState.type === 'EDIT_STATES' || paneState.type === 'EDIT_PRESET' ? 'children' : 'pane'
      }
      header={
        <PaneHeaderBox
          operators={operators}
          icon={isCropping ? <Crop /> : paneState.type === 'VIEW' ? <HatGlasses /> : <Edit />}
          subheader={subViewBar}
        >
          {character.name}
        </PaneHeaderBox>
      }
    >
      {paneState.type === 'EDIT_STATES' ? (
        <div className="pt-pane-header-fade flex h-full min-h-0 flex-col">
          <CharacterStateEditor
            ref={editorRef}
            spaceId={spaceId}
            character={character}
            entries={counterEntries}
            initialEntryId={paneState.initialEntryId}
            channels={sortedChannels}
            logChannelId={logChannelId}
            onChangeLogChannelId={setManualLogChannelId}
            onExit={() => setPaneState({ type: 'VIEW' })}
          />
        </div>
      ) : paneState.type === 'EDIT_PRESET' ? (
        <div className="pt-pane-header-fade flex h-full min-h-0 flex-col">
          <LazyPresetEditor
            ref={editorRef}
            spaceId={spaceId}
            scopeId={character.scopeId}
            existingEntryId={paneState.existingEntryId}
            presets={presets}
            variables={stateVariables}
            onExit={() => setPaneState({ type: 'VIEW' })}
          />
        </div>
      ) : paneState.type !== 'VIEW' ? (
        <div className={isCropping ? 'h-full' : 'space-y-3'}>
          {paneState.type === 'EDIT_PORTRAITS' && (
            <CharacterPortraitEditor
              spaceId={spaceId}
              scopeId={character.scopeId}
              characterName={character.name}
              portraitEntries={portraitEntries}
              portraitQueryFailed={portraitEntriesError != null}
              portraitQueryLoading={portraitEntriesLoading}
              crop={portraitCrop}
              onCropChange={setPortraitCrop}
            />
          )}
          {(paneState.type === 'EDIT_CHARACTER' ||
            (paneState.type === 'EDIT_PORTRAITS' && paneState.returnTo === 'EDIT_CHARACTER')) && (
            <div className={paneState.type === 'EDIT_PORTRAITS' ? 'hidden' : undefined}>
              <section className="p-pane border-border-subtle border-b">
                <h3 className="text-text-secondary mb-2 text-sm">
                  <FormattedMessage defaultMessage="Portraits" />
                </h3>
                <CharacterPortraitGallery
                  spaceId={spaceId}
                  characterName={character.name}
                  portraitEntries={portraitEntries}
                  isLoading={portraitEntriesLoading}
                  failed={portraitEntriesError != null}
                  onEdit={() => openPortraitEditor('EDIT_CHARACTER')}
                  editButtonMode="always"
                />
              </section>
              <CharacterEditForm
                character={character}
                fallbackColor={currentUser?.defaultColor}
                fallbackColorSeed={currentUser?.id}
                onCancel={() => setPaneState({ type: 'VIEW' })}
                onSave={editCharacter}
              />
            </div>
          )}
          {paneState.type !== 'EDIT_PORTRAITS' && (
            <div className="px-pane pb-pane">
              <CharacterUsageList spaceId={spaceId} characterId={character.id} />
            </div>
          )}
        </div>
      ) : (
        <CharacterViewContent
          spaceId={spaceId}
          character={character}
          entries={counterEntries}
          entriesLoading={entriesLoading}
          entriesErrorCode={entriesError?.code}
          canEdit={canEditCharacter}
          channels={sortedChannels}
          logChannelId={logChannelId}
          onChangeLogChannelId={setManualLogChannelId}
          onEditStates={
            canEditCharacter
              ? (initialEntryId) => setPaneState({ type: 'EDIT_STATES', initialEntryId })
              : undefined
          }
          presetSection={
            <CharacterPresetSection
              presets={presets}
              isLoading={presetQuery.data == null}
              errorCode={blockingError(presetQuery)?.code}
              onEdit={
                canEditCharacter
                  ? (existingEntryId) => setPaneState({ type: 'EDIT_PRESET', existingEntryId })
                  : undefined
              }
            />
          }
          mainPortrait={
            <>
              <CharacterPortrait
                spaceId={spaceId}
                characterName={character.name}
                source={mainPortraitSource}
                size="main"
              />
              {editPortraitOverlayButton}
            </>
          }
          portraitThumbStrip={portraitThumbStrip}
          identityMeta={identityMeta}
          descriptionBlock={descriptionBlock}
        />
      )}
    </PaneBox>
  );
};

export default PaneCharacter;
