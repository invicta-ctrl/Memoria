import { useId, type ReactNode } from 'react';

/** A grouped-list section whose surface holds something other than rows. */
export function Panel({ header, footer, children }: { header: string; footer?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className={`group pulse-${header.toLowerCase().replaceAll(' ', '-')}`} aria-labelledby={id}>
      <h2 className="group-header" id={id} tabIndex={-1}>{header}</h2>
      <div className="pulse-panel">{children}</div>
      {footer && <p className="group-footer">{footer}</p>}
    </section>
  );
}
