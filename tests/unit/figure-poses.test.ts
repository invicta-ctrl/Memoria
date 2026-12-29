import { describe, expect, it, vi } from 'vitest';
import type { MuscleGroup } from '../../src/core/types';
import { SIZE } from '../../src/figure/layers';
import { PICTURES, poseFile, poseFor, poseWords, sessionPose, workoutPose, type PictureId, type PoseId } from '../../src/figure/poses';

// The app's types leave Node out, so fs is typed by hand, as in board.test.ts.
const { readFileSync } = await vi.importActual<{ readFileSync(path: string): { length: number; toString(encoding: 'latin1', from: number, to: number): string; readUIntLE(at: number, bytes: number): number } }>('node:fs');

const ids = Object.keys(PICTURES) as PictureId[];
const poses = ids.filter((id): id is PoseId => id !== 'front' && id !== 'back');
const file = (theme: string, id: PictureId) => (id === 'front' || id === 'back' ? `src/figure/still/${theme}-${id}-figure.webp` : `src/figure/poses/${theme}-${id}.webp`);
/** The size a see-through webp says it is (its VP8X header). */
const webpSize = (path: string) => {
  const bytes = readFileSync(path);
  expect(bytes.toString('latin1', 12, 16), path).toBe('VP8X');
  return { w: bytes.readUIntLE(24, 3) + 1, h: bytes.readUIntLE(27, 3) + 1 };
};

describe('one size for every picture', () => {
  it('has the standing front and back and fourteen poses', () => {
    expect(poses).toHaveLength(14);
    expect(ids).toHaveLength(16);
  });

  it('draws each at 600 pixels for each metre, in a file of the size it says, in both themes', () => {
    for (const id of ids) {
      const { w, h, ppm, floorRow } = PICTURES[id];
      expect(ppm, id).toBe(600);
      expect(floorRow, id).toBeLessThan(h);
      for (const theme of ['light', 'dark']) expect(webpSize(file(theme, id)), `${theme} ${id}`).toEqual({ w, h });
    }
    for (const id of ['front', 'back'] as const) expect([PICTURES[id].w, PICTURES[id].h]).toEqual([SIZE.width, SIZE.height]);
  });

  it('keeps the poses light', () => {
    const sizes = poses.flatMap((id) => ['light', 'dark'].map((theme) => readFileSync(file(theme, id)).length));
    for (const size of sizes) expect(size).toBeLessThanOrEqual(45 * 1024);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1.1 * 1024 * 1024);
  });

  it('gives each theme its own file, never inlined into the script', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const id of poses) {
        expect(poseFile(theme, id)).toContain(`${theme}-${id}`);
        expect(poseFile(theme, id)).not.toMatch(/^data:/);
      }
    }
  });
});

const of = (name: string, primary: MuscleGroup[], id = 'mine') => poseFor({ id, name, primary });

describe('which picture an exercise gets', () => {
  it('gives every sample exercise its own pose; incline shares the bench', () => {
    const samples: [string, string, MuscleGroup[]][] = [
      ['squat', 'Back squat', ['quads', 'glutes']], ['bench', 'Bench press', ['chest']], ['deadlift', 'Deadlift', ['back', 'hamstrings']],
      ['press', 'Overhead press', ['shoulders']], ['row', 'Barbell row', ['back']], ['pullup', 'Pull-up', ['back', 'biceps']],
      ['incline', 'Incline dumbbell press', ['chest']], ['rdl', 'Romanian deadlift', ['hamstrings', 'glutes']], ['lunge', 'Walking lunge', ['quads', 'glutes']],
      ['curl', 'Dumbbell curl', ['biceps']], ['pushdown', 'Triceps pushdown', ['triceps']], ['lateral', 'Lateral raise', ['shoulders']], ['plank', 'Weighted plank', ['core']],
    ];
    for (const [id, name, primary] of samples) expect(of(name, primary, id), name).toBe(id === 'incline' ? 'bench' : id);
  });

  it("goes by the words of a person's own exercise, if the picture lights what it works first", () => {
    expect(of('Front Squat 5x5', ['quads'])).toBe('squat');
    expect(of('Stiff legged deadlift', ['hamstrings'])).toBe('rdl');
    expect(of('Chin-ups', ['biceps', 'back'])).toBe('pullup');
    expect(of('Hammer curls', ['biceps'])).toBe('curl');
    expect(of('Incline barbell bench', ['chest'])).toBe('bench');
  });

  it('else goes by muscles, and only to a picture that lights nothing the exercise does not work first', () => {
    expect(of('Cable fly', ['chest'])).toBe('bench');
    expect(of('Face pull', ['back'])).toBe('row');
    expect(of('Leg press', ['quads', 'glutes'])).toBe('squat');
    // Named like a curl, but works the hamstrings: the curl picture would lie, and no other fits one muscle of two.
    expect(of('Hamstring curl', ['hamstrings'])).toBeNull();
    expect(of('Leg extension', ['quads'])).toBeNull();
    // Its name says deadlift, its muscles do not.
    expect(of('Deadlift', ['glutes'])).toBeNull();
    expect(of('Stretching', [])).toBeNull();
    expect(poseFor(undefined)).toBeNull();
  });

  it('gives a run and a class their own, and a lift its first exercise', () => {
    expect(sessionPose('run')).toBe('run');
    expect(sessionPose('bjj')).toBe('bjj');
    expect(sessionPose('lift', { id: 'curl', name: 'Dumbbell curl', primary: ['biceps'] })).toBe('curl');
    expect(sessionPose('lift')).toBeNull();
  });

  it("gives a workout the picture of the muscle its card is tagged with, not merely of its first exercise", () => {
    const bench = { id: 'bench', name: 'Bench press', primary: ['chest'] as MuscleGroup[] };
    const curl = { id: 'curl', name: 'Dumbbell curl', primary: ['biceps'] as MuscleGroup[] };
    const extension = { id: 'mine', name: 'Leg extension', primary: ['quads'] as MuscleGroup[] };
    // Tagged biceps: the curl, though the bench press comes first.
    expect(workoutPose([bench, curl], 'biceps')).toEqual({ exercise: curl, pose: 'curl' });
    expect(workoutPose([bench, curl], 'chest')).toEqual({ exercise: bench, pose: 'bench' });
    // No picture lights the tag in full: the first exercise that has a picture.
    expect(workoutPose([extension, curl, bench], 'forearms')).toEqual({ exercise: curl, pose: 'curl' });
    // No picture at all: the standing figure, described by the first exercise.
    expect(workoutPose([extension], 'quads')).toEqual({ exercise: extension, pose: null });
    expect(workoutPose([undefined], undefined)).toEqual({ exercise: undefined, pose: null });
  });

  it('says in words what is drawn and what it works', () => {
    expect(poseWords('squat', ['quads', 'glutes'])).toBe('Figure at the bottom of a squat. Works quads and glutes.');
    expect(poseWords('run', [])).toBe('Figure mid-stride in a run.');
    expect(poseWords(null, ['chest'])).toBe('Body figure. Works chest.');
  });
});
