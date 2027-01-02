import clsx from 'clsx';
import { type FC } from 'react';
import { MessagePingBadge, type MessagePingSender } from './MessagePingBadge';

export interface MessagePingOverlayProps {
  readonly phase: 'strong' | 'linger';
  readonly senders: readonly MessagePingSender[];
  readonly accentColor?: string;
  readonly expiresAt?: number;
  readonly durationMs?: number;
  readonly exiting?: boolean;
}

export const MessagePingOverlay: FC<MessagePingOverlayProps> = ({
  phase,
  senders,
  accentColor,
  expiresAt,
  durationMs,
  exiting = false,
}) => (
  <div
    className={clsx(
      'pointer-events-none absolute inset-0 transition-opacity duration-300 ease-out motion-reduce:transition-none',
      exiting ? 'opacity-0' : 'opacity-100',
    )}
    style={
      accentColor != null ? ({ '--ping-bar-color': accentColor } as React.CSSProperties) : undefined
    }
  >
    {phase === 'strong' && (
      <div
        aria-hidden="true"
        className="animate-message-ping bg-brand-strong/15 absolute inset-0"
      />
    )}
    <div
      aria-hidden="true"
      className={clsx(
        'absolute inset-0 transition-shadow duration-500',
        phase === 'strong'
          ? 'shadow-[inset_3px_0_0_var(--ping-bar-color,var(--color-brand-strong)),inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-brand-strong)_60%,transparent)]'
          : 'shadow-[inset_3px_0_0_color-mix(in_srgb,var(--ping-bar-color,var(--color-brand-strong))_75%,transparent)]',
      )}
    />
    {senders.length > 0 && (
      <div className="left-message-content-indented absolute -bottom-2.5 z-[5]">
        <MessagePingBadge
          senders={senders}
          phase={phase}
          expiresAt={expiresAt}
          durationMs={durationMs}
        />
      </div>
    )}
  </div>
);
