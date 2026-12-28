import PersonRunning from '@boluo/icons/PersonRunning';
import { FormattedMessage } from 'react-intl';
import { Delay } from '../Delay';

export const IsActionIndicator = () => {
  return (
    <span className="IsActionIndicator text-text-muted mr-1 text-sm select-none">
      <Delay fallback={null}>
        <PersonRunning className="mr-1 inline" />
      </Delay>
      <FormattedMessage defaultMessage="Action" />
    </span>
  );
};
