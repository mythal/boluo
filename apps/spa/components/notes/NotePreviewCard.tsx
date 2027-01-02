import { useQueryDocumentPreview } from '@boluo/hooks/useQueryDocumentPreview';
import NotebookText from '@boluo/icons/NotebookText';
import PictureInPicture2 from '@boluo/icons/PictureInPicture2';
import {
  extractNotePreview,
  type HeadingLevel,
  type NoteImage,
  type PreviewBlock,
  type PreviewInline,
} from '@boluo/note';
import { Button } from '@boluo/ui/Button';
import clsx from 'clsx';
import {
  type FC,
  Fragment,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useLiveNotePreview } from '../../documents/useLiveNotePreview';
import { useIsPaneDocked } from '../../hooks/useOpenPane';
import type { KeywordDocument } from '../../documents/keywords';
import { preloadPaneNote } from '../pane-note/loadPaneNote';
import { NoteTitle } from './NoteTitle';
import { useImageSourceFallback, useNoteImage } from './useNoteImage';

const BULLETS = ['•', '◦', '▪'] as const;

const HEADING_CLASSES: Record<HeadingLevel, string> = {
  1: 'text-base font-bold leading-snug',
  2: 'text-sm font-bold leading-snug',
  3: 'text-sm font-semibold leading-snug text-text-secondary',
};

const CLIP_FADE_MASK = { maskImage: 'linear-gradient(to top, transparent, black 2lh)' } as const;
const TAIL_FADE_MASK = { maskImage: 'linear-gradient(to top, transparent, black 1.75lh)' } as const;
const TEASER_FADE_MASK = {
  maskImage: 'linear-gradient(to top, transparent, rgb(0 0 0 / 0.75) 1.5lh)',
} as const;
const IMAGE_CROP_MASK = {
  maskImage: 'linear-gradient(to top, transparent, black 1.75rem)',
} as const;

const PreviewSpoiler: FC<{ text: string; interactive: boolean }> = ({ text, interactive }) => {
  const intl = useIntl();
  const [revealed, setRevealed] = useState(false);

  if (revealed) {
    return <span className="bg-surface-muted rounded-xs px-0.5">{text}</span>;
  }

  if (!interactive) {
    return (
      <span className="bg-text-primary/85 rounded-xs px-0.5 text-transparent select-none">
        <span aria-hidden="true">{text}</span>
      </span>
    );
  }

  const reveal = () => setRevealed(true);
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={intl.formatMessage({ defaultMessage: 'Spoiler, click to reveal' })}
      onClick={reveal}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          reveal();
        }
      }}
      className="bg-text-primary/85 hover:bg-text-primary/75 focus-visible:ring-border-focus cursor-pointer rounded-xs px-0.5 text-transparent transition-colors select-none focus-visible:ring-2 focus-visible:outline-none"
    >
      <span aria-hidden="true">{text}</span>
    </span>
  );
};

const InlineContent: FC<{ content: readonly PreviewInline[]; interactive?: boolean }> = ({
  content,
  interactive = true,
}) => (
  <>
    {content.map((segment) => {
      switch (segment.type) {
        case 'Text':
          return <Fragment key={segment.offset}>{segment.text}</Fragment>;
        case 'Strong':
          return (
            <strong key={segment.offset} className="font-bold">
              {segment.text}
            </strong>
          );
        case 'Emphasis':
          return (
            <em key={segment.offset} className="italic">
              {segment.text}
            </em>
          );
        case 'StrongEmphasis':
          return (
            <strong key={segment.offset} className="font-bold italic">
              {segment.text}
            </strong>
          );
        case 'Strike':
          return (
            <del key={segment.offset} className="line-through">
              {segment.text}
            </del>
          );
        case 'Spoiler':
          return (
            <PreviewSpoiler key={segment.offset} text={segment.text} interactive={interactive} />
          );
        case 'Code':
          return (
            <code
              key={segment.offset}
              className="bg-surface-muted border-border-default rounded-xs border px-1 font-mono text-[0.9em]"
            >
              {segment.text}
            </code>
          );
        case 'Link':
          return interactive ? (
            <a
              key={segment.offset}
              href={segment.href}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              {segment.text}
            </a>
          ) : (
            <span key={segment.offset} className="underline underline-offset-2">
              {segment.text}
            </span>
          );
      }
    })}
  </>
);

