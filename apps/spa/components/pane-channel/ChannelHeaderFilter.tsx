import Filter from '@boluo/icons/Filter';
import { useAtom } from 'jotai';
import { type FC, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Select } from '@boluo/ui/Select';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { type ChannelFilter } from '../../state/channel-filter';
import Icon from '@boluo/ui/Icon';

export const ChannelHeaderFilter: FC = () => {
  const intl = useIntl();
  const items = useMemo(
    () => [
      { label: intl.formatMessage({ defaultMessage: 'All' }), value: 'ALL' },
      { label: intl.formatMessage({ defaultMessage: 'In Game' }), value: 'IN_GAME' },
      { label: intl.formatMessage({ defaultMessage: 'Out-Of-Character' }), value: 'OOC' },
    ],
    [intl],
  );
  const { filterAtom } = useChannelAtoms();
  const [filter, setFilter] = useAtom(filterAtom);
  return (
    <label className="ChannelHeaderFilter flex items-center gap-1 text-sm">
      <Icon icon={Filter} />

      <span className="hidden flex-none @2xl:inline">
        <FormattedMessage defaultMessage="Filter" />
      </span>
      <div className="flex-none">
        <Select
          className="h-pane-header-control"
          value={filter}
          onChange={(e) => setFilter(e.target.value as ChannelFilter)}
        >
          {items.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      </div>
    </label>
  );
};
