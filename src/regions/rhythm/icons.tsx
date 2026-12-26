// The habits' own icons and the few others these screens need, outline when idle and filled when some or all is done.
import moon from '@phosphor-icons/core/assets/regular/moon.svg?raw';
import moonFill from '@phosphor-icons/core/assets/fill/moon-fill.svg?raw';
import barbell from '@phosphor-icons/core/assets/regular/barbell.svg?raw';
import barbellFill from '@phosphor-icons/core/assets/fill/barbell-fill.svg?raw';
import meal from '@phosphor-icons/core/assets/regular/fork-knife.svg?raw';
import mealFill from '@phosphor-icons/core/assets/fill/fork-knife-fill.svg?raw';
import note from '@phosphor-icons/core/assets/regular/note-pencil.svg?raw';
import noteFill from '@phosphor-icons/core/assets/fill/note-pencil-fill.svg?raw';
import focus from '@phosphor-icons/core/assets/regular/crosshair.svg?raw';
import focusFill from '@phosphor-icons/core/assets/fill/crosshair-fill.svg?raw';
import wind from '@phosphor-icons/core/assets/regular/wind.svg?raw';
import windFill from '@phosphor-icons/core/assets/fill/wind-fill.svg?raw';
import study from '@phosphor-icons/core/assets/regular/math-operations.svg?raw';
import studyFill from '@phosphor-icons/core/assets/fill/math-operations-fill.svg?raw';
import drop from '@phosphor-icons/core/assets/regular/drop.svg?raw';
import dropFill from '@phosphor-icons/core/assets/fill/drop-fill.svg?raw';
import book from '@phosphor-icons/core/assets/regular/book-open.svg?raw';
import bookFill from '@phosphor-icons/core/assets/fill/book-open-fill.svg?raw';
import list from '@phosphor-icons/core/assets/regular/list-checks.svg?raw';
import listFill from '@phosphor-icons/core/assets/fill/list-checks-fill.svg?raw';
import run from '@phosphor-icons/core/assets/regular/person-simple-run.svg?raw';
import runFill from '@phosphor-icons/core/assets/fill/person-simple-run-fill.svg?raw';
import heart from '@phosphor-icons/core/assets/regular/heart.svg?raw';
import heartFill from '@phosphor-icons/core/assets/fill/heart-fill.svg?raw';
import sun from '@phosphor-icons/core/assets/regular/sun.svg?raw';
import sunFill from '@phosphor-icons/core/assets/fill/sun-fill.svg?raw';
import pill from '@phosphor-icons/core/assets/regular/pill.svg?raw';
import pillFill from '@phosphor-icons/core/assets/fill/pill-fill.svg?raw';
import leaf from '@phosphor-icons/core/assets/regular/leaf.svg?raw';
import leafFill from '@phosphor-icons/core/assets/fill/leaf-fill.svg?raw';
import music from '@phosphor-icons/core/assets/regular/music-notes.svg?raw';
import musicFill from '@phosphor-icons/core/assets/fill/music-notes-fill.svg?raw';
import pencil from '@phosphor-icons/core/assets/regular/pencil-simple.svg?raw';
import pencilFill from '@phosphor-icons/core/assets/fill/pencil-simple-fill.svg?raw';
import phone from '@phosphor-icons/core/assets/regular/device-mobile.svg?raw';
import phoneFill from '@phosphor-icons/core/assets/fill/device-mobile-fill.svg?raw';
import bed from '@phosphor-icons/core/assets/regular/bed.svg?raw';
import bedFill from '@phosphor-icons/core/assets/fill/bed-fill.svg?raw';
import star from '@phosphor-icons/core/assets/regular/star.svg?raw';
import starFill from '@phosphor-icons/core/assets/fill/star-fill.svg?raw';
import statistics from '@phosphor-icons/core/assets/regular/chart-line-up.svg?raw';
import sliders from '@phosphor-icons/core/assets/regular/sliders-horizontal.svg?raw';
import skip from '@phosphor-icons/core/assets/regular/skip-forward.svg?raw';
import undo from '@phosphor-icons/core/assets/regular/arrow-counter-clockwise.svg?raw';
import repeat from '@phosphor-icons/core/assets/regular/repeat.svg?raw';
import flame from '@phosphor-icons/core/assets/regular/flame.svg?raw';
import medal from '@phosphor-icons/core/assets/regular/medal.svg?raw';
import calendar from '@phosphor-icons/core/assets/regular/calendar-check.svg?raw';
import target from '@phosphor-icons/core/assets/regular/target.svg?raw';
import type { IconType } from '../../components/icons';
import type { HabitIcon } from '../../core/types';
import { icon } from './parts/icons';

const HABIT: Record<HabitIcon, IconType> = {
  moon: icon(moon, moonFill),
  barbell: icon(barbell, barbellFill),
  'fork-knife': icon(meal, mealFill),
  note: icon(note, noteFill),
  focus: icon(focus, focusFill),
  wind: icon(wind, windFill),
  study: icon(study, studyFill),
  drop: icon(drop, dropFill),
  book: icon(book, bookFill),
  list: icon(list, listFill),
  run: icon(run, runFill),
  heart: icon(heart, heartFill),
  sun: icon(sun, sunFill),
  pill: icon(pill, pillFill),
  leaf: icon(leaf, leafFill),
  music: icon(music, musicFill),
  pencil: icon(pencil, pencilFill),
  phone: icon(phone, phoneFill),
  bed: icon(bed, bedFill),
  star: icon(star, starFill),
};

/** A habit saved before there were icons shows a star. */
export const habitIcon = (name: HabitIcon | undefined): IconType => HABIT[name ?? 'star'] ?? HABIT.star;

export const StatisticsIcon = icon(statistics);
export const SlidersIcon = icon(sliders);
export const SkipIcon = icon(skip);
export const UndoTurnIcon = icon(undo);
export const RepeatIcon = icon(repeat);
export const FlameIcon = icon(flame);
export const MedalIcon = icon(medal);
export const DaysIcon = icon(calendar);
export const TargetIcon = icon(target);
