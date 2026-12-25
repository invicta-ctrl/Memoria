import type { ReactNode } from 'react';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** One choice out of a few, such as a view toggle or a filter. */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: { label: string; options: SegmentOption<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <RadioGroup aria-label={label} orientation="horizontal" value={value} onValueChange={(next) => onChange(next as T)}>
      {options.map((option) => <RadioGroupItem key={option.value} value={option.value}>{option.label}</RadioGroupItem>)}
    </RadioGroup>
  );
}

/** Segmented tabs that switch panels. Only the selected panel is mounted, so a heavy one loads when chosen. */
export function SegmentedTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: (SegmentOption<T> & { content: ReactNode })[]; value: T; onChange: (value: T) => void }) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as T)}>
      <TabsList aria-label={label}>
        {tabs.map((tab) => <TabsTrigger key={tab.value} value={tab.value}>{tab.label}</TabsTrigger>)}
      </TabsList>
      {tabs.map((tab) => <TabsContent key={tab.value} value={tab.value}>{tab.content}</TabsContent>)}
    </Tabs>
  );
}
