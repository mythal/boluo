import ExternalLink from '@boluo/icons/ExternalLink';
import type { FC } from 'react';
import type { EntityOf } from '@boluo/api';
import { readableUrl } from '@boluo/utils/url';
import { EntityText } from './EntityText';

interface Props {
  source: string;
  entity: EntityOf<'Link'>;
}

export const linkHref = (source: string, { href }: EntityOf<'Link'>): string =>
  typeof href === 'string' ? href : source.substring(href.start, href.start + href.len);

/** Shortens a link which is shown as its own address. */
export const EntityLinkText: FC<Props> = ({ source, entity }) => {
  const { child } = entity;
  const href = linkHref(source, entity);
  const text = source.substring(child.start, child.start + child.len);
  return text === href ? (
    <span className="EntityText">{readableUrl(href)}</span>
  ) : (
    <EntityText source={source} entity={child} />
  );
};

export const EntityLink: FC<Props> = ({ source, entity }) => {
  return (
    <a
      target="_blank"
      title={entity.title ?? undefined}
      href={linkHref(source, entity)}
      className="EntityLink underline underline-offset-2"
      rel="noreferrer"
    >
      <EntityLinkText source={source} entity={entity} />
      <ExternalLink className="inline" />
    </a>
  );
};
