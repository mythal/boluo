import { type EntityOf } from '@boluo/api';
import { type FC, type KeyboardEvent, useState } from 'react';
import { useIntl } from 'react-intl';

interface Props {
  source: string;
  entity: EntityOf<'Spoiler'>;
}

export const EntitySpoiler: FC<Props> = ({ source, entity: { child } }) => {
  const intl = useIntl();
  const [revealed, setRevealed] = useState(false);
  const text = source.substring(child.start, child.start + child.len);

  if (revealed) {
    return (
      <span className="EntitySpoiler EntitySpoiler--revealed bg-surface-muted rounded-xs px-0.5">
        {text}
      </span>
    );
  }

  const reveal = () => setRevealed(true);
  const handleKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      reveal();
    }
  };

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={intl.formatMessage({ defaultMessage: 'Spoiler, click to reveal' })}
      onClick={reveal}
      onKeyDown={handleKeyDown}
      className="EntitySpoiler bg-text-primary/85 hover:bg-text-primary/75 focus-visible:ring-border-focus cursor-pointer rounded-xs px-0.5 text-transparent transition-colors select-none focus-visible:ring-2 focus-visible:outline-none"
    >
      <span aria-hidden="true">{text}</span>
    </span>
  );
};
