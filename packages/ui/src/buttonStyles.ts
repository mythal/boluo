export const KEYBOARD_FOCUS_RING =
  'ring-border-focus focus-visible:outline-none focus-visible:ring-2';

export const DISABLED_BUTTON_COLORS =
  'disabled:bg-action-disabled-bg disabled:border-action-disabled-border disabled:text-action-disabled-text';

export const BUTTON_COLORS = {
  default:
    'bg-action-secondary-bg border-action-secondary-border hover:enabled:bg-action-secondary-bg-hover pressed:bg-action-secondary-bg-active',
  primary:
    'bg-action-primary-bg text-action-primary-text border-action-primary-border hover:enabled:bg-action-primary-bg-hover pressed:bg-action-primary-bg-active',
  danger:
    'bg-action-danger-bg text-action-primary-text border-action-danger-border hover:enabled:bg-action-danger-bg-hover pressed:bg-action-danger-bg-active',
};
