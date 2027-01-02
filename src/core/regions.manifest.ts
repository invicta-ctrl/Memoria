// The single registry of regions. Each is an app of its own: the launcher has an icon for it, and it has its own screens.
import type { Totals } from './totals';
import { BookIcon, BarbellIcon, BrainIcon, CalendarDotIcon, CalendarIcon, ChartIcon, CrosshairIcon, FolderIcon, HashIcon, HeartbeatIcon, MealIcon, NetworkIcon, NotePencilIcon, RepeatIcon, UsersIcon, type IconType } from '../components/icons';
import type { ComponentType } from 'react';
import { addDays, dayKey } from './dates';
import { plannedOn } from './habits';
import { habitsDoneOn, isLowSleep, memoryNodes, mindIsEmpty, splitFor } from './rules';
import type { AppData, RegionId } from './types';

/** What every region component receives. */
export interface RegionProps {
  /** The route after the region: #/focus/calendar gives ['calendar']. */
  path: string[];
}

/** One of an app's own screens, in the bar that only that app shows. */
export interface AppScreen {
  name: string;
  icon: IconType;
  /** The first part of its address after the region; '' for the screen the app opens on. */
  path: string;
  /** Other first parts that belong to it, such as a page opened from it. Any that no screen names belongs to the first. */
  also?: string[];
}

export interface RegionDefinition {
  id: RegionId;
  /** The human action name. */
  name: string;
  icon: IconType;
  load: () => Promise<{ default: ComponentType<RegionProps> }>;
  /** Its own screens, first the one it opens on. An app of one screen has none. */
  screens?: AppScreen[];
  /** A few words of live state for the launcher, or null. `totals` counts everything, where there is more than what is saved here. */
  badge: (data: AppData, now: Date, totals?: Totals | null) => string | null;
}

const NOTES: AppScreen[] = [
  { name: 'Diary', icon: BookIcon, path: '', also: ['diary'] },
  { name: 'All', icon: NotePencilIcon, path: 'all', also: ['card'] },
  { name: 'Topics', icon: HashIcon, path: 'topics', also: ['topic'] },
  { name: 'People', icon: UsersIcon, path: 'people' },
  { name: 'Dates', icon: CalendarIcon, path: 'dates' },
];
const BODY: AppScreen[] = [
  { name: 'Today', icon: CalendarDotIcon, path: '' },
  { name: 'Train', icon: BarbellIcon, path: 'train', also: ['run', 'session', 'workout', 'exercises', 'exercise', 'plans', 'go'] },
  { name: 'Eat', icon: MealIcon, path: 'fuel', also: ['meal', 'cook', 'kitchen', 'learned'] },
  { name: 'Progress', icon: ChartIcon, path: '3d' },
];
const RHYTHM: AppScreen[] = [
  { name: 'Today', icon: CalendarDotIcon, path: '' },
  { name: 'Statistics', icon: ChartIcon, path: 'statistics' },
];
const FOCUS: AppScreen[] = [
  { name: 'Today', icon: CalendarDotIcon, path: '' },
  { name: 'Projects', icon: FolderIcon, path: 'projects' },
  { name: 'Calendar', icon: CalendarIcon, path: 'calendar' },
  { name: 'Statistics', icon: ChartIcon, path: 'statistics' },
];

export const REGIONS: RegionDefinition[] = [
  { id: 'pulse', name: 'Pulse', icon: HeartbeatIcon, load: () => import('../regions/pulse'), badge: (d, now) => (isLowSleep(d, dayKey(now)) ? 'Low sleep' : null) },
  { id: 'mind', name: 'Mind', icon: BrainIcon, load: () => import('../regions/mind'), badge: (d, _, totals) => { const nodes = totals?.nodes ?? (mindIsEmpty(d) ? 0 : memoryNodes(d.mind).length); return nodes ? `${nodes.toLocaleString('en-US')} nodes` : null; } },
  { id: 'notes', name: 'Notes', icon: NotePencilIcon, load: () => import('../regions/notes'), screens: NOTES, badge: (d, _, totals) => { const notes = totals?.notes ?? d.notes.length; return notes ? `${notes.toLocaleString('en-US')} notes` : null; } },
  { id: 'body', name: 'Body', icon: BarbellIcon, load: () => import('../regions/body'), screens: BODY, badge: (d, now) => { const count = splitFor(d, dayKey(now)).length; return count ? `${count} today` : d.body.split.length ? 'Rest day' : null; } },
  { id: 'rhythm', name: 'Rhythm', icon: RepeatIcon, load: () => import('../regions/rhythm'), screens: RHYTHM, badge: (d, now) => { const planned = plannedOn(d, dayKey(now)).length; return planned ? `${habitsDoneOn(d, dayKey(now))}/${planned} today` : null; } },
  { id: 'focus', name: 'Focus', icon: CrosshairIcon, load: () => import('../regions/focus'), screens: FOCUS, badge: (d, now) => { const by = addDays(dayKey(now), 1); const due = d.focus.tasks.filter((t) => t.status === 'active' && t.due && t.due <= by).length; return due ? `${due} due` : null; } },
  { id: 'network', name: 'Network', icon: NetworkIcon, load: () => import('../regions/network'), badge: (d) => (d.people.length > 1 ? `${d.people.length - 1} ${d.people.length > 2 ? 'people' : 'person'}` : null) },
];

/** The screen of an app that an address is on. */
export const screenAt = (screens: AppScreen[], path: string[]): AppScreen =>
  screens.find((screen) => screen.path === (path[0] ?? '') || screen.also?.includes(path[0] ?? '')) ?? screens[0]!;
