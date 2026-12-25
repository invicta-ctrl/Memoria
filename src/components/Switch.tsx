import * as SwitchPrimitive from '@radix-ui/react-switch';
import { useId } from 'react';

interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** A labelled iOS switch, sized as a full row. */
export function Switch({ label, description, checked, onCheckedChange, disabled }: SwitchProps) {
  const id = useId();
  return (
    <div className="switch-row">
      <span className="row-text">
        <label className="row-title" htmlFor={id}>{label}</label>
        {description && <span className="row-subtitle" id={`${id}-description`}>{description}</span>}
      </span>
      <SwitchPrimitive.Root id={id} className="switch" checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} aria-describedby={description ? `${id}-description` : undefined}>
        <span className="switch-track"><SwitchPrimitive.Thumb className="switch-thumb" /></span>
      </SwitchPrimitive.Root>
    </div>
  );
}
