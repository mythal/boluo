import clsx from 'clsx';
import { type FC } from 'react';
import { Badge } from '../Badge';
import { DEFAULT_PING_EMOJI, PingIcon } from './PingIcon';
import { PingSenderName } from './PingSenderName';

export interface MessagePingSender {
  readonly id: string;
  readonly name: string;
  readonly isMaster: boolean;
  readonly emoji?: string;
}

export interface MessagePingBadgeProps {
  readonly senders: readonly MessagePingSender[];
  readonly phase: 'strong' | 'linger';
  readonly expiresAt?: number;
  readonly durationMs?: number;
  readonly className?: string;
}

export const MessagePingBadge: FC<MessagePingBadgeProps> = ({
  senders,
  phase,
  expiresAt,
  durationMs,
  className,
}) => {
  if (senders.length === 0) return null;
  const primary = senders[0]!;
  const second = senders[1];
  const restCount = senders.length - 1;

  const emojis: string[] = [];
  for (const sender of senders) {
    const emoji = sender.emoji ?? DEFAULT_PING_EMOJI;
    if (!emojis.includes(emoji)) {
      emojis.push(emoji);
      if (emojis.length >= 3) break;
    }
  }

  return (
    <Badge
      icon={
        <span className="inline-flex shrink-0 items-center gap-0.5">
          {emojis.map((emoji) => (
            <PingIcon
              key={emoji}
              emoji={emoji}
              animate={phase === 'strong' ? 'active' : 'none'}
              className="h-3.5 w-3.5"
            />
          ))}
        </span>
      }
      countdown={durationMs != null && durationMs > 0 ? { durationMs, expiresAt } : undefined}
      className={clsx(
        'MessagePingBadge font-ui max-w-52 items-center leading-4 font-medium select-none',
        phase === 'strong'
          ? 'text-text-primary border-[color-mix(in_srgb,var(--color-brand-strong)_55%,var(--color-border-default))] shadow-xs'
          : 'text-text-secondary border-[color-mix(in_srgb,var(--color-brand-strong)_32%,var(--color-border-default))]',
        className,
      )}
    >
      <span className="flex min-w-0 items-center">
        <span className="truncate">
          <PingSenderName name={primary.name} isMaster={primary.isMaster} />
        </span>
        {second != null && restCount === 1 && (
          <>
            <span className="shrink-0 whitespace-pre">, </span>
            <span className="truncate">
              <PingSenderName name={second.name} isMaster={second.isMaster} />
            </span>
          </>
        )}
        {restCount > 1 && <span className="shrink-0 whitespace-pre"> +{restCount}</span>}
      </span>
    </Badge>
  );
};
