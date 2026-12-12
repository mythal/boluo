import { errorCode, isApiError } from '@boluo/api';
import { Failed } from '@boluo/ui/Failed';
import { LoadFailed } from '@boluo/ui/LoadFailed';
import { isChunkLoadError } from '@boluo/utils/errors';
import React, { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { ErrorBoundary, type FallbackRender } from '../ErrorBoundary';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneErrorNotFound } from './PaneErrorNotFound';

export const PaneError: FC<{ children: React.ReactNode }> = ({ children }) => {
  const fallback: FallbackRender = ({ error, eventId }) => {
    if (isChunkLoadError(error)) {
      return (
        <PaneBox
          header={
            <PaneHeaderBox>
              <FormattedMessage defaultMessage="Oops!" />
            </PaneHeaderBox>
          }
        >
          <div className="p-pane">
            <LoadFailed />
          </div>
        </PaneBox>
      );
    }
    if (isApiError(error)) {
      if (error.code === 'NOT_FOUND') {
        return <PaneErrorNotFound error={error} />;
      }
      return (
        <PaneBox
          header={
            <PaneHeaderBox>
              <FormattedMessage defaultMessage="Oops!" />
            </PaneHeaderBox>
          }
        >
          <div className="p-pane">
            <Failed title={<FormattedMessage defaultMessage="Oops!" />} code={errorCode(error)} />
          </div>
        </PaneBox>
      );
    }
    return (
      <PaneBox
        header={
          <PaneHeaderBox>
            <FormattedMessage defaultMessage="Oops!" />
          </PaneHeaderBox>
        }
      >
        <div className="p-pane">
          <Failed code={errorCode(error)} eventId={eventId} />
        </div>
      </PaneBox>
    );
  };
  return <ErrorBoundary fallback={fallback}>{children}</ErrorBoundary>;
};
