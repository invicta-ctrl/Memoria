// The single registry of regions.
import { HeartbeatIcon, BrainIcon, CrosshairIcon, BarbellIcon, NotePencilIcon, RepeatIcon, NetworkIcon, type IconType } from '../components/icons';
import type { ComponentType } from 'react';
import { dayKey } from './dates';
import { plannedOn } from './habits';
import { habitsDoneOn, isLowSleep, KAWING_ACTIVE_LIMIT, kawingActiveCount, memoryNodes, splitFor } from './rules';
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
  badge: (data: AppData, now: Date) => string | null;
}

export const REGIONS: RegionDefinition[] = [
  { id: 'pulse', name: 'Pulse', icon: HeartbeatIcon, load: () => import('../regions/pulse'), badge: (d, now) => (isLowSleep(d, dayKey(now)) ? 'Low sleep' : null) },
  { id: 'mind', name: 'Mind', icon: BrainIcon, load: () => import('../regions/mind'), badge: (d) => `${memoryNodes(d.mind).length} nodes` },
  { id: 'notes', name: 'Notes', icon: NotePencilIcon, load: () => import('../regions/notes'), badge: (d) => `${d.notes.length} notes` },
  { id: 'body', name: 'Body', icon: BarbellIcon, load: () => import('../regions/body'), badge: (d, now) => { const count = splitFor(d, dayKey(now)).length; return count ? `${count} today` : 'Rest day'; } },
  { id: 'rhythm', name: 'Rhythm', icon: RepeatIcon, load: () => import('../regions/rhythm'), badge: (d, now) => `${habitsDoneOn(d, dayKey(now))}/${plannedOn(d, dayKey(now)).length} today` },
  { id: 'focus', name: 'Focus', icon: CrosshairIcon, load: () => import('../regions/focus'), badge: (d) => `Kawing ${kawingActiveCount(d)}/${KAWING_ACTIVE_LIMIT}` },
  { id: 'network', name: 'Network', icon: NetworkIcon, load: () => import('../regions/network'), badge: (d) => `${d.people.length} people` },
];
