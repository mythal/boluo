import Edit from '@boluo/icons/Edit';
import MoundShovel from '@boluo/icons/MoundShovel';
import RotateCcw from '@boluo/icons/RotateCcw';
import type { NoteImage } from '@boluo/note';
import { createLocalNoteText } from '@boluo/note/content';
import { NoteEditor, type NoteEditorHandle } from '@boluo/note/editor';
import { Button } from '@boluo/ui/Button';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import clsx from 'clsx';
import { type FC, useCallback, useRef, useState } from 'react';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import type { NoteSandboxPane } from '../../state/pane-specs';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneHeaderMoreButton } from '../PaneHeaderMoreButton';
import { ImagePreviewProvider } from '../pane-channel/ImagePreviewOverlay';
import { CopyTextButton } from './CopyTextButton';
import { ExportNoteButton } from './ExportNoteButton';
import { NoteImageView } from './NoteImageView';
import { NoteToolbar } from './NoteToolbar';

type LocalNoteText = ReturnType<typeof createLocalNoteText>;

// Sub-pane navigation unmounts the editor but keeps the pane data in history.
const sessions = new WeakMap<NoteSandboxPane, LocalNoteText>();

const sampleNoteText = (intl: IntlShape): string =>
  [
    `# ${intl.formatMessage({ defaultMessage: 'Scratchpad' })}`,
    intl.formatMessage({
      defaultMessage:
        'Try **bold**, *italic*, ***both***, ~~strikethrough~~, ||spoiler||, and `inline code`, or add [named links](https://example.com) and plain URLs: https://example.com',
    }),
    '',
    `## ${intl.formatMessage({ defaultMessage: 'Lists' })}`,
    `- ${intl.formatMessage({ defaultMessage: 'Use `-`, `*`, or `+` for bullets' })}`,
    `  - ${intl.formatMessage({ defaultMessage: 'Press Tab to indent nested items' })}`,
    `1. ${intl.formatMessage({ defaultMessage: 'Use `1.` or `1)` for numbered lists' })}`,
    `2. ${intl.formatMessage({ defaultMessage: 'Press Shift+Tab to outdent' })}`,
    '',
    `### ${intl.formatMessage({ defaultMessage: 'Quotes & code blocks' })}`,
    "> God's in his heaven. All's right with the world.",
    '',
    '```',
    intl.formatMessage({ defaultMessage: '# Marks inside code blocks stay plain text' }),
    intl.formatMessage({
      defaultMessage: 'In real notes, paste or drop images, or edit the line:',
    }),
    '![map|400](asset:00000000-0000-0000-0000-000000000000)',
    '```',
  ].join('\n');

const PaneNoteSandbox: FC<{ pane: NoteSandboxPane }> = ({ pane }) => {
  const intl = useIntl();
  const title = intl.formatMessage({ defaultMessage: 'Scratchpad' });
  const editLabel = intl.formatMessage({ defaultMessage: 'Edit' });
  const [ytext, setYtext] = useState<LocalNoteText>(() => {
    const existing = sessions.get(pane);
    if (existing !== undefined) return existing;
    const created = createLocalNoteText(sampleNoteText(intl));
    sessions.set(pane, created);
    return created;
  });
  const [generation, setGeneration] = useState(0);
  const [editing, setEditing] = useState(true);
  const [menu, setMenu] = useState<'reset' | 'more' | null>(null);
  const editorRef = useRef<NoteEditorHandle>(null);

  const readText = () => ytext.toJSON();
  const renderImage = useCallback(
    (image: NoteImage) => <NoteImageView spaceId={pane.spaceId} image={image} />,
    [pane.spaceId],
  );

  const reset = () => {
    const fresh = createLocalNoteText(sampleNoteText(intl));
    sessions.set(pane, fresh);
    setYtext(fresh);
    setGeneration((value) => value + 1);
    setEditing(true);
    setMenu(null);
  };

  return (
    <PaneBox
      header={
        <PaneHeaderBox
          icon={<MoundShovel />}
          operators={
            <>
              <PaneHeaderButton
                active={editing}
                onClick={() => setEditing((value) => !value)}
                aria-label={editLabel}
                title={editLabel}
              >
                <Edit />
                <span className="hidden text-xs @md:inline">
                  <FormattedMessage defaultMessage="Edit" />
                </span>
              </PaneHeaderButton>
              <PaneHeaderButton
                aria-label={intl.formatMessage({ defaultMessage: 'Reset scratchpad' })}
                active={menu === 'reset'}
                onClick={() => setMenu(menu === 'reset' ? null : 'reset')}
              >
                <RotateCcw />
                <span className="hidden @xl:inline">
                  <FormattedMessage defaultMessage="Reset" />
                </span>
              </PaneHeaderButton>
              <PaneHeaderMoreButton
                on={menu === 'more'}
                toggle={() => setMenu(menu === 'more' ? null : 'more')}
              />
            </>
          }
          subheader={
            <>
              {menu === 'reset' && (
                <div className="px-pane flex flex-wrap items-center gap-2 py-2 text-sm">
                  <FormattedMessage defaultMessage="Reset the scratchpad and discard your edits?" />
                  <Button small onClick={() => setMenu(null)}>
                    <FormattedMessage defaultMessage="Cancel" />
                  </Button>
                  <Button small variant="danger" onClick={reset}>
                    <FormattedMessage defaultMessage="Reset" />
                  </Button>
                </div>
              )}
              {menu === 'more' && (
                <div className="px-pane flex flex-wrap gap-1.5 pt-1 pb-3">
                  <ExportNoteButton title={title} readText={readText} />
                  <CopyTextButton readText={readText} />
                </div>
              )}
              {editing && <NoteToolbar editorRef={editorRef} />}
            </>
          }
        >
          <FormattedMessage defaultMessage="Scratchpad" />
          <span className="text-text-muted ml-2 text-xs font-normal">
            <FormattedMessage defaultMessage="Edits won’t be saved" />
          </span>
        </PaneHeaderBox>
      }
    >
      <ImagePreviewProvider>
        <div className="pb-pane">
          <NoteEditor
            key={generation}
            ref={editorRef}
            ytext={ytext}
            label={intl.formatMessage({ defaultMessage: 'Content of the note' })}
            readOnly={!editing}
            placeholder={
              editing
                ? intl.formatMessage({ defaultMessage: 'Write something…' })
                : intl.formatMessage({ defaultMessage: 'This note is empty.' })
            }
            renderImage={renderImage}
            className={clsx(
              '[--note-padding-x:var(--spacing-pane)]',
              !editing
                ? 'ring-border-focus has-[.cm-content:focus-visible]:ring-2 has-[.cm-content:focus-visible]:ring-inset'
                : '[&_.cm-content]:min-h-64!',
            )}
          />
        </div>
      </ImagePreviewProvider>
    </PaneBox>
  );
};

export default PaneNoteSandbox;
