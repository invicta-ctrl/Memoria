import * as Tabs from '@radix-ui/react-tabs';
import { useId, type ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** One choice out of a few, such as a view toggle or a filter. */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: { label: string; options: SegmentOption<T>[]; value: T; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className="visually-hidden">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="segment">
          <input type="radio" className="visually-hidden" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Segmented tabs that switch panels. Only the selected panel is mounted, so a heavy one loads when chosen. */
export function SegmentedTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: (SegmentOption<T> & { content: ReactNode })[]; value: T; onChange: (value: T) => void }) {
  return (
    <Tabs.Root value={value} onValueChange={(next) => onChange(next as T)} className="tabs">
      <Tabs.List className="segmented" aria-label={label}>
        {tabs.map((tab) => <Tabs.Trigger key={tab.value} value={tab.value} className="segment">{tab.label}</Tabs.Trigger>)}
      </Tabs.List>
      {tabs.map((tab) => <Tabs.Content key={tab.value} value={tab.value} className="tab-panel">{tab.content}</Tabs.Content>)}
    </Tabs.Root>
  );
}
