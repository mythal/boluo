import { type IntlShape } from 'react-intl';

export const pad2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

export const generateDetailDate = (date: Date): string => {
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const minutes = date.getMinutes();
  const hours = date.getHours();
  const seconds = date.getSeconds();
  return `${year}-${pad2(month)}-${pad2(day)} ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
};

export const dateFormat = (date: Date) => {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

export const timeFormat = (date: Date, split = ':') => {
  return pad2(date.getHours()) + split + pad2(date.getMinutes());
};

export const dateTimeFormat = (date: Date) => {
  return `${dateFormat(date)} ${timeFormat(date)}`;
};

export const fileNameDateTimeFormat = (date: Date) => {
  return `${dateFormat(date)}_${timeFormat(date, '-')}`;
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const RELATIVE_CUTOFF_MS = 7 * DAY_MS;

export const formatIntlDateTime = (intl: IntlShape, value: string) => {
  const date = new Date(value);
  const dateText = intl.formatDate(date, { year: 'numeric', month: 'short', day: '2-digit' });
  const timeText = intl.formatTime(date, { hour: '2-digit', minute: '2-digit' });
  return `${dateText} ${timeText}`;
};

export const formatRelativeDateTime = (intl: IntlShape, value: string, now: number): string => {
  const date = new Date(value);
  const timestamp = date.getTime();
  if (!Number.isFinite(timestamp)) return value;
  const diff = now - timestamp;
  if (diff < MINUTE_MS) {
    return diff >= -MINUTE_MS
      ? intl.formatMessage({ defaultMessage: 'just now' })
      : formatIntlDateTime(intl, value);
  }
  if (diff < HOUR_MS) {
    return intl.formatRelativeTime(-Math.floor(diff / MINUTE_MS), 'minute');
  }
  if (diff < DAY_MS) {
    return intl.formatRelativeTime(-Math.floor(diff / HOUR_MS), 'hour');
  }
  if (diff < RELATIVE_CUTOFF_MS) {
    return intl.formatRelativeTime(-Math.floor(diff / DAY_MS), 'day', { numeric: 'auto' });
  }
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return intl.formatDate(date, {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: 'short',
    day: 'numeric',
  });
};
