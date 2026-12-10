import { useCallback, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { toCharacterMutationError } from '../components/pane-character/character-errors';

type SubmissionState = { type: 'idle' } | { type: 'creating' } | { type: 'error'; message: string };

export interface UseQuickCreateCharacterOptions {
  initialName?: string;
  onSubmitName: (trimmedName: string) => Promise<void>;
}

export const useQuickCreateCharacter = ({
  initialName = '',
  onSubmitName,
}: UseQuickCreateCharacterOptions) => {
  const intl = useIntl();
  const [name, setNameState] = useState(initialName);
  const [submission, setSubmission] = useState<SubmissionState>({ type: 'idle' });
  const isSubmittingRef = useRef(false);
  const isCreating = submission.type === 'creating';
  const trimmedName = name.trim();

  const clearError = useCallback(() => {
    setSubmission((current) => (current.type === 'error' ? { type: 'idle' } : current));
  }, []);

  const setName = useCallback(
    (next: string | ((current: string) => string)) => {
      setNameState(next);
      clearError();
    },
    [clearError],
  );

  const submit = useCallback(async (): Promise<boolean> => {
    if (trimmedName === '' || isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    setSubmission({ type: 'creating' });
    try {
      await onSubmitName(trimmedName);
      setNameState('');
      setSubmission({ type: 'idle' });
      return true;
    } catch (cause) {
      setSubmission({
        type: 'error',
        message: toCharacterMutationError(intl, cause).message,
      });
      return false;
    } finally {
      isSubmittingRef.current = false;
    }
  }, [intl, onSubmitName, trimmedName]);

  return {
    name,
    setName,
    trimmedName,
    isCreating,
    errorMessage: submission.type === 'error' ? submission.message : null,
    clearError,
    submit,
  };
};
