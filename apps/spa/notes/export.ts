import { safeFileName } from '@boluo/utils/files';
import { downloadBlob } from '../grid-maps/download';

export const downloadNote = (title: string, untitled: string, text: string): void =>
  downloadBlob(
    new Blob([text], { type: 'text/markdown;charset=utf-8' }),
    `${safeFileName(title, untitled)}.md`,
  );
