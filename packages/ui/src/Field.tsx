import TriangleAlert from '@boluo/icons/TriangleAlert';
import clsx from 'clsx';
import { type FC, type ReactNode, useId } from 'react';

interface PieceProps {
  id?: string;
  small?: boolean;
  children?: ReactNode;
}

export const FieldHint: FC<PieceProps> = ({ id, small = false, children }) => (
  <div id={id} className={small ? 'text-text-muted text-xs' : 'text-text-secondary text-sm'}>
    {children}
  </div>
);

export const FieldError: FC<PieceProps> = ({ id, small = false, children }) => (
  <div id={id} className={clsx('text-state-danger-text flex gap-1', small ? 'text-xs' : 'text-sm')}>
    <TriangleAlert aria-hidden className="h-lh shrink-0" />
    <div className="min-w-0 wrap-anywhere">{children}</div>
  </div>
);

/** Goes into `hint` and keeps its height, so that changing messages do not move what is below. */
export const FieldStatus: FC<{ children?: ReactNode }> = ({ children }) => (
  <div className="flex min-h-11 flex-wrap content-start items-center gap-x-1.5 gap-y-1">
    {children}
  </div>
);

interface FieldProps {
  label: ReactNode;
  hideLabel?: boolean;
  /** Follows the label on its line without being part of the name. */
  aside?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  small?: boolean;
  className?: string;
}

const isShown = (node: ReactNode): boolean => node != null && node !== false;

export const useDescription = ({ hint, error }: Pick<FieldProps, 'hint' | 'error'>) => {
  const id = useId();
  const hintId = `${id}hint`;
  const errorId = `${id}error`;
  return {
    hintId,
    errorId,
    describedBy: clsx(isShown(hint) && hintId, isShown(error) && errorId) || undefined,
  };
};

const FieldLayout: FC<
  FieldProps & {
    labels: { controlId: string } | { groupLabelId: string };
    hintId: string;
    errorId: string;
    children: ReactNode;
  }
> = ({
  label,
  hideLabel = false,
  labels,
  aside,
  hint,
  hintId,
  error,
  errorId,
  small = false,
  className,
  children,
}) => {
  const labelClassName = clsx(
    hideLabel ? 'sr-only' : 'block',
    small && 'text-text-secondary text-sm',
  );
  const labelNode =
    'controlId' in labels ? (
      <label htmlFor={labels.controlId} className={labelClassName}>
        {label}
      </label>
    ) : (
      <div id={labels.groupLabelId} className={labelClassName}>
        {label}
      </div>
    );
  return (
    <div className={clsx('Field flex min-w-0 flex-col gap-1', className)}>
      {isShown(aside) ? (
        <div className="flex items-baseline gap-1.5">
          <div className="max-w-full shrink-0">{labelNode}</div>
          {aside}
        </div>
      ) : (
        labelNode
      )}
      {children}
      {isShown(hint) && (
        <FieldHint id={hintId} small={small}>
          {hint}
        </FieldHint>
      )}
      {isShown(error) && (
        <FieldError id={errorId} small={small}>
          {error}
        </FieldError>
      )}
    </div>
  );
};

interface FieldControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

export const Field: FC<
  FieldProps & {
    /** For when the message is somewhere else. An `error` always makes the control invalid. */
    invalid?: boolean;
    children: (control: FieldControlProps) => ReactNode;
  }
> = ({ invalid = false, children, ...layout }) => {
  const id = useId();
  const { describedBy, ...ids } = useDescription(layout);
  return (
    <FieldLayout {...layout} {...ids} labels={{ controlId: id }}>
      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': invalid || isShown(layout.error) || undefined,
      })}
    </FieldLayout>
  );
};

export const FieldGroup: FC<FieldProps & { children: ReactNode }> = ({ children, ...layout }) => {
  const labelId = useId();
  const { describedBy, ...ids } = useDescription(layout);
  return (
    <FieldLayout {...layout} {...ids} labels={{ groupLabelId: labelId }}>
      <div role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
        {children}
      </div>
    </FieldLayout>
  );
};

interface ChoiceControlProps {
  'aria-labelledby': string;
  'aria-describedby': string | undefined;
}

export const ChoiceField: FC<
  Pick<FieldProps, 'label' | 'hint' | 'small' | 'className'> & {
    children: (control: ChoiceControlProps) => ReactNode;
  }
> = ({ label, hint, small = false, className, children }) => {
  const labelId = useId();
  const { hintId, describedBy } = useDescription({ hint });
  return (
    <label
      className={clsx(
        'ChoiceField grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2',
        className,
      )}
    >
      {children({ 'aria-labelledby': labelId, 'aria-describedby': describedBy })}
      <div id={labelId} className={clsx(small && 'text-sm')}>
        {label}
      </div>
      {isShown(hint) && (
        <div className="col-start-2">
          <FieldHint id={hintId} small={small}>
            {hint}
          </FieldHint>
        </div>
      )}
    </label>
  );
};
