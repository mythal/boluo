import { type FC, type ReactNode } from 'react';
import { useSettings } from '../../hooks/useSettings';
import { settingsToClassnames } from '../../hooks/useChatContainerClassnames';

interface Props {
  children: ReactNode;
}

export const ChatContentContainer: FC<Props> = ({ children }) => {
  const settings = useSettings();
  const classNames = settingsToClassnames(settings);

  return <div className={`ChatContentContainer @container relative ${classNames}`}>{children}</div>;
};
