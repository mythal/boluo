import { createIntl, type IntlShape, type MessageDescriptor } from 'react-intl';

const baseIntl = createIntl({ locale: 'en' });

// Message ids are only generated at build time, so use the default message as the id.
const withId = (message: MessageDescriptor): MessageDescriptor => ({
  ...message,
  id: message.id ?? (typeof message.defaultMessage === 'string' ? message.defaultMessage : 'test'),
});

export const intl: IntlShape = {
  ...baseIntl,
  formatMessage: ((
    message: MessageDescriptor,
    values?: Parameters<typeof baseIntl.formatMessage>[1],
    options?: Parameters<typeof baseIntl.formatMessage>[2],
  ) => baseIntl.formatMessage(withId(message), values, options)) as typeof baseIntl.formatMessage,
};
