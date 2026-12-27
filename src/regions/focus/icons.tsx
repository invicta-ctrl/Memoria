// The projects' icons and the few others Focus needs, outline when idle and filled when some or all is done.
import cap from '@phosphor-icons/core/assets/regular/graduation-cap.svg?raw';
import capFill from '@phosphor-icons/core/assets/fill/graduation-cap-fill.svg?raw';
import ruler from '@phosphor-icons/core/assets/regular/ruler.svg?raw';
import rulerFill from '@phosphor-icons/core/assets/fill/ruler-fill.svg?raw';
import waves from '@phosphor-icons/core/assets/regular/waves.svg?raw';
import wavesFill from '@phosphor-icons/core/assets/fill/waves-fill.svg?raw';
import buildings from '@phosphor-icons/core/assets/regular/buildings.svg?raw';
import buildingsFill from '@phosphor-icons/core/assets/fill/buildings-fill.svg?raw';
import store from '@phosphor-icons/core/assets/regular/storefront.svg?raw';
import storeFill from '@phosphor-icons/core/assets/fill/storefront-fill.svg?raw';
import cylinder from '@phosphor-icons/core/assets/regular/cylinder.svg?raw';
import cylinderFill from '@phosphor-icons/core/assets/fill/cylinder-fill.svg?raw';
import planet from '@phosphor-icons/core/assets/regular/planet.svg?raw';
import planetFill from '@phosphor-icons/core/assets/fill/planet-fill.svg?raw';
import statistics from '@phosphor-icons/core/assets/regular/chart-line-up.svg?raw';
import calendar from '@phosphor-icons/core/assets/regular/calendar-blank.svg?raw';
import undo from '@phosphor-icons/core/assets/regular/arrow-counter-clockwise.svg?raw';
import finished from '@phosphor-icons/core/assets/regular/check-circle.svg?raw';
import onTime from '@phosphor-icons/core/assets/regular/flag-checkered.svg?raw';
import streak from '@phosphor-icons/core/assets/regular/flame.svg?raw';
import overdue from '@phosphor-icons/core/assets/regular/warning-circle.svg?raw';
import { CrosshairIcon, type IconType } from '../../components/icons';
import type { Project } from '../../core/types';
import { icon } from '../rhythm/parts/icons';

const BY_PROJECT: Record<string, IconType> = {
  steeldes: icon(cap, capFill),
  'cele-mste': icon(ruler, rulerFill),
  'cele-hge': icon(waves, wavesFill),
  'cele-psad': icon(buildings, buildingsFill),
  'rca-thesis': icon(cylinder, cylinderFill),
};
const BY_TRACK: Record<Project['track'], IconType> = { academic: BY_PROJECT.steeldes!, kawing: icon(store, storeFill), astral: icon(planet, planetFill), own: CrosshairIcon };

export const projectIcon = (project: Project | undefined): IconType => (project ? BY_PROJECT[project.id] ?? BY_TRACK[project.track] : BY_TRACK.academic);
export const KawingIcon = BY_TRACK.kawing;
export const StatisticsIcon = icon(statistics);
export const MoveIcon = icon(calendar);
export const UndoTurnIcon = icon(undo);
export const FinishedIcon = icon(finished);
export const OnTimeIcon = icon(onTime);
export const StreakIcon = icon(streak);
export const OverdueIcon = icon(overdue);
