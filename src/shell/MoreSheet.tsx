import { useRef } from 'react';
import { GroupedList, GroupedRow, Sheet } from '../components';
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
        <GroupedList>
          {MORE.map((id) => {
            const { name, icon: Icon, badge } = REGIONS.find((r) => r.id === id)!;
            return <GroupedRow key={id} href={href(id)} leading={<span className={`row-tile accent-${id}`}><Icon size={22} /></span>} title={name} subtitle={(data && badge(data, now)) ?? undefined} />;
          })}
          <GroupedRow onClick={() => { leave(); openCore(); }} leading={<span className="row-tile"><CoreIcon size={22} /></span>} title="Core" subtitle="Devices, vault, settings" />
        </GroupedList>
      </div>
    </Sheet>
  );
}
