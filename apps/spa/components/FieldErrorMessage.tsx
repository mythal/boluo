import { type FC } from 'react';
import { type FieldError } from 'react-hook-form';

export const FieldErrorMessage: FC<{ error?: FieldError }> = ({ error }) => {
  if (!error) {
    return null;
  }
  return <div className="mt-1 text-sm">{error.message}</div>;
};
