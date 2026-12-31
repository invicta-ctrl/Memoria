// Domain types for every region. Everything here is plain JSON so the Phase 1 API can carry it unchanged.
import type { HABIT_ICONS } from './habit-commands';

export const REGION_IDS = ['pulse', 'mind', 'notes', 'body', 'rhythm', 'focus', 'network'] as const;
export type RegionId = (typeof REGION_IDS)[number];
/** Local calendar day, YYYY-MM-DD. */
export type DayKey = string;
export type IsoDateTime = string;

export type ThemePreference = 'dark' | 'light' | 'system';

/** The owner's own profile card. It is typed in by hand and nothing here is guessed. */
export interface Me {
  nickname?: string;
  /** One short line under the name. */
  line?: string;
  /** A small JPEG as a data: address. */
  photo?: string;
  birthday?: DayKey;
  /** In years, for the life bar. LIFE_EXPECTANCY until it is changed. */
  expectedAge?: number;
}

export interface Settings {
  theme: ThemePreference;
  /** Missing until something on the profile is filled in. */
  me?: Me;
  /** Pampanga Heat Adjust for runs. */
  heatAdjust: boolean;
  heatIndexC: number;
  restSeconds: number;
  /** 0 while no food targets are set, as in a new app. */
  proteinTargetG: number;
  /** The person's own calories for each kind of day. Without them, 1500, 1750 and 2000. */
  kcalTargets?: Record<DayIntensity, number>;
  /** The most to spend on one serving, in pesos. */
  servingBudget?: number;
  /** Kinds of food that are never suggested. */
  avoid?: FoodKind[];
  /** When a copy was last saved outside the app. */
  copiedAt?: IsoDateTime;
}

/* Pulse */

export interface Priority {
  date: DayKey;
  title: string;
  done: boolean;
  /** Set when the priority is a Focus task; completing the task marks it done. */
  taskId?: string;
}

export interface SleepLog {
  date: DayKey;
  hours: number;
  quality: 'sharp' | 'ok' | 'foggy';
}

/* Body */

export const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves'] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
/** Sets per muscle. A secondary muscle counts half a set. */
export type MuscleSets = Record<MuscleGroup, number>;

export interface Exercise {
  id: string;
  name: string;
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
}

export type SessionType = 'run' | 'lift' | 'bjj';
export type DayIntensity = 'rest' | 'moderate' | 'heavy';
export type RunKind = 'easy' | 'tempo' | 'intervals' | 'long';

export interface PlannedExercise {
  exerciseId: string;
  sets: number;
  /** 1 for a set by time. */
  reps: number;
  loadKg?: number;
  /** A set by time. */
  seconds?: number;
  /** When it differs from the workout's rest. */
  restSec?: number;
}

/** One exercise of a saved workout. Exactly one of `reps` and `seconds` is set. */
export interface WorkoutItem {
  id: string;
  exerciseId: string;
  sets: number;
  reps?: number;
  seconds?: number;
  loadKg?: number;
  /** Only when it differs from the workout's. */
  restSec?: number;
}

/** A workout written once and done any number of times. Its days are the rows of the split that point to it. */
export interface Workout {
  id: string;
  name: string;
  /** Rest between sets, for every exercise that has none of its own. */
  restSec: number;
  items: WorkoutItem[];
}

export interface SplitSession {
  id: string;
  /** 0 is Sunday, as in Date#getDay. */
  weekday: number;
  time: string;
  type: SessionType;
  title: string;
  exercises: PlannedExercise[];
  run?: { kind: RunKind; distanceKm: number };
  intensity: DayIntensity;
  /** The saved workout this row was written from. */
  workoutId?: string;
  /** The first day it counts as planned. Without one it always has. */
  since?: DayKey;
}

export interface SetLog {
  exerciseId: string;
  /** 1 for a set by time. */
  reps: number;
  loadKg: number;
  seconds?: number;
  rpe?: number;
}

export interface RunLog {
  distanceKm: number;
  durationSec: number;
  heatAdjusted: boolean;
  /** HH:MM, when the person gave it. */
  start?: string;
}

export interface WorkoutSession {
  id: string;
  date: DayKey;
  completedAt: IsoDateTime;
  splitId?: string;
  workoutId?: string;
  type: SessionType;
  title: string;
  sets: SetLog[];
  run?: RunLog;
  durationMin: number;
  /** How hard it was, 1 to 10, as the person judged it. */
  effort?: number;
  note?: string;
  /** What it added to its week and how hard it made its day, kept so that an edit or a delete can take it back. */
  muscles: Partial<MuscleSets>;
  intensity: DayIntensity;
}

