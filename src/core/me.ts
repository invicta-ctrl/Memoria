// The owner's profile card: what may be saved on it, and the share of life lived.
import { fromDayKey, isDayKey } from './dates';
import { CLOTHS, HAIRS, OUTFITS, SKINS } from './types';
import type { DayKey, Look, Me, Person } from './types';

/** Life expectancy at birth for men in the Philippines, 2024: World Bank, SP.DYN.LE00.MA.IN. */
export const LIFE_EXPECTANCY = 67;
export const DEFAULT_LOOK: Look = { outfit: 'hoodie', skin: '3', hair: 'black', cloth: 'violet' };
export const ME_LIMITS = { nickname: 24, line: 60, photo: 400_000 };

const anniversary = (birthday: DayKey, year: number): Date => {
  const born = fromDayKey(birthday);
  // Someone born on February 29 turns a year older on March 1 in the other years.
  return new Date(year, born.getMonth(), born.getDate());
};

export interface Life {
  /** Full years, as people say their age. */
  years: number;
  /** 0 to 1. It stays at 1 past the expected age. */
  share: number;
  /** Past the expected age. */
  beyond: boolean;
}

/** How much of the expected years has gone by. The year under way counts by its days. */
export function life(birthday: DayKey, expectedAge: number, now: Date): Life {
  const born = fromDayKey(birthday);
  let years = now.getFullYear() - born.getFullYear();
  if (now < anniversary(birthday, now.getFullYear())) years -= 1;
  const last = anniversary(birthday, born.getFullYear() + years).getTime();
  const next = anniversary(birthday, born.getFullYear() + years + 1).getTime();
  const share = (years + (now.getTime() - last) / (next - last)) / expectedAge;
  return { years, share: Math.min(1, Math.max(0, share)), beyond: share > 1 };
}

/** Why a profile card cannot be saved, in words for the person, or null. */
export function meProblem(me: Me, today: DayKey): string | null {
  if ((me.nickname?.length ?? 0) > ME_LIMITS.nickname) return `Keep the nickname to ${ME_LIMITS.nickname} letters.`;
  if ((me.line?.length ?? 0) > ME_LIMITS.line) return `Keep the line to ${ME_LIMITS.line} letters.`;
  if (me.birthday !== undefined && (!isDayKey(me.birthday) || me.birthday > today || me.birthday < '1900-01-01')) return 'Check your birthday.';
  if (me.expectedAge !== undefined && !(Number.isInteger(me.expectedAge) && me.expectedAge >= 30 && me.expectedAge <= 120)) return 'Pick an age from 30 to 120.';
  if (me.photo !== undefined && (!/^data:image\/(jpeg|png|webp);base64,/.test(me.photo) || me.photo.length > ME_LIMITS.photo)) return 'That photo could not be used. Try another one.';
  const { look } = me;
  if (look && !((OUTFITS as readonly string[]).includes(look.outfit) && (SKINS as readonly string[]).includes(look.skin) && (HAIRS as readonly string[]).includes(look.hair) && (CLOTHS as readonly string[]).includes(look.cloth))) return 'Pick one of the looks.';
  return null;
}

type Self = Pick<Person, 'name' | 'picture' | 'birthDate'>;

/** The card to show: what was set on the profile, else what setup kept on the owner's own person. */
export const card = (me: Me | undefined, self: Self | undefined): Me => ({
  ...(self?.name && { nickname: self.name }),
  ...(self?.picture && { photo: self.picture }),
  ...(self?.birthDate && { birthday: self.birthDate }),
  ...me,
});

/** What to keep of an edited card: only what differs from the person, so a change there still reaches the card. */
export function ownDetails({ nickname, photo, birthday, ...rest }: Me, self: Self | undefined): Me {
  return {
    ...rest,
    ...(nickname && nickname !== self?.name && { nickname }),
    ...(photo && photo !== self?.picture && { photo }),
    ...(birthday && birthday !== self?.birthDate && { birthday }),
  };
}
