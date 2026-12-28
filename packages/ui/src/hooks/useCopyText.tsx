import { useCallback, useEffect, useRef, useState } from 'react';

const writeTextToClipboard = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      try {
        return document.execCommand('copy');
      } finally {
        textArea.remove();
      }
    } catch {
      return false;
    }
  }
};

interface UseCopyTextOptions {
  feedbackDuration?: number;
}

export const useCopyText = ({ feedbackDuration = 1500 }: UseCopyTextOptions = {}) => {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  const feedbackTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(feedbackTimeout.current);
      // State outlives this cleanup when an <Activity> hides the component.
      setResult(null);
    },
    [],
  );

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      const success = await writeTextToClipboard(text);
      setResult(success ? 'copied' : 'failed');
      clearTimeout(feedbackTimeout.current);
      feedbackTimeout.current = setTimeout(() => setResult(null), feedbackDuration);
      return success;
    },
    [feedbackDuration],
  );

  return { copied: result === 'copied', failed: result === 'failed', copy };
};
