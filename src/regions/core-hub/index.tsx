// The Brainstem sheet, opened by the Core pill. Everything about devices, storage and agents is sample data
// until Phase 1 adds a server.
import { DesktopIcon, PhoneIcon, WatchIcon, type IconType } from '../../components/icons';
import { useState } from 'react';
import { Button, GroupedList, GroupedRow, Pill, SegmentedControl, SegmentedTabs, Sheet, Switch } from '../../components';
import { useAppData } from '../../core/data-context';
import type { AppData, Device, ThemePreference, VaultItem } from '../../core/types';
import { applyUpdate, useUpdateReady } from '../../pwa';
import { AccountPanel } from '../../setup/AccountPanel';
import { ago, formatSize, newestFirst } from './logic';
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

const AREAS: { value: VaultItem['area']; label: string }[] = [
  { value: 'vault', label: 'Vault' },
  { value: 'inbox', label: 'Inbox' },
  { value: 'drive', label: 'Drive' },
];

const DEVICES: Record<Device['kind'], { icon: IconType; label: string }> = {
  pc: { icon: DesktopIcon, label: 'PC' },
  phone: { icon: PhoneIcon, label: 'Phone' },
  watch: { icon: WatchIcon, label: 'Watch' },
};

const AUDIT_SHOWN = 20;
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const dayTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function StorageLists({ items }: { items: VaultItem[] }) {
  const [area, setArea] = useState<VaultItem['area']>('vault');
  return (
    <section className="core-hub-section" aria-labelledby="core-hub-storage">
      <h2 className="group-header" id="core-hub-storage">Storage</h2>
      <SegmentedTabs
        label="Storage"
        value={area}
        onChange={setArea}
        tabs={AREAS.map(({ value, label }) => {
          const rows = items.filter((item) => item.area === value);
          return {
            value,
            label,
            content: (
              <GroupedList>
                {rows.map((item) => (
                  <GroupedRow key={item.id} title={item.name} subtitle={<span className="num">{item.files} {item.files === 1 ? 'file' : 'files'}, {formatSize(item.sizeKb)}, updated {day.format(new Date(item.updatedAt))}</span>} />
                ))}
                {!rows.length && <GroupedRow title="Nothing listed" />}
              </GroupedList>
            ),
          };
        })}
      />
      <p className="group-footer">Sample data. Names and sizes only. No vault, inbox or drive is connected.</p>
    </section>
  );
}

function Status({ data }: { data: AppData }) {
  const { devices, vault, telemetry, audit } = data.core;
  const now = new Date();
  return (
    <>
      <GroupedList header="Devices" footer="Sample data. No device is connected.">
        {devices.map((device) => {
          const { icon: Icon, label } = DEVICES[device.kind];
          return (
            <GroupedRow
              key={device.id}
              leading={<Icon size={20} />}
              title={device.name}
              subtitle={<span className="num">{label}, last heartbeat {ago(device.lastSeen, now)}</span>}
              trailing={device.batteryPct === undefined ? undefined : <span className="num">{device.batteryPct}% battery</span>}
            />
          );
        })}
      </GroupedList>
      <StorageLists items={vault} />
      <GroupedList header="Telemetry" footer="Sample data. Nothing is measured yet.">
        {telemetry.map((metric) => (
          <GroupedRow key={metric.id} title={metric.label} trailing={<span className="num">{metric.value}{metric.unit && ` ${metric.unit}`}</span>} />
        ))}
      </GroupedList>
      <GroupedList header="Given to Agents" footer={`MCP audit log${audit.length > AUDIT_SHOWN ? `, newest ${AUDIT_SHOWN} of ${audit.length}` : ''}. Sample entries and your own switch changes. No agent is connected.`}>
        {newestFirst(audit, AUDIT_SHOWN).map((entry) => (
          <GroupedRow
            key={entry.id}
            title={entry.target}
            subtitle={<span className="num">{entry.actor}, {entry.action}, {dayTime.format(new Date(entry.at))}</span>}
            trailing={<Pill tone={entry.allowed ? 'success' : 'danger'}>{entry.allowed ? 'Allowed' : 'Blocked'}</Pill>}
          />
        ))}
        {!audit.length && <GroupedRow title="Nothing has been shared" />}
      </GroupedList>
    </>
  );
}