/** Kinds of food a person may have to stay away from. */
export const FOOD_KINDS = ['pork', 'beef', 'chicken', 'fish', 'shellfish', 'egg', 'milk', 'soy', 'wheat', 'peanut'] as const;
export type FoodKind = (typeof FOOD_KINDS)[number];

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

/** A food of the person's own, by the serving. One tap logs it. */
export interface MealUsual {
  id: string;
  name: string;
  kcal: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
}

export interface MealEntry {
  id: string;
  date: DayKey;
  at: IsoDateTime;
  name: string;
  kcal: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
  /** Missing on meals from before it was asked. */
  slot?: MealSlot;
  usualId?: string;
  /** The recipe it was cooked from. */
  recipeId?: string;
}

/** What the person said about one ingredient, one recipe (`recipe:<id>`) or one learned pattern (`usual:<slot>`). */
export interface KitchenItem {
  id: string;
  /** At home since that day. */
  have?: DayKey;
  /** On the shopping list. */
  buy?: boolean;
  /** What the person last paid, in pesos for a kilogram, and when. */
  pricePerKg?: number;
  pricedOn?: DayKey;
  /** The last day it was turned down. */
  no?: DayKey;
}

export type FuelTarget = 1500 | 1750 | 2000;

export interface FuelDay {
  date: DayKey;
  intensity: DayIntensity;
  targetKcal: FuelTarget;
  /** The level chosen by hand. Taking a workout away never goes against it. */
  hand?: DayIntensity;
}

/** `weekly_body_snapshots`: one per week, Monday first. Drives the heatmap and its week scrubber. */
export interface WeeklyBodySnapshot {
  weekStart: DayKey;
  sets: MuscleSets;
}

/** Monthly morph sliders, each 0 to 1. */
export interface BodyMorph {
  bodyFat: number;
  shoulders: number;
  waist: number;
  muscle: number;
}

/** `body_snapshots`: one per month. */
export interface BodySnapshot {
  /** YYYY-MM */
  month: string;
  heightCm: number;
  weightKg: number;
  morph: BodyMorph;
}

/** Muscles as the recovery estimate groups them. */
export const RECOVERY_AREAS = ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'] as const;
export type RecoveryArea = (typeof RECOVERY_AREAS)[number];

export const EQUIPMENT = ['gym', 'dumbbells', 'bar', 'none', 'mat', 'road'] as const;
export type Equipment = (typeof EQUIPMENT)[number];
/** Time since the last regular training, as first use asks it. */
export type LastTrained = 'week' | 'weeks' | 'months' | 'longer';

/** The patterns that change a suggestion. Each can be switched off. */
export const PLAN_RULES = ['load', 'longrun', 'break', 'slot', 'size'] as const;
export type PlanRule = (typeof PLAN_RULES)[number];

/** What the person decided about the plan, one row each. The weekly split itself stays in `split`. */
export type PlanMark = { id: string; date: DayKey } & (
  /** One planned session of one day: done on another day, or let go when `to` is null. `date` is the day it was planned for. */
  | { kind: 'change'; splitId: string; to: DayKey | null }
  | { kind: 'setup'; daysPerWeek: number; equipment: Equipment[]; last: LastTrained }
  /** How to come back after a break. */
  | { kind: 'restart'; mode: 'repeat' | 'ahead' | 'ease' }
  /** A suggestion turned down or taken back. The id holds which. */
  | { kind: 'undo' }
  /** `since` forgets what came before that day. */
  | { kind: 'rule'; rule: PlanRule; off: boolean; wrong?: boolean; since?: DayKey }
  /** The person's own word on a muscle, for one day. */
  | { kind: 'recovery'; area: RecoveryArea; ready: boolean }
);

export interface BodyState {
  exercises: Exercise[];
  split: SplitSession[];
  workouts: Workout[];
  plan: PlanMark[];
  sessions: WorkoutSession[];
  usuals: MealUsual[];
  kitchen: KitchenItem[];
  meals: MealEntry[];
  fuelDays: FuelDay[];
  weekly: WeeklyBodySnapshot[];
  monthly: BodySnapshot[];
}

/* Rhythm */

