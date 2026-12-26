// The owner's profile: a file prepared elsewhere, checked during setup, and kept on the server behind the sign-in.
// It never enters Git or the build. Shared by the app and the Worker, so both refuse the same things.

import { isDayKey } from './dates';
import type { DayKey, Person } from './types';

export interface ProfileFact {
  text: string;
  /** Prepared by a machine and not confirmed by the owner. */
  guess: boolean;
}

export interface Profile {
  /** The nickname. Shown everywhere. */
  name: string;
  /** A small square JPEG as a data: address. */
  picture?: string;
  birthDate?: DayKey;
  groups: string[];
  facts: ProfileFact[];
}

export const emptyProfile: Profile = { name: '', groups: [], facts: [] };
export const PROFILE_LIMITS = { name: 80, group: 40, groups: 12, fact: 500, facts: 200, picture: 150_000 };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** One line: a name is also used in [[links]]. */
const line = (v: string) => v.replace(/\s+/g, ' ').trim();

const pictureOk = (picture: unknown) => picture === undefined || (typeof picture === 'string' && picture.length <= PROFILE_LIMITS.picture && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(picture));

/** A profile from a file or a request, tidied, or null when it is not one. A fact counts as a guess unless it says otherwise. */
export function readProfile(value: unknown): Profile | null {
  if (!isObject(value)) return null;
  const { name = '', groups = [], facts = [] } = value;
  if (typeof name !== 'string' || !Array.isArray(groups) || !Array.isArray(facts)) return null;
  if (!groups.every((g) => typeof g === 'string') || !facts.every((f) => isObject(f) && typeof f.text === 'string')) return null;
  const profile: Profile = {
    name: line(name),
    groups: (groups as string[]).map(line).filter(Boolean),
    facts: (facts as { text: string; guess?: unknown }[]).map((f) => ({ text: line(f.text), guess: f.guess !== false })).filter((f) => f.text),
    ...(value.picture ? { picture: value.picture as string } : {}),
    ...(value.birthDate ? { birthDate: value.birthDate as DayKey } : {}),
  };
  const fits = profile.name.length <= PROFILE_LIMITS.name && !/[[\]|]/.test(profile.name)
    && profile.groups.length <= PROFILE_LIMITS.groups && profile.groups.every((g) => g.length <= PROFILE_LIMITS.group)
    && profile.facts.length <= PROFILE_LIMITS.facts && profile.facts.every((f) => f.text.length <= PROFILE_LIMITS.fact)
    && pictureOk(profile.picture) && (profile.birthDate === undefined || (isDayKey(profile.birthDate) && profile.birthDate >= '1900-01-01'));
  return fits ? profile : null;
}

/** The text of a prepared profile. It must hold a name or a fact, so an unrelated file is refused. */
export function parseProfileFile(text: string): Profile | null {
  try {
    const profile = readProfile(JSON.parse(text));
    return profile && (profile.name || profile.facts.length) ? profile : null;
  } catch {
    return null;
  }
}

/** The profile as the owner's own person. What is still a guess stays marked as derived. */
export function asPerson(me: Person, profile: Profile): Person {
  const { picture: _picture, birthDate: _birthDate, ...rest } = me;
  return {
    ...rest,
    ...(profile.picture ? { picture: profile.picture } : {}),
    ...(profile.birthDate ? { birthDate: profile.birthDate } : {}),
    name: profile.name || me.name,
    groups: profile.groups,
    facts: profile.facts.map((f, i) => ({ id: `${me.id}-fact-${i + 1}`, text: f.text, origin: f.guess ? 'derived' : 'own' })),
  };
}

export const sameProfile = (me: Person, profile: Profile): boolean => {
  const next = asPerson(me, profile);
  return JSON.stringify([me.name, me.picture, me.birthDate, me.groups, me.facts]) === JSON.stringify([next.name, next.picture, next.birthDate, next.groups, next.facts]);
};
