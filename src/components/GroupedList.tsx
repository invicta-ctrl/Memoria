// The Apple inset grouped list.
import { CaretRightIcon } from './icons';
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
  /** A control beside the row's link or button, never inside it. Its name says what it acts on. */
  action?: ReactNode;
}

export function GroupedRow({ title, subtitle, leading, trailing, href, onClick, disabled, action }: RowProps) {
  const content = (
    <>
      {leading && <span className="row-leading">{leading}</span>}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {subtitle && <span className="row-subtitle">{subtitle}</span>}
      </span>
      {trailing && <span className="row-trailing">{trailing}</span>}
      {href && <CaretRightIcon className="row-chevron" size={18} />}
    </>
  );
  return (
    <li className={action ? 'row-item row-split' : 'row-item'}>
      {href ? <a className="row row-press" href={href}>{content}</a>
        : onClick ? <button type="button" className="row row-press" onClick={onClick} disabled={disabled}>{content}</button>
          : <div className="row">{content}</div>}
      {action && <span className="row-action">{action}</span>}
    </li>
  );
}
