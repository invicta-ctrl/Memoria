import { describe, expect, it } from 'vitest';
import { MOTIONS, motionFor, propsFor, stillFrame, type MotionId } from '../../src/figure/motions';
import { seed } from './helpers';

const named = (name: string) => motionFor({ id: 'own-1', name });

describe('which motion an exercise uses', () => {
  it('takes every sample exercise by its id', () => {
    for (const exercise of seed().body.exercises) expect(motionFor(exercise)).toBe(exercise.id);
  });

  it('reads names as people write them', () => {
    const names: [string, MotionId][] = [
      ['DB curls', 'curl'], ['Hammer Curl', 'curl'], ['Back Squat 5x5', 'squat'], ['Front squats', 'squat'], ['RDL', 'rdl'], ['Stiff-leg deadlift', 'rdl'],
      ['Sumo Deadlifts', 'deadlift'], ['Bulgarian split squat', 'lunge'], ['Reverse lunges', 'lunge'], ['Incline DB Press', 'incline'], ['Bench 3×8', 'bench'],
      ['Close-grip bench press', 'bench'], ['OHP', 'press'], ['Seated shoulder press', 'press'], ['Chin-ups', 'pullup'], ['Pullups', 'pullup'],
      ['Seated cable row', 'row'], ['Rope push-down', 'pushdown'], ['Side raises', 'lateral'], ['Side plank', 'plank'], ['Incline dumbbell curl', 'curl'],
    ];
    expect(names.map(([name]) => [name, named(name)])).toEqual(names);
  });

  it('stands still for what it has no motion for', () => {
    for (const name of ['Face pull', 'Leg press', 'Leg curl', 'Wrist curls', 'Upright row', 'Calf raise', 'Kettlebell swing', 'Box jump', '']) expect([name, named(name)]).toEqual([name, 'stand']);
    expect(motionFor(undefined)).toBe('stand');
    expect(motionFor({ id: 'toString', name: 'Neck' })).toBe('stand');
  });
});

describe('what is held, and how it is framed', () => {
  it('gives the motion its equipment, or what the name asks for', () => {
    expect(propsFor('squat', 'Back squat')).toEqual(['barbell']);
    expect(propsFor('curl', 'DB curls')).toEqual(['dumbbells']);
    expect(propsFor('curl', 'Barbell curl')).toEqual(['barbell']);
    expect(propsFor('bench', 'Dumbbell bench press')).toEqual(['dumbbells', 'bench']);
    expect(propsFor('plank')).toEqual([]);
  });

  it('frames the still picture from the feet to the head', () => {
    // The whole figure: rows 47 to 1626 of the picture, with a little air.
    const full = stillFrame(MOTIONS.stand.frame);
    expect(full.mid - full.rows / 2).toBeLessThan(47);
    expect(full.mid + full.rows / 2).toBeGreaterThan(1626);
    // For arm work the head is in, and the feet are not.
    const upper = stillFrame(MOTIONS.curl.frame);
    expect(upper.mid - upper.rows / 2).toBeLessThan(47);
    expect(upper.mid + upper.rows / 2).toBeLessThan(1100);
    for (const { frame } of Object.values(MOTIONS)) expect(frame.top).toBeGreaterThan(frame.bottom);
  });
});
