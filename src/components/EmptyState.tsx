import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({ icon: Icon, title, description, action }: { icon?: LucideIcon; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {Icon && <Icon aria-hidden size={32} strokeWidth={1.5} />}
      <h2 className="empty-title">{title}</h2>
      {description && <p className="empty-description">{description}</p>}
      {action}
    </div>
  );
}
