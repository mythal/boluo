import { useState } from 'react';

/** Texts stay when the fields change. */
export const useTrialInputs = () => {
  const [texts, setTexts] = useState<ReadonlyMap<string, string>>(new Map());
  return {
    inputOf: (id: string, fallback: string): string => texts.get(id) ?? fallback,
    setInput: (id: string, text: string) => setTexts((current) => new Map(current).set(id, text)),
  };
};
