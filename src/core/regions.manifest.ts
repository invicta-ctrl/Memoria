// The single registry of regions.
import type { Totals } from './totals';
import { HeartbeatIcon, BrainIcon, CrosshairIcon, BarbellIcon, NotePencilIcon, RepeatIcon, NetworkIcon, type IconType } from '../components/icons';
import type { ComponentType } from 'react';
import { dayKey } from './dates';
import { plannedOn } from './habits';
import { habitsDoneOn, isLowSleep, KAWING_ACTIVE_LIMIT, kawingActiveCount, memoryNodes, mindIsEmpty, splitFor } from './rules';
import type { AppData, RegionId } from './types';

/** What every region component receives. */
export interface RegionProps {
  /** The route after the region: #/focus/calendar gives ['calendar']. */
  path: string[];
}

export interface RegionDefinition {
  id: RegionId;
  /** The human action name. */
  name: string;
  icon: IconType;
  load: () => Promise<{ default: ComponentType<RegionProps> }>;
  /** A few words of live state for the launcher, or null. */
  /** `totals` counts everything, where there is more than what is saved here. */
  badge: (data: AppData, now: Date, totals?: Totals | null) => string | null;
}

export const REGIONS: RegionDefinition[] = [
  { id: 'pulse', name: 'Pulse', icon: HeartbeatIcon, load: () => import('../regions/pulse'), badge: (d, now) => (isLowSleep(d, dayKey(now)) ? 'Low sleep' : null) },
  { id: 'mind', name: 'Mind', icon: BrainIcon, load: () => import('../regions/mind'), badge: (d, _, totals) => { const nodes = totals?.nodes ?? (mindIsEmpty(d) ? 0 : memoryNodes(d.mind).length); return nodes ? `${nodes.toLocaleString('en-US')} nodes` : null; } },
  { id: 'notes', name: 'Notes', icon: NotePencilIcon, load: () => import('../regions/notes'), badge: (d, _, totals) => { const notes = totals?.notes ?? d.notes.length; return notes ? `${notes.toLocaleString('en-US')} notes` : null; } },
  { id: 'body', name: 'Body', icon: BarbellIcon, load: () => import('../regions/body'), badge: (d, now) => { const count = splitFor(d, dayKey(now)).length; return count ? `${count} today` : d.body.split.length ? 'Rest day' : null; } },
  { id: 'rhythm', name: 'Rhythm', icon: RepeatIcon, load: () => import('../regions/rhythm'), badge: (d, now) => { const planned = plannedOn(d, dayKey(now)).length; return planned ? `${habitsDoneOn(d, dayKey(now))}/${planned} today` : null; } },
  { id: 'focus', name: 'Focus', icon: CrosshairIcon, load: () => import('../regions/focus'), badge: (d) => (d.focus.projects.some((p) => p.track === 'kawing') ? `Kawing ${kawingActiveCount(d)}/${KAWING_ACTIVE_LIMIT}` : null) },
  { id: 'network', name: 'Network', icon: NetworkIcon, load: () => import('../regions/network'), badge: (d) => (d.people.length > 1 ? `${d.people.length - 1} ${d.people.length > 2 ? 'people' : 'person'}` : null) },
];
