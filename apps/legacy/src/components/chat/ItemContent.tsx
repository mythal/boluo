import { makeRng } from '@boluo/interpreter/evaluate';
import type Prando from 'prando';
import * as React from 'react';
import { type Entity, fromLegacyEntity, componentReportToText } from '../../interpreter/entities';
import { type LegacyEntity } from '../../interpreter/legacy-entities';
import { Code } from '../atoms/Code';
import ExternalLink from '../atoms/ExternalLink';
import { ExprEntity } from './ExprEntity';

function Spoiler({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = React.useState(false);

  if (revealed) {
    return (
      <span className="bg-legacy-black/60 rounded-[3px] px-1 whitespace-pre-wrap">{children}</span>
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="剧透内容，点击显示"
      onClick={() => setRevealed(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setRevealed(true);
        }
      }}
      className="bg-legacy-black cursor-pointer rounded-[3px] px-1 whitespace-pre-wrap text-transparent select-none"
    >
      {children}
    </span>
  );
}

interface Props {
  text: string;
  entities: Array<Entity> | Array<LegacyEntity>;
  seed?: number[];
}

function ItemContent({ text, entities, seed }: Props) {
  const content = [];
  let rng: Prando | undefined = undefined;

  for (let key = 0; key < entities.length; key += 1) {
    const item = entities[key];
    const entity = 'offset' in item ? fromLegacyEntity(item) : item;
    if (entity.type === 'ComponentReport') {
      content.push(
        <span key={key} className={key > 0 ? 'block whitespace-pre-wrap' : 'whitespace-pre-wrap'}>
          {componentReportToText(entity)}
        </span>,
      );
    } else if (entity.type === 'Expr') {
      if (seed?.length === 4) rng ??= makeRng(seed);
      content.push(
        <span className="font-legacy-mono" key={key}>
          <ExprEntity node={entity.node} rng={rng} top />
        </span>,
      );
    } else if (entity.type === 'Text') {
      content.push(
        <span className="whitespace-pre-wrap" key={key}>
          {text.slice(entity.start, entity.start + entity.len)}
        </span>,
      );
    } else if (entity.type === 'Link') {
      const href =
        typeof entity.href === 'string'
          ? entity.href
          : text.slice(entity.href.start, entity.href.start + entity.href.len);
      content.push(
        <ExternalLink key={key} to={href}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </ExternalLink>,
      );
    } else if (entity.type === 'Strong') {
      content.push(
        <strong className="whitespace-pre-wrap" key={key}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </strong>,
      );
    } else if (entity.type === 'Emphasis') {
      content.push(
        <em className="whitespace-pre-wrap text-white" key={key}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </em>,
      );
    } else if (entity.type === 'StrongEmphasis') {
      content.push(
        <strong className="whitespace-pre-wrap italic" key={key}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </strong>,
      );
    } else if (entity.type === 'Strike') {
      content.push(
        <del className="whitespace-pre-wrap line-through" key={key}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </del>,
      );
    } else if (entity.type === 'Spoiler') {
      content.push(
        <Spoiler key={key}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </Spoiler>,
      );
    } else if (entity.type === 'Code') {
      content.push(
        <Code key={key}>
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </Code>,
      );
    } else if (entity.type === 'CodeBlock') {
      content.push(
        <pre
          className="legacy-chat-code-block bg-legacy-black text-legacy-green-500 overflow-auto rounded-[3px] px-2 py-1 text-[0.875rem] leading-[1em] font-normal break-keep whitespace-pre not-italic"
          key={key}
        >
          {text.slice(entity.child.start, entity.child.start + entity.child.len)}
        </pre>,
      );
    }
  }
  return <React.Fragment>{content}</React.Fragment>;
}

export default React.memo(ItemContent);
