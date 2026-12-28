'use client';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { Tooltip } from './Tooltip';

export const EventId: FC<{ eventId: string }> = ({ eventId }) => (
  <Tooltip
    showsOnTouch
    className="underline decoration-dashed"
    content={
      <FormattedMessage defaultMessage="Please provide this ID when reporting the prolblem." />
    }
  >
    {eventId.slice(0, 8)}
  </Tooltip>
);

export default EventId;
