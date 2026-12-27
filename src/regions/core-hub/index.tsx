// The Brainstem sheet, opened by the Core pill. Everything about devices, storage and agents is sample data
// until Phase 1 adds a server.
import { useRef, useState } from 'react';
import { GroupedList, GroupedRow, SegmentedControl, Sheet, Switch } from '../../components';
import { useAppData } from '../../core/data-context';
import { href } from '../../core/router';
import type { ThemePreference } from '../../core/types';
import { AccountPanel } from '../../setup/AccountPanel';
import { AppControls } from './AppControls';
import { Copies } from './Copies';
import { Status } from './Status';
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
  const send = async (command: Parameters<typeof dispatch>[0]) => {
    const result = await dispatch(command);
    setError(result.ok ? '' : result.error.message);
  };
  const access = data?.core.access;
  // Leaving by a link hands the focus to the new screen, not back to the button that opened this sheet.
  const left = useRef(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Core" description="Brainstem" returnTo={() => (left.current ? ((left.current = false), document.getElementById('main')) : null)}>
      <p className="core-hub-error" role="alert">{error || (status.state === 'volatile' ? 'Changes are not being saved on this device and will be lost when the app closes.' : '')}</p>
      {access ? (
        <>
          <section className="hero core-hub-hero" aria-label="Agents can">
            <p className="hero-label">Agents can</p>
            <p className="hero-number">{access.read && access.write ? 'Read and write' : access.read ? 'Read only' : access.write ? 'Write only' : 'Nothing'}</p>
            <p className="hero-note">No agent can connect today.</p>
          </section>
          <GroupedList header="Agent access" footer="Takes effect only once a server exists. Your choice is kept for then.">
            <li className="row-item core-hub-switch">
              <Switch label="Agent Read" description={access.read ? 'On: agents may read your records' : 'Off: agents may not read your records'} checked={access.read} onCheckedChange={(read) => void send({ type: 'agents.setAccess', read })} />
            </li>
            <li className="row-item core-hub-switch">
              <Switch label="Agent Write" description={access.write ? 'On: agents may add and change records' : 'Off: agents may not add or change records'} checked={access.write} onCheckedChange={(write) => void send({ type: 'agents.setAccess', write })} />
            </li>
          </GroupedList>
        </>
      ) : <p className="loading" role="status">Loading</p>}
      <section className="core-hub-section" aria-labelledby="core-hub-appearance">
        <h2 className="group-header" id="core-hub-appearance">Appearance</h2>
        <SegmentedControl label="Appearance" options={THEMES} value={data?.settings.theme ?? 'system'} onChange={(theme) => void send({ type: 'settings.update', patch: { theme } })} />
      </section>
      <div onClick={(event) => { if ((event.target as Element).closest('a')) left.current = true; }}>
        <GroupedList header="Sources">
          <GroupedRow href={href('notes', 'sources')} title="Folders and files" subtitle="What living notes may read" />
        </GroupedList>
      </div>
      <AccountPanel />
      <Copies />
      <AppControls />
      {/* What can be acted on comes first; these lists are sample data to read. */}
      {data && <Status data={data} />}
    </Sheet>
  );
}
