import { useId } from 'react';
import { Switch as SwitchControl } from './ui/switch';

interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** A labelled iOS switch, sized as a full row. The label's ::after covers the row, so a press anywhere toggles once. */
export function Switch({ label, description, checked, onCheckedChange, disabled }: SwitchProps) {
  const id = useId();
  return (
    <div className="switch-row">
      <span className="row-text">
        <label className="row-title" htmlFor={id}>{label}</label>
        {description && <span className="row-subtitle" id={`${id}-description`}>{description}</span>}
      </span>
      <SwitchControl id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} aria-describedby={description ? `${id}-description` : undefined} />
    </div>
  );
}
