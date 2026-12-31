import { FormattedMessage } from 'react-intl';
import { DOCUMENT_TITLE_MAX_LENGTH } from '../../documents/metadata';

export const TitleTooLong = () => (
  <FormattedMessage
    defaultMessage="The title must be at most {max} characters."
    values={{ max: DOCUMENT_TITLE_MAX_LENGTH }}
  />
);
