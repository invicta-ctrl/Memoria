// The Core sheet, opened by the Core pill.
import { useState } from 'react';
import { GroupedList, SegmentedControl, Sheet, Switch } from '../../components';
import { useAppData } from '../../core/data-context';
import { setSolid, solidChosen } from '../../core/theme';
import type { ThemePreference } from '../../core/types';
import { AccountPanel } from '../../setup/AccountPanel';
import { AppControls } from './AppControls';
import { Copies } from './Copies';
import { Devices } from './Devices';
import { Erase } from './Erase';
import { Hubs } from './Hubs';
import { Status } from './Status';
import { Sync } from './Sync';
import { PcBanner } from './Telemetry';
import './core-hub.css';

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
  const { data, status, dispatch } = useAppData();
  const [error, setError] = useState('');
  const [solid, setSolidShown] = useState(solidChosen);
  const send = async (command: Parameters<typeof dispatch>[0]) => {
    const result = await dispatch(command);
    setError(result.ok ? '' : result.error.message);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Core" description="Your settings and your data">
      <p className="core-hub-error" role="alert">{error || (status.state === 'volatile' ? 'Changes are not being saved on this device and will be lost when the app closes.' : '')}</p>
      <PcBanner />
      {!data && <p className="loading" role="status">Loading</p>}
      <section className="core-hub-section" aria-labelledby="core-hub-appearance">
        <h2 className="group-header" id="core-hub-appearance">Appearance</h2>
        <SegmentedControl label="Appearance" options={THEMES} value={data?.settings.theme ?? 'system'} onChange={(theme) => void send({ type: 'settings.update', patch: { theme } })} />
        <GroupedList>
          <li className="row-item core-hub-switch">
            <Switch label="Reduce transparency" description="Solid bars and sheets on this device" checked={solid} onCheckedChange={(on) => { setSolid(on); setSolidShown(on); }} />
          </li>
        </GroupedList>
      </section>
      <AccountPanel />
      <Devices />
      <Sync />
      <Hubs />
      <Copies />
      <AppControls />
      {/* What can be acted on comes first; these lists are only to read. */}
      {data && <Status data={data} />}
      <Erase />
    </Sheet>
  );
}