export type HabitIcon = (typeof HABIT_ICONS)[number];

export interface Habit {
  id: string;
  label: string;
  detail: string;
  /** Events that tick this habit on their day. */
  autoTick: MemoryEventKind[];
  /** Days on which it was done. */
  history: DayKey[];
  icon?: HabitIcon;
  /** An amount to reach each day, with its unit and the size of one step. All three or none. */
  target?: number;
  unit?: string;
  step?: number;
  /** Weekdays it is planned on, 0 is Sunday. Absent means every day. */
  days?: number[];
  /** Days before this one are not counted. */
  startedOn?: DayKey;
  /** Days from this one on are not counted. */
  archivedOn?: DayKey;
}

/** One habit on one day that has an amount or was skipped. The id is `<habit>:<day>`. */
export interface HabitLog {
  id: string;
  habitId: string;
  date: DayKey;
  amount?: number;
  skipped?: boolean;
}

export interface ResetSession {
  id: string;
  at: IsoDateTime;
  minutes: number;
}

export interface RhythmState {
  habits: Habit[];
  resets: ResetSession[];
  logs: HabitLog[];
}

/* Focus */

/** 'own' is a project the person named, in none of the other three. */
export type Track = 'academic' | 'kawing' | 'astral' | 'own';

export interface Project {
  id: string;
  track: Track;
  name: string;
  description: string;
}

export type TaskStatus = 'active' | 'done' | 'parked';

export interface Task {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  createdAt: IsoDateTime;
  due?: DayKey;
  delegateTo?: string;
  completedAt?: IsoDateTime;
  /** An amount to reach, with its unit and the size of one step. All three or none. */
  target?: number;
  unit?: string;
  step?: number;
  /** How far it has come towards the target. Absent is 0. */
  amount?: number;
}

export type RcaPercent = 0 | 25 | 50 | 75;

/** One of the 48 cylinders of the recycled-concrete-aggregate thesis matrix. */
export interface MatrixCell {
  id: string;
  rcaPercent: RcaPercent;
  ageDays: 7 | 14 | 28;
  specimen: 1 | 2 | 3 | 4;
  status: 'planned' | 'cast' | 'curing' | 'tested';
  strengthMpa?: number;
}

export interface Pointer {
  id: string;
  title: string;
  note: string;
}

export interface FocusState {
  projects: Project[];
  tasks: Task[];
  thesisMatrix: MatrixCell[];
  pointers: Pointer[];
}

/* Notes */

/** Whose words a text is. Every text in a note says so, and nothing may change one of `me`. */
export type Author = 'me' | 'ai' | 'other';

/** Where words that are not the person's own came from. */
export interface Source {
  /** The app or person, as it should be shown. */
  name?: string;
  link?: string;
}

/**
 * One text of a note. `original` is what was captured: one block, or several in turn for a conversation. `thought`
 * is what the person added later, and `derived` a machine's cleanup or translation of the original.
 */
export interface TextBlock {
  id: string;
  kind: 'original' | 'thought' | 'derived';
  by: Author;
  text: string;
  at: IsoDateTime;
  from?: Source;
}

export interface Note {
  id: string;
  createdAt: IsoDateTime;
  date: DayKey;
  source: 'text' | 'voice';
  durationSec?: number;
  /** In the order they were added. Blocks are appended and never rewritten. */
  blocks: TextBlock[];
  /** From the person's words only: typed, or written down from their voice. */
  tags: string[];
  links: string[];
  handles: string[];
  /** Marked private on the PC. It shows a lock, and its words stay out of previews. */
  private?: true;
}

/** A thing notes link to by name that is not a person or a project: made by the first [[link]] that names it. */
export interface Topic {
  id: string;
  name: string;
  /** Other names for the same thing, old ones included. A link by any of them finds it. */
  also: string[];
  createdAt: IsoDateTime;
}

/** What the person decided about one suggested link. The note's own text is never touched. */
export interface NoteLink {
  /** Made from the pair, so the same pair decided on two devices is one record. */
  id: string;
  noteId: string;
  /** 'topic:<id>', 'tag:<tag>', 'person:<id>', 'project:<id>' or 'note:<id>', as the Mind names its nodes. */
  to: string;
  state: 'linked' | 'dismissed';
  /** Who suggested it. Only rules do. */
  by: 'rule';
  why: string;
  at: IsoDateTime;
}

/* Network */

