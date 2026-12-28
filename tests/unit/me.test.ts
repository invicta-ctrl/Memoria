import { describe, expect, it } from 'vitest';
import { isAppData } from '../../src/core/data-adapter';
import { card, life, meProblem, ownDetails } from '../../src/core/me';
import { onFigure } from '../../src/me/muscles';
import { apply, NOW, seed, TODAY } from './helpers';

describe('the life bar', () => {
  it('shows 22 of 67 years as about a third', () => {
    const { years, share, beyond } = life('2004-03-11', 67, NOW);
    expect(years).toBe(22);
    expect(share).toBeCloseTo(22 / 67, 3);
    expect(beyond).toBe(false);
  });

  it('turns someone born on February 29 a year older on March 1', () => {
    expect(life('2004-02-29', 67, new Date(2026, 1, 28, 23)).years).toBe(21);
    expect(life('2004-02-29', 67, new Date(2026, 2, 1)).years).toBe(22);
  });

  it('stays between nothing and the whole bar', () => {
    expect(life('1940-01-01', 67, NOW)).toMatchObject({ share: 1, beyond: true });
    expect(life('2026-03-12', 67, NOW)).toMatchObject({ share: 0, beyond: false });
  });
});

describe('a profile card', () => {
  it('is refused with a reason, or accepted', () => {
    expect(meProblem({}, TODAY)).toBeNull();
    expect(meProblem({ nickname: 'Ana', birthday: '2004-03-14', expectedAge: 80, photo: 'data:image/jpeg;base64,AAAA' }, TODAY)).toBeNull();
    for (const bad of [
      { nickname: 'x'.repeat(25) },
      { line: 'x'.repeat(61) },
      { birthday: '2026-03-12' },
      { birthday: '1899-12-31' },
      { expectedAge: 29 },
      { expectedAge: 67.5 },
      { photo: 'https://example.com/a.jpg' },
    ]) expect(meProblem(bad, TODAY), JSON.stringify(bad)).toEqual(expect.any(String));
  });

  it('saved with a look from an earlier try still loads and saves', () => {
    const data = seed();
    const old = { nickname: 'Kit', look: { outfit: 'tee', skin: '3', hair: 'black', cloth: 'ember' } } as never;
    const saved = { ...data, settings: { ...data.settings, me: old } };
    expect(isAppData(saved)).toBe(true);
    expect(apply(saved, { type: 'me.save', me: old }).settings.me?.nickname).toBe('Kit');
  });

  const self = { name: 'Ana', picture: 'data:image/jpeg;base64,AAAA', birthDate: '2004-03-14' };

  it('takes what setup gave the person, and what was set on the profile first', () => {
    expect(card(undefined, self)).toEqual({ nickname: 'Ana', photo: self.picture, birthday: self.birthDate });
    expect(card({ nickname: 'Bee', line: 'Hi' }, self)).toEqual({ nickname: 'Bee', line: 'Hi', photo: self.picture, birthday: self.birthDate });
    expect(card(undefined, undefined)).toEqual({});
  });

  it('keeps only what differs from the person', () => {
    expect(ownDetails(card(undefined, self), self)).toEqual({});
    expect(ownDetails({ ...card(undefined, self), nickname: 'Bee', line: 'Hi' }, self)).toEqual({ nickname: 'Bee', line: 'Hi' });
  });

  it('keeps a removed photo or birthday removed, while a nickname still follows setup', () => {
    const { photo: _photo, birthday: _birthday, ...left } = card(undefined, self);
    const kept = ownDetails(left, self);
    expect(kept).toEqual({ photo: '', birthday: '' });
    expect(meProblem(kept, TODAY)).toBeNull();
    expect(card(kept, self)).toEqual({ nickname: 'Ana' });
    expect(card(kept, { ...self, name: 'Ana B' })).toEqual({ nickname: 'Ana B' });
    // A second save of the card as shown changes nothing, and a birthday typed in the form's empty field stays out.
    expect(ownDetails({ ...card(kept, self), birthday: '' }, self)).toEqual(kept);
    // With nothing from setup to hide, there is nothing to remember.
    expect(ownDetails({ photo: undefined, birthday: '' }, undefined)).toEqual({});
  });
});

describe('muscles on the figure', () => {
  const sets = { chest: 7, back: 8, shoulders: 3.5, triceps: 1, biceps: 5 };

  it('lights each as a share of the most worked', () => {
    expect(onFigure(sets, 'front').lit).toEqual({ chest: 7 / 8, back: 1, shoulders: 3.5 / 8, biceps: 5 / 8, triceps: 1 / 8 });
  });

  it('labels the three most worked that the side shows, with their sets', () => {
    expect(onFigure(sets, 'front').labels.map((l) => l.text)).toEqual(['Chest, 7 sets', 'Biceps, 5 sets', 'Shoulders, 3.5 sets']);
    expect(onFigure(sets, 'back').labels.map((l) => l.text)).toEqual(['Back, 8 sets', 'Shoulders, 3.5 sets', 'Triceps, 1 set']);
  });

  it('is plain with no training', () => {
    expect(onFigure({}, 'front')).toEqual({ lit: {}, labels: [] });
  });
});
