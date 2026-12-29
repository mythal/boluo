import { FieldHint } from '@boluo/ui/Field';
import { type FC, type ReactNode, useId } from 'react';

export const SettingsSection: FC<{ title: ReactNode; children: ReactNode }> = ({
  title,
  children,
}) => (
  <section className="flex flex-col gap-4">
    <h3 className="font-bold">{title}</h3>
    {children}
  </section>
);

interface SettingsRowProps {
  label: ReactNode;
  hint?: ReactNode;
  children: (control: { id: string; 'aria-describedby': string | undefined }) => ReactNode;
}

export const SettingsRow: FC<SettingsRowProps> = ({ label, hint, children }) => {
  const id = useId();
  const hintId = `${id}hint`;
  const hasHint = hint != null && hint !== false;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,12rem)] items-center gap-x-4 gap-y-1">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': hasHint ? hintId : undefined })}
      {hasHint && (
        <div className="col-start-2">
          <FieldHint id={hintId}>{hint}</FieldHint>
        </div>
      )}
    </div>
  );
};
