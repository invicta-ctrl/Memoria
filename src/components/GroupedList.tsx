// The Apple inset grouped list.
import { ChevronRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export function GroupedList({ header, footer, children }: { header?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="group" aria-labelledby={header ? id : undefined}>
      {header && <h2 className="group-header" id={id}>{header}</h2>}
      <ul className="group-list">{children}</ul>
      {footer && <p className="group-footer">{footer}</p>}
    </section>
  );
}

interface RowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Makes the row a link. */
  href?: string;
  /** Makes the row a button. Do not put another control in such a row. */
  onClick?: () => void;
  disabled?: boolean;
}

export function GroupedRow({ title, subtitle, leading, trailing, href, onClick, disabled }: RowProps) {
  const content = (
    <>
      {leading && <span className="row-leading">{leading}</span>}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {subtitle && <span className="row-subtitle">{subtitle}</span>}
      </span>
      {trailing && <span className="row-trailing">{trailing}</span>}
      {href && <ChevronRight className="row-chevron" aria-hidden size={18} strokeWidth={1.5} />}
    </>
  );
  return (
    <li className="row-item">
      {href ? <a className="row row-press" href={href}>{content}</a>
        : onClick ? <button type="button" className="row row-press" onClick={onClick} disabled={disabled}>{content}</button>
          : <div className="row">{content}</div>}
    </li>
  );
}
