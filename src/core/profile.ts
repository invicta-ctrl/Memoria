// The owner's profile: a file prepared elsewhere, checked during setup, and kept on the server behind the sign-in.
// It never enters Git or the build. Shared by the app and the Worker, so both refuse the same things.

import type { Person } from './types';

export interface ProfileFact {
  text: string;
  /** Prepared by a machine and not confirmed by the owner. */
  guess: boolean;
  /** Why it needs a look. Only for the setup; it is not kept as a fact. */
  note?: string;
}

export interface Profile {
  name: string;
  groups: string[];
  facts: ProfileFact[];
}

export const emptyProfile: Profile = { name: '', groups: [], facts: [] };
export const PROFILE_LIMITS = { name: 80, group: 40, groups: 12, fact: 500, facts: 200 };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** One line: a name is also used in [[links]]. */
const line = (v: string) => v.replace(/\s+/g, ' ').trim();

/** A profile from a file or a request, tidied, or null when it is not one. A fact counts as a guess unless it says otherwise. */
export function readProfile(value: unknown): Profile | null {
  if (!isObject(value)) return null;
  const { name = '', groups = [], facts = [] } = value;
  if (typeof name !== 'string' || !Array.isArray(groups) || !Array.isArray(facts)) return null;
  if (!groups.every((g) => typeof g === 'string') || !facts.every((f) => isObject(f) && typeof f.text === 'string')) return null;
  const profile: Profile = {
    name: line(name),
    groups: (groups as string[]).map(line).filter(Boolean),
    facts: (facts as { text: string; guess?: unknown; note?: unknown }[]).map((f) => {
      const guess = f.guess !== false;
      // A settled fact needs no note.
      return { text: line(f.text), guess, ...(guess && typeof f.note === 'string' && f.note.trim() ? { note: line(f.note) } : {}) };
    }).filter((f) => f.text),
  };
  const fits = profile.name.length <= PROFILE_LIMITS.name && !/[[\]|]/.test(profile.name)
    && profile.groups.length <= PROFILE_LIMITS.groups && profile.groups.every((g) => g.length <= PROFILE_LIMITS.group)
    && profile.facts.length <= PROFILE_LIMITS.facts && profile.facts.every((f) => f.text.length <= PROFILE_LIMITS.fact && (f.note?.length ?? 0) <= PROFILE_LIMITS.fact);
  return fits ? profile : null;
}

/** The text of a profile file. It must hold a name or a fact, so an unrelated file is refused. */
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
  return {
    ...me,
    name: profile.name || me.name,
    groups: profile.groups,
    facts: profile.facts.map((f, i) => ({ id: `${me.id}-fact-${i + 1}`, text: f.text, origin: f.guess ? 'derived' : 'own' })),
  };
}

export const sameProfile = (me: Person, profile: Profile): boolean => {
  const next = asPerson(me, profile);
  return JSON.stringify([me.name, me.groups, me.facts]) === JSON.stringify([next.name, next.groups, next.facts]);
};
