import type { ReactNode } from 'react';

/** The title of a screen: one h1, what is true there now in bold under it, a quiet line, and actions beside them. */
export function ScreenHeader({ title, say, subtitle, actions }: { title: string; say?: ReactNode; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="screen-header">
      <div className={say ? 'headline' : undefined}>
        <h1>{title}</h1>
        {say && <p className="headline-say">{say}</p>}
        {subtitle && <p className="screen-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="screen-actions">{actions}</div>}
    </header>
  );
}
