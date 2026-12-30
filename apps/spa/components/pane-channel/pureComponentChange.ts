import type { ComponentReportEntity } from '@boluo/api';
import { messageToParsed, type ParseResult } from '@boluo/interpreter';
import type { MessageItem } from '../../state/channel.types';

/** The change of a message shown as a state change row, or null if it is shown as a regular message. */
export const stateChangeOfRow = (
  message: Pick<
    MessageItem,
    'text' | 'entities' | 'mediaId' | 'optimisticMedia' | 'whisperToUsers' | 'isAction' | 'failTo'
  >,
  parsed: ParseResult = messageToParsed(message.text, message.entities),
): ComponentReportEntity | null => {
  if (
    message.failTo?.type === 'SEND' ||
    message.mediaId != null ||
    message.optimisticMedia != null ||
    message.whisperToUsers != null ||
    message.isAction
  ) {
    return null;
  }

  let reportEntity: ComponentReportEntity | null = null;
  for (const entity of parsed.entities) {
    if (entity.type === 'Text') {
      const slice = parsed.text.slice(entity.start, entity.start + entity.len);
      if (slice.trim() !== '') return null;
      continue;
    }
    if (
      entity.type === 'ComponentReport' &&
      (entity.report.type === 'Change' || entity.report.type === 'ChangePreview')
    ) {
      if (reportEntity != null) return null;
      reportEntity = entity;
      continue;
    }
    return null;
  }
  return reportEntity;
};
