import { useRef } from 'react';
import { Sheet } from '../components';
import { CoreIcon, SearchIcon } from '../components/icons';
import { useAppData } from '../core/data-context';
import { REGIONS } from '../core/regions.manifest';
import { href, openCore } from '../core/router';
import { useTotals } from '../core/use-totals';
import { MORE } from './Nav';

export default function MoreSheet({ open, onClose, onSearch }: { open: boolean; onClose: () => void; onSearch: () => void }) {
  const { data } = useAppData();
  const left = useRef(false);
  const now = new Date();
  const totals = useTotals(data);
  const leave = () => {
    left.current = true;
    onClose();
  };
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="More" returnTo={() => (left.current ? document.getElementById('main') : null)}>
      {/* A click on a link closes the sheet; the router does the rest. */}
      <div onClick={(event) => { if ((event.target as Element).closest('a')) leave(); }}>
        <ul className="more-grid">
          {MORE.map((id) => {
            const { name, icon: Icon, badge } = REGIONS.find((r) => r.id === id)!;
            return (
              <li key={id}>
                <a href={href(id)} data-area={id}>
                  <span className="more-icon"><Icon size={24} filled /></span>
                  <b>{name}</b>
                  <span>{data && badge(data, now, totals)}</span>
                </a>
              </li>
            );
          })}
          {/* A screen with its own top row (.page-bar) has no search button on a phone. */}
          <li className="more-core">
            <button type="button" onClick={() => { left.current = true; onSearch(); }}>
              <span className="more-icon"><SearchIcon size={24} /></span>
              <b>Search</b>
              <span>Notes, tasks, people, workouts</span>
            </button>
          </li>
          <li className="more-core">
            <button type="button" onClick={() => { leave(); openCore(); }}>
              <span className="more-icon"><CoreIcon size={24} /></span>
              <b>Core</b>
              <span>Devices, vault, settings</span>
            </button>
          </li>
        </ul>
      </div>
    </Sheet>
  );
}
