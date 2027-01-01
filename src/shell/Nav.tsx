import { CoreIcon, HouseIcon, MoreIcon, type IconType } from '../components/icons';
import { REGIONS } from '../core/regions.manifest';
import { href, openCore } from '../core/router';
import { useTotals } from '../core/use-totals';
import type { AppData, RegionId } from '../core/types';

type Active = RegionId | null | undefined;

/** The areas with their own tab on a phone. The rest are under More. */
export const TABS: RegionId[] = ['pulse', 'focus', 'body'];
export const MORE: RegionId[] = ['notes', 'rhythm', 'mind', 'network'];

const region = (id: RegionId) => REGIONS.find((r) => r.id === id)!;

function Item({ to, current, icon: Icon, name, badge, area }: { to: string; current: boolean; icon: IconType; name: string; badge?: string | null; area?: RegionId }) {
  return (
    <li>
      <a className="nav-link" data-area={area} href={to} aria-current={current ? 'page' : undefined}>
        <span><Icon size={24} filled={current} /></span>
        <span className="nav-name">{name}</span>
        {badge && <span className="nav-badge num">{badge}</span>}
      </a>
    </li>
  );
}

export function Dock({ active, onMore }: { active: Active; onMore: () => void }) {
  const inMore = MORE.includes(active as RegionId);
  return (
    <nav className="dock" aria-label="Regions">
      <ul>
        <Item to={href()} current={active === null} icon={HouseIcon} name="Home" />
        {TABS.map((id) => <Item key={id} to={href(id)} current={active === id} icon={region(id).icon} name={region(id).name} area={id} />)}
        <li>
          <button type="button" className="nav-link" data-area={inMore ? active ?? undefined : undefined} aria-haspopup="dialog" aria-current={inMore ? 'true' : undefined} onClick={onMore}>
            <span><MoreIcon size={24} filled={inMore} /></span>
            <span className="nav-name">More</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

export function Sidebar({ active, data }: { active: Active; data: AppData | null }) {
  const now = new Date();
  const totals = useTotals(data);
  return (
    <nav className="sidebar" aria-label="Regions">
      <p className="brand">Memoria</p>
      <ul>
        <Item to={href()} current={active === null} icon={HouseIcon} name="Home" />
        {REGIONS.map(({ id, name, icon, badge }) => <Item key={id} to={href(id)} current={active === id} icon={icon} name={name} badge={data && badge(data, now, totals)} area={id} />)}
      </ul>
      <button type="button" className="nav-link sidebar-core" aria-haspopup="dialog" onClick={openCore}>
        <span><CoreIcon size={24} /></span>
        <span className="nav-name">Core</span>
      </button>
    </nav>
  );
}
