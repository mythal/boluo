import clsx from 'clsx';
import { type FC, Fragment } from 'react';
import {
  type ScriptBlock,
  type ScriptInline,
  type ScriptTone,
  toneSymbol,
} from '@boluo/interpreter/script';

const DIE_TONE: Record<ScriptTone, string> = {
  positive: 'border-current bg-state-success-bg text-state-success-text font-bold',
  negative: 'border-state-danger-border bg-state-danger-bg text-state-danger-text font-bold',
  special: 'border-state-warning-border bg-state-warning-bg text-state-warning-text font-bold',
  muted: 'border-border-subtle border-dashed text-text-muted',
};

const Inline: FC<{ inline: ScriptInline }> = ({ inline }) => {
  switch (inline.type) {
    case 'text':
      return (
        <span className={clsx(inline.bold && 'font-bold', inline.muted && 'text-text-muted')}>
          {inline.text}
        </span>
      );
    case 'die':
      return (
        <span
          title={`d${inline.faces}`}
          className={clsx(
            'inline-block min-w-[1.6em] rounded-sm border px-1 text-center font-mono leading-snug whitespace-nowrap tabular-nums',
            inline.tone ? DIE_TONE[inline.tone] : 'border-border-default',
          )}
        >
          {inline.value}
          <span className="text-xs">{toneSymbol(inline.tone)}</span>
        </span>
      );
    case 'tag':
      return (
        <span
          className={clsx(
            'inline-block rounded-sm border px-1.5 leading-snug',
            inline.tone ? DIE_TONE[inline.tone] : 'border-border-default',
          )}
        >
          {toneSymbol(inline.tone)} {inline.text}
        </span>
      );
  }
};

export const ScriptLine: FC<{ content: readonly ScriptInline[] }> = ({ content }) => (
  <>
    {content.map((inline, index) => (
      /* eslint-disable-next-line @eslint-react/no-array-index-key -- The result of a script never changes. */
      <Fragment key={index}>
        {index > 0 && ' '}
        <Inline inline={inline} />
      </Fragment>
    ))}
  </>
);

/* eslint-disable @eslint-react/no-array-index-key -- The result of a script never changes. */
const Block: FC<{ block: ScriptBlock }> = ({ block }) => {
  switch (block.type) {
    case 'line':
      return (
        <span className="block">
          <ScriptLine content={block.content} />
        </span>
      );
    case 'group':
      return (
        <span className="block">
          <span className="text-text-secondary block text-xs font-bold">{block.title}</span>
          {block.lines.map((line, index) => (
            <span key={index} className="block">
              <ScriptLine content={line} />
            </span>
          ))}
        </span>
      );
    case 'table':
      return (
        <span className="block max-w-full overflow-x-auto">
          <span role="table" className="table border-collapse">
            {block.rows.map((row, rowIndex) => (
              <span key={rowIndex} role="row" className="table-row">
                {row.map((cell, index) => (
                  <span
                    key={index}
                    role="cell"
                    className="border-border-subtle table-cell border-b py-0.5 pr-3 align-baseline"
                  >
                    <ScriptLine content={cell} />
                  </span>
                ))}
              </span>
            ))}
          </span>
        </span>
      );
  }
};

export const ScriptDetail: FC<{ detail: readonly ScriptBlock[] }> = ({ detail }) => (
  <span className="ScriptDetail border-border-default my-1 block space-y-1 border-l-2 pl-2 text-sm leading-relaxed not-italic">
    {detail.map((block, index) => (
      <Block key={index} block={block} />
    ))}
  </span>
);

interface InlinePart {
  title?: string;
  /** Lines have one cell. */
  cells: ReadonlyArray<readonly ScriptInline[]>;
}

const inlineParts = (block: ScriptBlock): InlinePart[] => {
  switch (block.type) {
    case 'line':
      return [{ cells: [block.content] }];
    case 'group':
      if (block.lines.length === 0) return [{ title: block.title, cells: [] }];
      return block.lines.map((line, index) => ({
        ...(index === 0 ? { title: block.title } : {}),
        cells: [line],
      }));
    case 'table':
      return block.rows.map((cells) => ({ cells }));
  }
};

/** For rolls inside an expression, which have no room for blocks. */
export const ScriptInlineDetail: FC<{ detail: readonly ScriptBlock[] }> = ({ detail }) => (
  <span className="ScriptInlineDetail">
    {detail.flatMap(inlineParts).map(({ title, cells }, index) => (
      <Fragment key={index}>
        {index > 0 && <span className="text-text-muted">; </span>}
        {title !== undefined && (
          <span className="text-text-secondary text-xs font-bold">{title} </span>
        )}
        {cells.map((cell, cellIndex) => (
          <Fragment key={cellIndex}>
            {cellIndex > 0 && <span className="text-text-muted"> | </span>}
            <ScriptLine content={cell} />
          </Fragment>
        ))}
      </Fragment>
    ))}
  </span>
);
/* eslint-enable @eslint-react/no-array-index-key */
