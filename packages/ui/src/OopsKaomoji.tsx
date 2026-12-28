import { useIntl } from 'react-intl';

interface Props {
  className?: string;
}

export const OopsKaomoji = ({ className }: Props) => {
  const intl = useIntl();
  return (
    <span
      role="img"
      aria-label={intl.formatMessage({ defaultMessage: 'Oops' })}
      className={className}
    >
      (； ･`д･´)
    </span>
  );
};
