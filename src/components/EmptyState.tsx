import type { IconType } from './icons';
import type { ReactNode } from 'react';

export function EmptyState({ icon: Icon, title, description, action }: { icon?: IconType; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {Icon && <Icon size={32} />}
      <h2 className="empty-title">{title}</h2>
      {description && <p className="empty-description">{description}</p>}
      {action}
    </div>
  );
}
