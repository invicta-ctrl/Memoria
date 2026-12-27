// What is connected, stored and shared: devices, storage, telemetry and the audit log.
import { useState } from 'react';
import { GroupedList, GroupedRow, Pill, SegmentedTabs } from '../../components';
import { DesktopIcon, PhoneIcon, WatchIcon, type IconType } from '../../components/icons';
import type { AppData, Device, VaultItem } from '../../core/types';
import { ago, batteryLow, formatSize, newestFirst } from './logic';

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
                  <GroupedRow key={item.id} title={item.name} subtitle={<span className="num">{item.files} {item.files === 1 ? 'file' : 'files'}, updated {day.format(new Date(item.updatedAt))}</span>} trailing={<span className="num">{formatSize(item.sizeKb)}</span>} />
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

export function Status({ data }: { data: AppData }) {
  const { devices, vault, telemetry, audit } = data.core;
  const now = new Date();
  // A new app has no device, storage or numbers, and shows no made-up ones. Saves from before the empty start keep theirs.
  const sample = audit.some((entry) => entry.actor !== 'You');
  return (
    <div className="core-hub-status">
      {!devices.length && !vault.length && !telemetry.length && <p className="group-footer">Devices and storage show here once a server is connected.</p>}
      {devices.length > 0 && (
        <GroupedList header="Devices" footer="Sample data. No device is connected.">
          {devices.map((device) => {
            const { icon: Icon, label } = DEVICES[device.kind];
            return (
              <GroupedRow
                key={device.id}
                leading={<Icon size={20} />}
                title={device.name}
                subtitle={<span className="num">{label}, last heartbeat {ago(device.lastSeen, now)}</span>}
                trailing={device.batteryPct === undefined ? undefined
                  : batteryLow(device.batteryPct) ? <Pill tone="warning">Low battery, {device.batteryPct}%</Pill>
                    : <span className="num">{device.batteryPct}% battery</span>}
              />
            );
          })}
        </GroupedList>
      )}
      {vault.length > 0 && <StorageLists items={vault} />}
      {telemetry.length > 0 && (
        <GroupedList header="Telemetry" footer="Sample data. Nothing is measured yet.">
          {telemetry.map((metric) => (
            <GroupedRow key={metric.id} title={metric.label} trailing={<span className="num core-hub-value">{metric.value}{metric.unit && ` ${metric.unit}`}</span>} />
          ))}
        </GroupedList>
      )}
      {audit.length > 0 && (
        <GroupedList header="Given to Agents" footer={`MCP audit log${audit.length > AUDIT_SHOWN ? `, newest ${AUDIT_SHOWN} of ${audit.length}` : ''}. ${sample ? 'Sample entries and your own switch changes' : 'Your own switch changes'}. No agent is connected.`}>
          {newestFirst(audit, AUDIT_SHOWN).map((entry) => (
            <GroupedRow
              key={entry.id}
              title={entry.target}
              subtitle={<span className="num">{entry.actor}, {entry.action}, {dayTime.format(new Date(entry.at))}</span>}
              trailing={<Pill tone={entry.allowed ? 'success' : 'danger'}>{entry.allowed ? 'Allowed' : 'Blocked'}</Pill>}
            />
          ))}
        </GroupedList>
      )}
    </div>
  );
}
