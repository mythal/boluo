import type { Message } from '@boluo/api';
import { backwards, type List } from 'list';

const MAX_LOOKBACK = 100;

export interface Arrivals<T> {
  latestCreatedAt: number;
  arrived: T[];
}

export const findArrivals = <T extends Pick<Message, 'created'>>(
  messages: List<T>,
  since: number,
): Arrivals<T> => {
  const arrived: T[] = [];
  let latestCreatedAt = since;
  let count = 0;
  for (const message of backwards(messages)) {
    if (++count > MAX_LOOKBACK) break;
    const createdAt = Date.parse(message.created);
    if (createdAt > since) arrived.push(message);
    if (createdAt > latestCreatedAt) latestCreatedAt = createdAt;
  }
  return { latestCreatedAt, arrived: arrived.reverse() };
};
