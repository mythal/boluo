import { useAtom } from 'jotai';
import { useState } from 'react';
import { isNotificationSupported, notificationEnableAtom } from '../state/notification.atoms';

export type NotificationProblem = 'UNSUPPORTED' | 'BLOCKED' | 'UNANSWERED';

export const useNotificationSwitch = (): {
  canNotify: boolean;
  problem: NotificationProblem | null;
  startNotify: () => void;
  stopNotify: () => void;
  dismissProblem: () => void;
} => {
  const [notificationEnable, setNotificationEnable] = useAtom(notificationEnableAtom);
  const [problem, setProblem] = useState<NotificationProblem | null>(null);
  const canNotify =
    isNotificationSupported && Notification.permission === 'granted' && notificationEnable;

  const startNotifyAsync = async () => {
    if (!isNotificationSupported) {
      setProblem('UNSUPPORTED');
      return;
    }
    const permission =
      Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setNotificationEnable(permission === 'granted');
    switch (permission) {
      case 'granted':
        setProblem(null);
        break;
      case 'denied':
        setProblem('BLOCKED');
        break;
      case 'default':
        setProblem('UNANSWERED');
        break;
    }
  };
  const startNotify = () => {
    void startNotifyAsync();
  };
  const stopNotify = () => {
    setNotificationEnable(false);
  };
  const dismissProblem = () => setProblem(null);
  return { canNotify, problem, startNotify, stopNotify, dismissProblem };
};