const PreviewBlockView: FC<{ block: PreviewBlock; interactive?: boolean }> = ({
  block,
  interactive = true,
}) => {
  switch (block.type) {
    case 'Heading':
      return (
        <div className={clsx(HEADING_CLASSES[block.level], 'wrap-break-word')}>
          <InlineContent content={block.content} interactive={interactive} />
        </div>
      );
    case 'Paragraph':
      return (
        <p className="wrap-break-word">
          <InlineContent content={block.content} interactive={interactive} />
        </p>
      );
    case 'Quote':
      return (
        <blockquote className="border-border-strong text-text-secondary border-l-[3px] pl-2.5 wrap-break-word">
          <InlineContent content={block.content} interactive={interactive} />
        </blockquote>
      );
    case 'ListItem':
      return (
        <div
          className="flex items-baseline gap-1.5 wrap-break-word"
          style={block.depth > 0 ? { paddingLeft: `${block.depth * 1.25}em` } : undefined}
        >
          <span className="text-text-secondary shrink-0 tabular-nums select-none">
            {block.ordered ? block.marker : BULLETS[block.depth % BULLETS.length]}
          </span>
          <span className="min-w-0 flex-1">
            <InlineContent content={block.content} interactive={interactive} />
          </span>
        </div>
      );
    case 'CodeBlock':
      return (
        <pre className="bg-surface-muted border-border-default overflow-x-auto rounded-xs border px-2 py-1 font-mono text-xs leading-normal">
          <code>{block.code}</code>
        </pre>
      );
    case 'Image':
      return (
        <div className="text-text-secondary text-sm" title={block.image.description || undefined}>
          [<FormattedMessage defaultMessage="Image" />]
        </div>
      );
  }
};

const ImageFallback: FC<{ deleted?: boolean; matchHeight: boolean }> = ({
  deleted = false,
  matchHeight,
}) => {
  const box = (
    <div
      className={clsx(
        'text-text-muted flex items-center justify-center rounded-xs border px-2 text-center text-xs',
        matchHeight ? 'h-full max-h-24 w-full' : 'h-20 w-24 shrink-0',
        deleted ? 'border-border-strong border-dashed' : 'border-border-default bg-surface-muted',
      )}
    >
      {deleted ? (
        <FormattedMessage defaultMessage="Image deleted" />
      ) : (
        <>
          [<FormattedMessage defaultMessage="Image" />]
        </>
      )}
    </div>
  );
  if (!matchHeight) return box;
  return (
    <div className="relative w-28 shrink-0">
      <div className="absolute inset-x-0 top-0 bottom-0 max-h-24">{box}</div>
    </div>
  );
};

const useMeasureOnResize = (
  ref: RefObject<HTMLDivElement | null>,
  measure: () => void,
  contentKey?: string,
) => {
  useEffect(() => {
    const element = ref.current;
    if (element == null) return;
    const raf = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [ref, contentKey, measure]);
};

const MediaThumbnail: FC<{
  thumbnailUrl: string;
  originalUrl: string;
  alt: string;
  matchHeight: boolean;
}> = ({ thumbnailUrl, originalUrl, alt, matchHeight }) => {
  const [loaded, setLoaded] = useState(false);
  const [isCropped, setIsCropped] = useState(false);
  const { source, tryNextSource } = useImageSourceFallback(thumbnailUrl, originalUrl);
  const clipRef = useRef<HTMLDivElement>(null);
  const naturalSizeRef = useRef<{ width: number; height: number } | null>(null);

  const updateCropped = useCallback(() => {
    const clip = clipRef.current;
    const size = naturalSizeRef.current;
    if (!matchHeight || clip == null || size == null || size.width === 0) {
      setIsCropped(false);
      return;
    }
    const renderedHeight = (size.height / size.width) * clip.clientWidth;
    setIsCropped(renderedHeight > clip.clientHeight + 2);
  }, [matchHeight]);

  useMeasureOnResize(clipRef, updateCropped);

  if (source === undefined) return <ImageFallback matchHeight={matchHeight} />;

  if (!matchHeight) {
    return (
      <div className="relative shrink-0">
        {!loaded && <div className="bg-surface-muted h-24 w-28 rounded-xs" />}
        <img
          src={source}
          alt={alt}
          className={
            loaded
              ? 'block h-auto max-h-48 w-auto max-w-32 rounded-xs object-contain'
              : 'pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0'
          }
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            tryNextSource();
          }}
        />
      </div>
    );
  }

  return (
    <div className="relative w-28 shrink-0">
      <div
        ref={clipRef}
        className="absolute inset-x-0 top-0 bottom-0 max-h-56 overflow-hidden rounded-xs"
        style={isCropped ? IMAGE_CROP_MASK : undefined}
      >
        {!loaded && <div className="bg-surface-muted h-full max-h-24 w-full rounded-xs" />}
        <img
          src={source}
          alt={alt}
          className={
            loaded
              ? 'block h-auto w-full rounded-xs'
              : 'pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0'
          }
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
            naturalSizeRef.current = { width: naturalWidth, height: naturalHeight };
            setLoaded(true);
            updateCropped();
          }}
          onError={() => {
            naturalSizeRef.current = null;
            setLoaded(false);
            setIsCropped(false);
            tryNextSource();
          }}
        />
      </div>
    </div>
  );
};

