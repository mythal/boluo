import Bold from '@boluo/icons/Bold';
import CodeXml from '@boluo/icons/CodeXml';
import EyeOff from '@boluo/icons/EyeOff';
import Heading1 from '@boluo/icons/Heading1';
import Heading2 from '@boluo/icons/Heading2';
import Heading3 from '@boluo/icons/Heading3';
import ImagePlus from '@boluo/icons/ImagePlus';
import Italic from '@boluo/icons/Italic';
import Link from '@boluo/icons/Link';
import List from '@boluo/icons/List';
import ListOrdered from '@boluo/icons/ListOrdered';
import Redo2 from '@boluo/icons/Redo2';
import Strikethrough from '@boluo/icons/Strikethrough';
import TextQuote from '@boluo/icons/TextQuote';
import Undo2 from '@boluo/icons/Undo2';
import {
  FORMAT_KEYS,
  type NoteEditorHandle,
  type NoteFormat,
  REDO_KEY,
  UNDO_KEY,
} from '@boluo/note/editor';
import type { NotePosition } from '@boluo/note';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { Tooltip } from '@boluo/ui/Tooltip';
import { type ChangeEvent, type FC, type ReactNode, type RefObject, useRef } from 'react';
import { useIntl } from 'react-intl';
import { supportedMediaType } from '../../media';
import { describeShortcut } from '../../notes/shortcut';

interface ToolButtonProps {
  label: string;
  shortcut?: string;
  icon: ReactNode;
  onClick: () => void;
}

const ToolButton: FC<ToolButtonProps> = ({ label, shortcut, icon, onClick }) => {
  const keys = shortcut === undefined ? null : describeShortcut(shortcut);
  return (
    <Tooltip
      placement="bottom"
      content={
        <>
          {label}
          {keys !== null && <span className="text-tooltip-text-secondary ml-2">{keys}</span>}
        </>
      }
    >
      <PaneHeaderButton
        aria-label={keys === null ? label : `${label} (${keys})`}
        className="justify-center pointer-coarse:h-10 pointer-coarse:w-9"
        onClick={onClick}
      >
        {icon}
      </PaneHeaderButton>
    </Tooltip>
  );
};

const Separator: FC = () => (
  <span aria-hidden className="bg-border-subtle mx-0.5 h-5 w-px shrink-0" />
);

interface Props {
  editorRef: RefObject<NoteEditorHandle | null>;
  onInsertFiles?: (files: readonly File[], position: NotePosition) => void;
}

export const NoteToolbar: FC<Props> = ({ editorRef, onInsertFiles }) => {
  const intl = useIntl();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatButton = (format: NoteFormat, label: string, icon: ReactNode) => (
    <ToolButton
      label={label}
      shortcut={FORMAT_KEYS[format]}
      icon={icon}
      onClick={() => editorRef.current?.format(format)}
    />
  );
  const heading = (level: number) =>
    intl.formatMessage({ defaultMessage: 'Heading {level}' }, { level });

  const handleFiles = ({ target }: ChangeEvent<HTMLInputElement>) => {
    const editor = editorRef.current;
    if (editor !== null && onInsertFiles !== undefined) {
      onInsertFiles([...(target.files ?? [])], editor.insertPosition());
    }
    target.value = '';
  };

  return (
    <div
      role="group"
      aria-label={intl.formatMessage({ defaultMessage: 'Formatting' })}
      // Taking the focus from the text would close the keyboard of a phone.
      onMouseDown={(event) => event.preventDefault()}
      className="px-pane flex items-center gap-0.5 pb-1"
    >
      {/* Fades out at the end to show that there is more. */}
      <div className="-ml-2 flex min-w-0 grow items-center gap-0.5 overflow-x-auto mask-r-from-[calc(100%-1.5rem)] p-0.5 pr-6">
        {formatButton('Bold', intl.formatMessage({ defaultMessage: 'Bold' }), <Bold />)}
        {formatButton('Italic', intl.formatMessage({ defaultMessage: 'Italic' }), <Italic />)}
        {formatButton(
          'Strikethrough',
          intl.formatMessage({ defaultMessage: 'Strikethrough' }),
          <Strikethrough />,
        )}
        {formatButton('Spoiler', intl.formatMessage({ defaultMessage: 'Spoiler' }), <EyeOff />)}
        <Separator />
        {formatButton('Heading1', heading(1), <Heading1 />)}
        {formatButton('Heading2', heading(2), <Heading2 />)}
        {formatButton('Heading3', heading(3), <Heading3 />)}
        <Separator />
        {onInsertFiles !== undefined && (
          <ToolButton
            label={intl.formatMessage({ defaultMessage: 'Insert image' })}
            icon={<ImagePlus />}
            onClick={() => fileInputRef.current?.click()}
          />
        )}
        {formatButton(
          'BulletList',
          intl.formatMessage({ defaultMessage: 'Bulleted list' }),
          <List />,
        )}
        {formatButton(
          'OrderedList',
          intl.formatMessage({ defaultMessage: 'Numbered list' }),
          <ListOrdered />,
        )}
        {formatButton('Quote', intl.formatMessage({ defaultMessage: 'Quote' }), <TextQuote />)}
        <Separator />
        {formatButton('Link', intl.formatMessage({ defaultMessage: 'Link' }), <Link />)}
        {formatButton('Code', intl.formatMessage({ defaultMessage: 'Code' }), <CodeXml />)}
      </div>
      <Separator />
      <ToolButton
        label={intl.formatMessage({ defaultMessage: 'Undo' })}
        shortcut={UNDO_KEY}
        icon={<Undo2 />}
        onClick={() => editorRef.current?.undo()}
      />
      <ToolButton
        label={intl.formatMessage({ defaultMessage: 'Redo' })}
        shortcut={REDO_KEY}
        icon={<Redo2 />}
        onClick={() => editorRef.current?.redo()}
      />
      {onInsertFiles !== undefined && (
        <input
          ref={fileInputRef}
          type="file"
          accept={supportedMediaType.join(',')}
          multiple
          hidden
          onChange={handleFiles}
        />
      )}
    </div>
  );
};