/** Ego-centered rings, nearest first. Tension and enemy are drawn dashed. */
export const RINGS = ['self', 'family', 'best_friend', 'friend', 'bjj_partner', 'colleague', 'acquaintance', 'tension', 'enemy'] as const;
export type Ring = (typeof RINGS)[number];

export const RELATION_KEYS = ['partner', 'parent', 'child', 'sibling', 'relative', 'friend', 'classmate', 'coworker', 'mentor'] as const;
export type RelationKey = (typeof RELATION_KEYS)[number];

export interface Fact {
  id: string;
  text: string;
  origin: 'own' | 'derived';
}

/**
 * Mirrors the YAML front matter of a person note: type, tags, name, groups, closeness (1 to 10, optional),
 * knows, the relation keys (lists of "[[Name]]" links, saying what that person is to this one), is_self and private.
 * id, ring, handle and facts are app fields.
 */
export type Person = {
  id: string;
  type: 'person';
  tags: string[];
  name: string;
  groups: string[];
  closeness?: number;
  knows?: string[];
  is_self?: boolean;
  private: boolean;
  ring: Ring;
  handle?: string;
  /** Only on yourself, from the setup: a small square JPEG as a data: address, and the birth date. */
  picture?: string;
  birthDate?: DayKey;
  facts: Fact[];
  /** Earlier names, so that a [[link]] written with one still finds them. */
  also?: string[];
} & Partial<Record<RelationKey, string[]>>;

/* Mind */

export type MindNodeKind = 'hub' | 'note' | 'thought' | 'workout' | 'task' | 'tag' | 'person' | 'topic' | 'project' | 'card';
/** Life pillar for the Pillar Cluster morph. */
/** 'none' is shown as "Not sorted": nothing says where it belongs. */
export const PILLARS = ['academic', 'kawing', 'astral', 'body', 'mind', 'people', 'none'] as const;
export type Pillar = (typeof PILLARS)[number];

export interface MindNode {
  id: string;
  kind: MindNodeKind;
  label: string;
  region: RegionId;
  pillar: Pillar;
  createdAt: IsoDateTime;
  refId?: string;
  private?: boolean;
}

export interface MindEdge {
  id: string;
  source: string;
  target: string;
  kind: 'belongs' | 'tagged' | 'mentions' | 'links' | 'knows' | 'adds';
}

export interface MindState {
  nodes: MindNode[];
  edges: MindEdge[];
}

/* Core hub (Brainstem) */

export interface Device {
  id: string;
  name: string;
  kind: 'pc' | 'phone' | 'watch';
  lastSeen: IsoDateTime;
  batteryPct?: number;
}

export interface VaultItem {
  id: string;
  area: 'vault' | 'inbox' | 'drive';
  name: string;
  files: number;
  sizeKb: number;
  updatedAt: IsoDateTime;
}

export interface TelemetryMetric {
  id: string;
  label: string;
  value: number;
  unit: string;
}

export interface AuditEntry {
  id: string;
  at: IsoDateTime;
  actor: string;
  action: 'read' | 'write' | 'switch';
  target: string;
  allowed: boolean;
}

export interface CoreState {
  devices: Device[];
  vault: VaultItem[];
  telemetry: TelemetryMetric[];
  audit: AuditEntry[];
  access: { read: boolean; write: boolean };
}

/* Neural bus */

export type MemoryEventKind = 'workout.completed' | 'note.captured' | 'note.thought_added' | 'task.completed' | 'meal.logged' | 'sleep.logged' | 'reset.completed';

export interface MemoryEvent {
  id: string;
  at: IsoDateTime;
  day: DayKey;
  kind: MemoryEventKind;
  region: RegionId;
  refId: string;
  title: string;
  pillar: Pillar;
  tags?: string[];
  links?: string[];
  handles?: string[];
  /** For a thought: the note it was added to. */
  parentId?: string;
  muscles?: Partial<MuscleSets>;
  intensity?: DayIntensity;
  hours?: number;
}

export interface AppData {
  settings: Settings;
  priority: Priority | null;
  sleep: SleepLog[];
  body: BodyState;
  rhythm: RhythmState;
  focus: FocusState;
  notes: Note[];
  topics: Topic[];
  noteLinks: NoteLink[];
  people: Person[];
  mind: MindState;
  core: CoreState;
  /** Newest last, capped. */
  events: MemoryEvent[];
}
