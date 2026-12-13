import { Button } from '@boluo/ui/Button';
import type { FC, ReactNode } from 'react';

interface Props {
  title: ReactNode;
  description: ReactNode;
  onAction: () => void;
}

export const DangerZoneRow: FC<Props> = ({ title, description, onAction }) => (
  <div className="border-state-danger-border flex items-center justify-between gap-3 rounded-sm border p-3">
    <div className="min-w-0 text-sm">
      <div className="font-semibold">{title}</div>
      <div className="text-text-muted text-xs">{description}</div>
    </div>
    <Button type="button" variant="danger" className="shrink-0" onClick={onAction}>
      {title}
    </Button>
  </div>
);
