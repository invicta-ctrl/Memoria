import { useRef } from 'react';
import { Sheet } from '../components';
import { CoreIcon } from '../components/icons';
import { useAppData } from '../core/data-context';
import { REGIONS } from '../core/regions.manifest';
import { href, openCore } from '../core/router';
import { MORE } from './Nav';

export default function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useAppData();
  const left = useRef(false);
  const now = new Date();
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
                  <span>{data && badge(data, now)}</span>
                </a>
              </li>
            );
          })}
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
