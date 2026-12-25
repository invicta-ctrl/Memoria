// The Brainstem sheet, opened by the Core pill. S0.4 adds devices, vault, telemetry and the agent switches.
import { SegmentedControl, Sheet } from '../../components';
import { useAppData } from '../../core/data-context';
import type { ThemePreference } from '../../core/types';

export interface CoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

export default function CoreSheet({ open, onOpenChange }: CoreSheetProps) {
  const { data, dispatch } = useAppData();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Core" description="Brainstem">
      <section>
        <h2 className="group-header">Appearance</h2>
        <SegmentedControl label="Appearance" options={THEMES} value={data?.settings.theme ?? 'dark'} onChange={(theme) => void dispatch({ type: 'settings.update', patch: { theme } })} />
      </section>
      <p className="screen-subtitle">Devices, vault, telemetry and agent access are not built yet. They arrive in slice S0.4.</p>
    </Sheet>
  );
}
