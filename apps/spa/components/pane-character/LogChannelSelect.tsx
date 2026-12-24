import type { Channel } from '@boluo/api';
import { Select } from '@boluo/ui/Select';
import type { FC } from 'react';
import { useIntl } from 'react-intl';

interface Props {
  channels: readonly Channel[];
  channelId: string | null;
  onChange: (channelId: string | null) => void;
  disabled?: boolean;
}

export const LogChannelSelect: FC<Props> = ({ channels, channelId, onChange, disabled }) => {
  const intl = useIntl();
  const label = intl.formatMessage({ defaultMessage: 'Log to' });
  return (
    <label className="flex items-center gap-1 text-xs">
      <span className="text-text-muted shrink-0 text-[11px]">{label}</span>
      <div className="w-36">
        <Select
          small
          aria-label={label}
          value={channelId ?? ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">{intl.formatMessage({ defaultMessage: "Don't log" })}</option>
          {channels.map((channel) => (
            <option key={channel.id} value={channel.id}>
              #{channel.name}
            </option>
          ))}
        </Select>
      </div>
    </label>
  );
};
