import { useId, type ReactNode } from 'react';

/** A section with its heading above it. Its content brings its own card. */
export function Panel({ header, aside, footer, className, children }: { header: string; aside?: ReactNode; footer?: ReactNode; className: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={className} aria-labelledby={id}>
      <div className="head">
        <h2 id={id}>{header}</h2>
        {aside && <span className="aside">{aside}</span>}
      </div>
      {children}
      {footer && <p className="group-footer">{footer}</p>}
    </section>
  );
}
