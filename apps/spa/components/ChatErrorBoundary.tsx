import type { FC, ReactNode } from 'react';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import { ErrorBoundary } from './ErrorBoundary';

export const ChatErrorBoundary: FC<{ children: ReactNode }> = ({ children }) => {
  return (
    <ErrorBoundary fallback={({ eventId }) => <ChatError eventId={eventId} />}>
      {children}
    </ErrorBoundary>
  );
};

const ChatError: FC<{ eventId: string }> = ({ eventId }) => {
  return (
    <div className="ChatError flex flex-col gap-2 p-8">
      <h1 className="font-bold">
        <FormattedMessage defaultMessage="Oops" />
      </h1>

      <p className="text-text-secondary">
        <FormattedMessage defaultMessage="The application crashed due to an unexpected error." />
      </p>
      <p className="text-text-secondary">
        <FormattedMessage
          defaultMessage="Please send {errorCode} to the system administrator."
          values={{
            errorCode: <span className="text-text-primary font-mono">{eventId}</span>,
          }}
        />
      </p>
      <p className="font-pixel">.·°՞(つ ≧□≦)つ՞°·.</p>
    </div>
  );
};
