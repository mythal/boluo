export interface NoteImage {
  readonly assetId: string;
  readonly description: string;
  /** In CSS pixels. Null shows the image in its own size. */
  readonly width: number | null;
}

const IMAGE_LINE =
  /^\s*!\[((?:\\[^\n]|[^\\\]\n])*)\]\(asset:([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\)\s*$/i;
const DESCRIPTION_AND_WIDTH = /^((?:\\[^\n]|[^\\\n])*)\|([1-9]\d{0,3})$/;

const escapeDescription = (description: string): string =>
  description.replace(/\s*[\r\n]\s*/g, ' ').replace(/[\\\]|]/g, '\\$&');

const unescapeDescription = (written: string): string => written.replace(/\\([\\\]|])/g, '$1');

export const parseImageLine = (line: string): NoteImage | null => {
  const match = IMAGE_LINE.exec(line);
  if (match == null) return null;
  const [, written = '', assetId = ''] = match;
  const [, description = written, width] = DESCRIPTION_AND_WIDTH.exec(written) ?? [];
  return {
    assetId: assetId.toLowerCase(),
    description: unescapeDescription(description),
    width: width === undefined ? null : Number(width),
  };
};

/** Line breaks in the description become spaces, since an image is a single line. */
export const formatImageLine = ({ assetId, description, width }: NoteImage): string => {
  const suffix = width === null ? '' : `|${width}`;
  return `![${escapeDescription(description)}${suffix}](asset:${assetId})`;
};
