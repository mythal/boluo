import ExternalLink from '@boluo/icons/ExternalLink';
import type { FC } from 'react';
import type { EntityOf } from '@boluo/api';
import { readableUrl } from '@boluo/utils/url';
import { EntityText } from './EntityText';

interface Props {
  source: string;
  entity: EntityOf<'Link'>;
}

export const EntityLink: FC<Props> = ({ source, entity }) => {
  const { child, title } = entity;
  const href =
    typeof entity.href === 'string'
      ? entity.href
      : source.substring(entity.href.start, entity.href.start + entity.href.len);
  const text = source.substring(child.start, child.start + child.len);
  return (
    <a
      target="_blank"
      title={title ?? undefined}
      href={href}
      className="EntityLink underline underline-offset-2"
      rel="noreferrer"
    >
      {text === href ? (
        <span className="EntityText">{readableUrl(href)}</span>
      ) : (
        <EntityText source={source} entity={child} />
      )}
      <ExternalLink className="inline" />
    </a>
  );
};
