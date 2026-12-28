// The few icons only the food screens need.
import pot from '@phosphor-icons/core/assets/regular/cooking-pot.svg?raw';
import basket from '@phosphor-icons/core/assets/regular/basket.svg?raw';
import coffee from '@phosphor-icons/core/assets/regular/coffee.svg?raw';
import sun from '@phosphor-icons/core/assets/regular/sun.svg?raw';
import cookie from '@phosphor-icons/core/assets/regular/cookie.svg?raw';
import drop from '@phosphor-icons/core/assets/regular/drop.svg?raw';
import lightbulb from '@phosphor-icons/core/assets/regular/lightbulb.svg?raw';
import sliders from '@phosphor-icons/core/assets/regular/sliders-horizontal.svg?raw';
import { MoonIcon, type IconType } from '../../components/icons';
import type { MealSlot } from '../../core/types';

const icon = (file: string): IconType => {
  const inside = file.slice(file.indexOf('>') + 1, file.lastIndexOf('</svg>'));
  // The files are our own dependency, bundled at build time, so no outside text reaches the page.
  return ({ size = 24, className }) => <svg aria-hidden width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className} dangerouslySetInnerHTML={{ __html: inside }} />;
};

export const PotIcon = icon(pot);
export const BasketIcon = icon(basket);
export const DropIcon = icon(drop);
export const LearnedIcon = icon(lightbulb);
export const SlidersIcon = icon(sliders);
export const SLOT_ICONS: Record<MealSlot, IconType> = { breakfast: icon(coffee), lunch: icon(sun), dinner: MoonIcon, snack: icon(cookie) };
