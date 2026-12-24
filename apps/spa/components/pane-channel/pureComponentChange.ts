import type { ComponentReportEntity } from '@boluo/api';
import type { ParseResult } from '@boluo/interpreter';
import type { MessageItem } from '../../state/channel.types';

export const extractPureComponentChangeEntity = (
  parsed: ParseResult,
  message: Pick<MessageItem, 'mediaId' | 'optimisticMedia' | 'whisperToUsers' | 'isAction'>,
): ComponentReportEntity | null => {
  if (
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
