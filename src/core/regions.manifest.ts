// The single registry of regions. Each shows a bold action name over its quiet biological name.
import { HeartbeatIcon, BrainIcon, CrosshairIcon, BarbellIcon, NotePencilIcon, RepeatIcon, NetworkIcon, type IconType } from '../components/icons';
import type { ComponentType } from 'react';
import { dayKey } from './dates';
import { habitsDoneOn, isLowSleep, KAWING_ACTIVE_LIMIT, kawingActiveCount, splitFor } from './rules';
import type { AppData, RegionId } from './types';

/** What every region component receives. */
export interface RegionProps {
  /** The route after the region: #/focus/calendar gives ['calendar']. */
  path: string[];
}

export interface RegionDefinition {
  id: RegionId;
  /** The bold human action name. */
  name: string;
  /** The quiet biological subtitle. */
  brain: string;
  icon: IconType;
  load: () => Promise<{ default: ComponentType<RegionProps> }>;
  /** A few words of live state for the launcher, or null. */
  badge: (data: AppData, now: Date) => string | null;
}

export const REGIONS: RegionDefinition[] = [
  { id: 'pulse', name: 'Pulse', brain: 'Executive Cortex', icon: HeartbeatIcon, load: () => import('../regions/pulse'), badge: (d, now) => (isLowSleep(d, dayKey(now)) ? 'Low sleep' : null) },
  { id: 'mind', name: 'Mind', brain: 'Connectome', icon: BrainIcon, load: () => import('../regions/mind'), badge: (d) => `${d.mind.nodes.length} nodes` },
  { id: 'notes', name: 'Notes', brain: 'Hippocampus', icon: NotePencilIcon, load: () => import('../regions/notes'), badge: (d) => `${d.notes.length} notes` },
  { id: 'body', name: 'Body', brain: 'Motor Cortex', icon: BarbellIcon, load: () => import('../regions/body'), badge: (d, now) => { const count = splitFor(d, dayKey(now)).length; return count ? `${count} today` : 'Rest day'; } },
  { id: 'rhythm', name: 'Rhythm', brain: 'Basal Ganglia', icon: RepeatIcon, load: () => import('../regions/rhythm'), badge: (d, now) => `${habitsDoneOn(d, dayKey(now))}/${d.rhythm.habits.length} today` },
  { id: 'focus', name: 'Focus', brain: 'Prefrontal', icon: CrosshairIcon, load: () => import('../regions/focus'), badge: (d) => `Kawing ${kawingActiveCount(d)}/${KAWING_ACTIVE_LIMIT}` },
  { id: 'network', name: 'Network', brain: 'Fusiform Gyrus', icon: NetworkIcon, load: () => import('../regions/network'), badge: (d) => `${d.people.length} people` },
];
