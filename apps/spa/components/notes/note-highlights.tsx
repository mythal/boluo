import type { DocumentListItem } from '@boluo/api';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import type { ParseResult } from '@boluo/interpreter';
import type { TextHighlight } from '@boluo/ui/entities/HighlightedText';
import { createContext, type FC, type ReactNode, use, useMemo, useState } from 'react';
import { EVENT_DRIVEN_QUERY_CONFIG } from '../pane/queryConfig';
import { NoteKeyword } from './NoteKeyword';
import {
  buildKeywordIndex,
  findKeywords,
  isSameSources,
  type KeywordIndex,
  type KeywordSource,
  keywordSources,
  plainTextSpans,
} from '../../notes/keywords';

interface SpaceKeywords {
  readonly spaceId: string;
  readonly index: KeywordIndex;
}

const NoteKeywordsContext = createContext<SpaceKeywords | null>(null);

const NO_DOCUMENTS: readonly DocumentListItem[] = [];
const NO_HIGHLIGHTS: readonly TextHighlight[] = [];

/** Stays the same array until a change matters to the index, or every message would search again. */
const useKeywordSources = (spaceId: string): readonly KeywordSource[] => {
  const { data: documents = NO_DOCUMENTS } = useQueryDocuments(spaceId, EVENT_DRIVEN_QUERY_CONFIG);
  const sources = useMemo(
    () => keywordSources(documents.filter(({ kind }) => kind === 'NOTE')),
    [documents],
  );
  const [known, setKnown] = useState(sources);
  if (known === sources || isSameSources(known, sources)) return known;
  setKnown(sources);
  return sources;
};

export const NoteKeywordsProvider: FC<{ spaceId: string; children: ReactNode }> = ({
  spaceId,
  children,
}) => {
  const sources = useKeywordSources(spaceId);
  const keywords = useMemo(
    () => ({ spaceId, index: buildKeywordIndex(sources) }),
    [sources, spaceId],
  );
  return <NoteKeywordsContext value={keywords}>{children}</NoteKeywordsContext>;
};

export const useNoteHighlights = ({
  text,
  entities,
}: Pick<ParseResult, 'text' | 'entities'>): readonly TextHighlight[] => {
  const keywords = use(NoteKeywordsContext);
  return useMemo(() => {
    if (keywords == null) return NO_HIGHLIGHTS;
    const { spaceId, index } = keywords;
    const hits = findKeywords(index, text, plainTextSpans(entities));
    if (hits.length === 0) return NO_HIGHLIGHTS;
    return hits.map(({ start, len, notes }) => ({
      start,
      len,
      render: (keyword) => <NoteKeyword spaceId={spaceId} keyword={keyword} notes={notes} />,
    }));
  }, [entities, keywords, text]);
};
