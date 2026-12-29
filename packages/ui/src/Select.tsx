import clsx from 'clsx';
import React from 'react';

type SelectProps = React.DetailedHTMLProps<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  HTMLSelectElement
>;

type Props = SelectProps & {
  small?: boolean;
  ref?: React.Ref<HTMLSelectElement>;
};

export const selectSurfaceClassName = [
  'border-action-secondary-border bg-action-secondary-bg hover:enabled:bg-action-secondary-bg-hover',
  'shadow-action-secondary-border pressed:shadow-[0_1px_0_0_inset] shadow-[0_-1px_0_0_inset]',
  'focus-visible:border-border-focus focus-visible:ring-1 focus-visible:ring-(--color-border-focus) focus-visible:outline-none',
];

export const Select: React.FC<Props> = ({
  children,
  className,
  small = false,
  ref,
  ...props
}: Props) => {
  return (
    <select
      {...props}
      ref={ref}
      className={clsx(
        'Select select-bg-arrow relative block w-full cursor-pointer appearance-none rounded-sm border',
        small ? 'h-6 py-0 pr-7 pl-2 text-xs' : 'py-1 pr-8 pl-2',
        selectSurfaceClassName,
        className,
      )}
    >
      {children}
    </select>
  );
};