const NotePreviewImage: FC<{ spaceId: string; image: NoteImage; matchHeight: boolean }> = ({
  spaceId,
  image,
  matchHeight,
}) => {
  const intl = useIntl();
  const state = useNoteImage(spaceId, image, 'small');
  switch (state.type) {
    case 'Loading':
      return matchHeight ? (
        <div className="relative w-28 shrink-0">
          <div className="bg-surface-muted absolute inset-x-0 top-0 bottom-0 max-h-24 rounded-xs" />
        </div>
      ) : (
        <div className="bg-surface-muted h-24 w-28 shrink-0 rounded-xs" />
      );
    case 'Deleted':
      return <ImageFallback deleted matchHeight={matchHeight} />;
    case 'Failed':
      return <ImageFallback matchHeight={matchHeight} />;
    case 'Ready':
      return (
        <MediaThumbnail
          key={state.mediaId}
          thumbnailUrl={state.thumbnailUrl}
          originalUrl={state.originalUrl}
          alt={image.description || intl.formatMessage({ defaultMessage: 'Image' })}
          matchHeight={matchHeight}
        />
      );
  }
};

const useIsClipped = (ref: RefObject<HTMLDivElement | null>, contentKey: string): boolean => {
  const [isClipped, setIsClipped] = useState(false);
  const update = useCallback(() => {
    const el = ref.current;
    setIsClipped(el != null && el.scrollHeight > el.clientHeight + 2);
  }, [ref]);

  useMeasureOnResize(ref, update, contentKey);

  return isClipped;
};

interface Props {
  spaceId: string;
  note: KeywordDocument;
  onOpen: () => void;
  onOpenFloating: () => void;
}

export const NotePreviewCard: FC<Props> = ({ spaceId, note, onOpen, onOpenFloating }) => {
  useEffect(preloadPaneNote, []);
  const intl = useIntl();
  const isDocked = useIsPaneDocked({ type: 'NOTE', spaceId, documentId: note.id });
  const liveText = useLiveNotePreview(spaceId, note.id);
  const { data: preview, isLoading: isFetching } = useQueryDocumentPreview(
    spaceId,
    note.id,
    liveText === null,
  );
  const text = liveText ?? (preview?.kind === 'NOTE' ? preview.text : null);
  const isLoading = liveText === null && isFetching;
  const parsed = useMemo(() => (text == null ? null : extractNotePreview(text)), [text]);
  const firstImage = parsed?.firstImage ?? null;
  const hasBody = parsed != null && parsed.blocks.length > 0;
  const openFloatLabel = intl.formatMessage({ defaultMessage: 'Open in floating window' });

  const bodyRef = useRef<HTMLDivElement>(null);
  const isClipped = useIsClipped(bodyRef, text ?? '');
  const fadeLastBlock = !isClipped && parsed != null && parsed.truncated && parsed.teaser == null;

  return (
    <div
      className={clsx(
        'text-text-primary leading-relaxed',
        firstImage != null
          ? clsx(
              'flex max-w-[min(31rem,calc(100vw-2.5rem))] gap-3',
              hasBody ? 'min-h-20 items-stretch' : 'items-start',
            )
          : 'max-w-[min(25rem,calc(100vw-2.5rem))]',
      )}
    >
      {firstImage != null && (
        <NotePreviewImage spaceId={spaceId} image={firstImage} matchHeight={hasBody} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onOpen}
            className="focus-visible:outline-border-focus group flex min-w-0 cursor-pointer items-center gap-1.5 rounded-xs pt-0.5 text-left font-bold hover:underline focus-visible:outline-2"
          >
            <NotebookText className="text-text-muted group-hover:text-text-primary shrink-0" />
            <span className="min-w-0 wrap-break-word">
              <NoteTitle title={note.title} />
            </span>
          </button>
          {!isDocked && (
            <Button
              small
              aria-label={openFloatLabel}
              title={openFloatLabel}
              onClick={onOpenFloating}
              className="shrink-0 px-2"
            >
              <PictureInPicture2 />
            </Button>
          )}
        </div>
        {isLoading ? (
          <div className="text-text-muted">…</div>
        ) : (
          hasBody && (
            <div
              ref={bodyRef}
              className="max-h-[min(20rem,max(8rem,calc(var(--popover-available-height,20rem)-4rem)))] space-y-1.5 overflow-clip"
              style={isClipped ? CLIP_FADE_MASK : undefined}
            >
              {parsed.blocks.map((block, index) => {
                const isFadedTail = fadeLastBlock && index === parsed.blocks.length - 1;
                return isFadedTail ? (
                  <div key={block.offset} style={TAIL_FADE_MASK}>
                    <PreviewBlockView block={block} />
                  </div>
                ) : (
                  <PreviewBlockView key={block.offset} block={block} />
                );
              })}
              {parsed.teaser != null && (
                <div
                  aria-hidden
                  className="pointer-events-none max-h-[2lh] overflow-clip select-none"
                  style={isClipped ? undefined : TEASER_FADE_MASK}
                >
                  <PreviewBlockView block={parsed.teaser} interactive={false} />
                </div>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
};