function AppControls() {
  const { status, reset } = useAppData();
  const update = useUpdateReady();
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy' | 'cancelled' | 'done' | 'failed'>('idle');
  const asking = step === 'confirm' || step === 'busy';

  const confirm = () => {
    setStep('busy');
    reset().then(() => setStep('done'), () => setStep('failed'));
  };
  // Read after the reset has rendered, so a save that failed is never reported as done.
  const message = step === 'failed' ? 'The reset did not work. Try again.'
    : step !== 'done' ? ''
      : status.state === 'volatile' ? 'Sample data is showing, but it could not be saved. Your old data may return when the app reopens.'
        : 'Sample data restored.';

  return (
    <section className="core-hub-section" aria-labelledby="core-hub-app">
      <h2 className="group-header" id="core-hub-app">App</h2>
      <div className="core-hub-panel">
        {update && (
          <>
            <p className="core-hub-text">A new version is ready.</p>
            <Button variant="primary" onClick={applyUpdate}>Update</Button>
          </>
        )}
        {asking ? (
          <>
            <p className="core-hub-text" id="core-hub-reset-warning">This deletes your notes, logs and settings on this device and loads sample data. It cannot be undone.</p>
            <div className="core-hub-actions" role="group" aria-labelledby="core-hub-reset-warning">
              <Button autoFocus onClick={() => setStep('cancelled')} disabled={step === 'busy'}>Cancel</Button>
              <Button variant="destructive" onClick={confirm} disabled={step === 'busy'}>Delete and reset</Button>
            </div>
          </>
        ) : (
          // Focus comes back here when the question closes.
          <Button autoFocus={step !== 'idle'} onClick={() => setStep('confirm')}>Reset sample data</Button>
        )}
        <p className={step === 'failed' || (step === 'done' && status.state === 'volatile') ? 'core-hub-error' : 'core-hub-text'} role="status">{message}</p>
      </div>
    </section>
  );
}

export default function CoreSheet({ open, onOpenChange }: CoreSheetProps) {
  const { data, status, dispatch } = useAppData();
  const [error, setError] = useState('');
  const send = async (command: Parameters<typeof dispatch>[0]) => {
    const result = await dispatch(command);
    setError(result.ok ? '' : result.error.message);
  };
  const access = data?.core.access;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Core" description="Brainstem">
      <p className="core-hub-error" role="alert">{error || (status.state === 'volatile' ? 'Changes are not being saved on this device and will be lost when the app closes.' : '')}</p>
      {data && access ? (
        <>
          <section className="hero core-hub-hero" aria-label="Agents can">
            <p className="hero-label">Agents can</p>
            <p className="hero-number">{access.read && access.write ? 'Read and write' : access.read ? 'Read only' : access.write ? 'Write only' : 'Nothing'}</p>
          </section>
          <GroupedList header="Agent access" footer="Takes effect only once a server exists. No agent can connect today. Your choice is kept for then.">
            <li className="row-item core-hub-switch">
              <Switch label="Agent Read" description={access.read ? 'On: agents may read your records' : 'Off: agents may not read your records'} checked={access.read} onCheckedChange={(read) => void send({ type: 'agents.setAccess', read })} />
            </li>
            <li className="row-item core-hub-switch">
              <Switch label="Agent Write" description={access.write ? 'On: agents may add and change records' : 'Off: agents may not add or change records'} checked={access.write} onCheckedChange={(write) => void send({ type: 'agents.setAccess', write })} />
            </li>
          </GroupedList>
          <Status data={data} />
        </>
      ) : <p className="loading" role="status">Loading</p>}
      <section className="core-hub-section">
        <h2 className="group-header">Appearance</h2>
        <SegmentedControl label="Appearance" options={THEMES} value={data?.settings.theme ?? 'system'} onChange={(theme) => void send({ type: 'settings.update', patch: { theme } })} />
      </section>
      <AccountPanel />
      <AppControls />
    </Sheet>
  );
}
