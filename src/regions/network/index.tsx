// Network: the people around you, drawn as rings with you in the middle, and listed for searching.
import { LockIcon, SearchNoneIcon } from '../../components/icons';
import { useCallback, useMemo, useState } from 'react';
import { EmptyState, GroupedList, GroupedRow, ScreenHeader, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { RING_LABELS, ringToken } from '../../core/rules';
import { href, navigate } from '../../core/router';
import { RINGS } from '../../core/types';
import { hasWebGL } from '../../core/webgl';
import { GraphView } from './GraphView';
import { buildGraph, byRing, isFriction, matches, visibleIds, type Filter } from './model';
import { Profile } from './Profile';
import './network.css';

const swatch = (ring: (typeof RINGS)[number]) => <span className={isFriction(ring) ? 'network-swatch network-swatch-friction' : 'network-swatch'} style={{ borderColor: `var(${ringToken(ring)})` }} aria-hidden />;

export default function NetworkRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const [filter, setFilter] = useState<Filter>('all');
  const [can3d, setCan3d] = useState(hasWebGL);
  const [view, setView] = useState<'3d' | 'flat'>('3d');
  const [query, setQuery] = useState('');
  // #/network/person/<id> links straight to a profile; a tap in the list or the map picks one in place.
  const linked = path[0] === 'person' ? path[1] : undefined;
  const [picked, setPicked] = useState<string | null>(null);
  const current = picked ?? linked;
  // Kept after closing, so the sheet still has its words while it slides away.
  const [shown, setShown] = useState(current);
  if (current && current !== shown) setShown(current);

  const ids = useMemo(() => (data ? visibleIds(data, filter) : new Set<string>()), [data, filter]);
  const graph = useMemo(() => (data ? buildGraph(data, ids) : null), [data, ids]);
  const fail = useCallback(() => setCan3d(false), []);
  const close = () => {
    setPicked(null);
    if (linked) navigate(href('network'), { replace: true });
  };

  const found = data ? data.people.filter((p) => ids.has(p.id) && matches(p, query)) : [];
  const flat = !can3d || view === 'flat';
  const label = `${flat ? 'Flat' : '3D'} map of ${graph?.nodes.length ?? 0} people in rings around you. Every person is also in the list.`;

  return (
    <div className="screen" data-area="network">
      <ScreenHeader title="Network" />
      {data && (
        <section className="hero" aria-label="Your people">
          <p className="hero-number">{data.people.length}<small>{data.people.length === 1 ? ' person' : ' people'}</small></p>
          <p className="hero-note num">{data.people.filter((p) => isFriction(p.ring)).length} with friction, drawn with dashed links</p>
        </section>
      )}
      {data && graph && (
        <div className="network-grid">
          <div className="network-column">
            <div className="network-controls">
              {can3d && <SegmentedControl label="View" options={[{ value: '3d', label: '3D' }, { value: 'flat', label: 'Flat' }]} value={view} onChange={setView} />}
              <SegmentedControl label="Show" options={[{ value: 'all', label: 'Everyone' }, { value: 'blood', label: 'Bloodlines' }]} value={filter} onChange={setFilter} />
            </div>
            {!can3d && <p className="network-note" role="status">3D is not available here, so this is the flat view.</p>}
            <div className="network-stage">
              <GraphView flat={flat} graph={graph} label={label} onSelect={setPicked} onFail={fail} />
            </div>
            <ul className="network-legend" aria-label="Rings, nearest first. Dashed links are friction.">
              {RINGS.map((ring) => <li key={ring}>{swatch(ring)}{RING_LABELS[ring]}</li>)}
            </ul>
          </div>

          <div className="network-column">
            <TextField label="Search people" type="search" autoComplete="off" hint="Name, @handle, group or ring" value={query} onChange={(e) => setQuery(e.target.value)} />
            <p className="network-note num" role="status">{found.length} of {ids.size} people</p>
            {found.length === 0 && <EmptyState icon={SearchNoneIcon} title="No one matches" description={filter === 'blood' ? 'Only your bloodline is being searched.' : 'Try another name, group or ring.'} />}
            {byRing(found).map(({ ring, people }) => (
              <GroupedList key={ring} header={RING_LABELS[ring]}>
                {people.map((person) => (
                  <GroupedRow
                    key={person.id}
                    leading={swatch(ring)}
                    title={person.name}
                    subtitle={[person.handle && `@${person.handle}`, ...person.groups].filter(Boolean).join(' · ') || undefined}
                    trailing={person.private ? <><LockIcon size={16} /><span className="visually-hidden">Private</span></> : undefined}
                    onClick={() => setPicked(person.id)}
                  />
                ))}
              </GroupedList>
            ))}
          </div>
          <Profile data={data} person={data.people.find((p) => p.id === shown)} open={current !== undefined} onClose={close} onSelect={setPicked} />
        </div>
      )}
    </div>
  );
}
