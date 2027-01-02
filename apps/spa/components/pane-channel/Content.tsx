import { ChatLink } from './ChatLink';
import { ComponentReport } from './ComponentReport';
import { MessageComponentChanges } from './MessageComponentChanges';
import clsx from 'clsx';
import { memo, type ReactNode, useMemo, type MouseEventHandler } from 'react';
import type { Entity, Entities, EvaluatedExpr } from '@boluo/api';
import { ScriptOutcomesContext } from '@boluo/ui/entities/script-outcome';
import { useChannel } from '../../hooks/useChannel';
import { rolledScripts } from '../../script-rolls/evaluate';
import { resolveEntities } from '../../script-rolls/state-changes';
import { useScriptStates } from '../../script-rolls/useScriptStates';
import { EntityExpr } from '@boluo/ui/entities/EntityExpr';
import { EntityEvaluatedExpr } from '@boluo/ui/entities/EntityEvaluatedExpr';
import { ZERO_WIDTH_SPACE } from '../../const';
import { EntityCode } from '@boluo/ui/entities/EntityCode';
import { EntityCodeBlock } from '@boluo/ui/entities/EntityCodeBlock';
import { EntityEmphasis } from '@boluo/ui/entities/EntityEmphasis';
import { EntitySpoiler } from '@boluo/ui/entities/EntitySpoiler';
import { EntityStrike } from '@boluo/ui/entities/EntityStrike';
import { EntityStrong } from '@boluo/ui/entities/EntityStrong';
import { PartialPresetCall } from '@boluo/ui/entities/PartialPresetCall';
import type { TextHighlight } from '@boluo/ui/entities/HighlightedText';
import type { PartialCall } from '@boluo/interpreter';
import { EntityText } from '@boluo/ui/entities/EntityText';
import { EntityStrongEmphasis } from '@boluo/ui/entities/EntityStrongEmphasis';
import { EntityUnknown } from '@boluo/ui/entities/EntityUnknown';

interface Props {
  source: string;
  entities: Entities;
  isAction: boolean;
  isArchived: boolean;
  isPreview?: boolean;
  partialCalls?: readonly PartialCall[];
  highlights?: readonly TextHighlight[];
  message?: { id: string; rev?: number; hasEntryEffects: boolean };
  seed?: number[];
  nameNode: ReactNode;
  inGameIndicator?: ReactNode;
  onDoubleClick?: MouseEventHandler<HTMLSpanElement>;
  onContextMenu?: MouseEventHandler<HTMLSpanElement>;
}

export const Content = memo<Props>(
  ({
    source,
    entities,
    isAction,
    isArchived,
    nameNode,
    inGameIndicator,
    message,
    isPreview = false,
    partialCalls,
    highlights,
    seed,
    onContextMenu,
    onDoubleClick,
  }: Props) => {
    const spaceId = useChannel()?.spaceId;
    const isRolled = seed != null && seed.length === 4;
    const scripts = useMemo(
      () => (isRolled ? rolledScripts(entities, seed) : []),
      [entities, isRolled, seed],
    );
    const scriptOutcomes = useScriptStates(spaceId, scripts);
    const hasEntryEffects = message?.hasEntryEffects ?? false;
    const evaluatedEntities: Array<Entity | EvaluatedExpr> = useMemo(
      () =>
        isRolled ? resolveEntities(entities, seed, scriptOutcomes.read, hasEntryEffects) : entities,
      [entities, isRolled, seed, scriptOutcomes, hasEntryEffects],
    );
    const entityNodeList = useMemo(() => {
      if (evaluatedEntities.length === 0) {
        return <span>{ZERO_WIDTH_SPACE}</span>;
      }
      const nodeList = [];
      nodeList.push(
        ...evaluatedEntities.map((entity) => {
          const key = entity.start;
          switch (entity.type) {
            case 'ComponentReport': {
              const report =
                entity.report.type === 'Change' && !isPreview && message?.hasEntryEffects ? (
                  <MessageComponentChanges
                    key={key}
                    messageId={message.id}
                    messageRevision={message.rev}
                    entity={entity}
                    source={source}
                  />
                ) : (
                  <ComponentReport key={key} entity={entity} source={source} preview={isPreview} />
                );
              // Below the command text that shows the rolls.
              return evaluatedEntities.length > 1 ? (
                <span key={key} className="mt-1.5 block">
                  {report}
                </span>
              ) : (
                report
              );
            }
            case 'Text': {
              const call = partialCalls?.find(({ start }) => start === entity.start);
              if (call) return <PartialPresetCall key={key} call={call} />;
              return (
                <EntityText key={key} source={source} entity={entity} highlights={highlights} />
              );
            }
            case 'Link':
              return <ChatLink key={key} source={source} entity={entity} spaceId={spaceId} />;
            case 'StrongEmphasis':
              return (
                <EntityStrongEmphasis
                  key={key}
                  source={source}
                  entity={entity}
                  highlights={highlights}
                  isAction={isAction}
                />
              );
            case 'Strong':
              return (
                <EntityStrong key={key} source={source} entity={entity} highlights={highlights} />
              );
            case 'Emphasis':
              return (
                <EntityEmphasis
                  key={key}
                  source={source}
                  entity={entity}
                  highlights={highlights}
                  isAction={isAction}
                />
              );
            case 'Strike':
              return (
                <EntityStrike key={key} source={source} entity={entity} highlights={highlights} />
              );
            case 'Spoiler':
              return <EntitySpoiler key={key} source={source} entity={entity} />;
            case 'Code':
              return <EntityCode key={key} source={source} entity={entity} />;
            case 'CodeBlock':
              return <EntityCodeBlock key={key} source={source} entity={entity} />;
            case 'Expr':
              return <EntityExpr key={key} source={source} entity={entity} />;
            case 'EvaluatedExpr':
              return <EntityEvaluatedExpr key={key} source={source} entity={entity} />;
            default:
              return <EntityUnknown key={key} />;
          }
        }),
      );
      if (source[source.length - 1] === '\n') {
        // Add a space to prevent the last line from being collapsed
        nodeList.push(<span key="space">{ZERO_WIDTH_SPACE}</span>);
      }
      return nodeList;
    }, [
      evaluatedEntities,
      source,
      isAction,
      message,
      isPreview,
      partialCalls,
      highlights,
      spaceId,
    ]);
    return (
      <span
        className={clsx(
          'Content relative wrap-break-word whitespace-pre-wrap',
          isArchived ? 'decoration-text-secondary decoration-opacity-50 line-through' : '',
          isAction ? 'italic' : '',
        )}
        onContextMenu={onContextMenu}
        onDoubleClick={onDoubleClick}
      >
        {isAction && inGameIndicator != null && (
          <span className="mr-1 inline-flex align-[-0.15em] not-italic">{inGameIndicator}</span>
        )}
        {isAction && <span className="text-text-muted mr-1">*</span>}
        {isAction && nameNode}
        <ScriptOutcomesContext value={scriptOutcomes}>{entityNodeList}</ScriptOutcomesContext>
      </span>
    );
  },
);
Content.displayName = 'Content';
