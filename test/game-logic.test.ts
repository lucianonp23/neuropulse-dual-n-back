import { describe, expect, it, vi } from 'vitest';
import {
  calculateAccuracy,
  createStats,
  generateSequence,
  getAccuracyTier,
  GRID_CELLS,
  isMatch,
  isValidN,
  LETTERS,
  type GameStats,
} from '../src/lib/game-logic';
import { buildSequence } from './helpers';

const stats = (patch: Partial<GameStats>): GameStats => ({ ...createStats(), ...patch });

describe('isValidN', () => {
  it.each([1, 2, 8])('accepts %s', (n) => expect(isValidN(n)).toBe(true));
  it.each([0, 9, -1, 2.5, NaN, '2', null, undefined])('rejects %s', (n) => expect(isValidN(n)).toBe(false));
});

describe('generateSequence', () => {
  it('has the requested length and only valid stimuli', () => {
    const sequence = generateSequence(2, 500);
    expect(sequence).toHaveLength(500);
    for (const { position, letter } of sequence) {
      expect(position).toBeGreaterThanOrEqual(0);
      expect(position).toBeLessThan(GRID_CELLS);
      expect(LETTERS).toContain(letter);
    }
  });

  it('copies the position or the letter from n steps back when a match is injected', () => {
    // Each trial draws position and letter; from index n on, also "inject?" and "which one?".
    const draws = [0, 0, /* 1 */ 0.5, 0.5, 0.1, 0.1, /* 2 */ 0.9, 0.9, 0.1, 0.9];
    vi.spyOn(Math, 'random').mockImplementation(() => draws.shift()!);
    expect(generateSequence(1, 3)).toEqual([
      { position: 0, letter: 'A' },
      { position: 0, letter: 'E' }, // position copied
      { position: 8, letter: 'E' }, // letter copied
    ]);
  });
});

describe('isMatch', () => {
  const sequence = buildSequence(2, 6, { position: [3], letter: [4] });

  it('compares each modality on its own', () => {
    expect(isMatch(sequence, 3, 2, 'position')).toBe(true);
    expect(isMatch(sequence, 3, 2, 'letter')).toBe(false);
    expect(isMatch(sequence, 4, 2, 'position')).toBe(false);
    expect(isMatch(sequence, 4, 2, 'letter')).toBe(true);
  });

  it('never matches before there are n trials to look back on', () => {
    const same = Array.from({ length: 4 }, () => ({ position: 1, letter: 'A' }));
    expect([0, 1, 2, 3].map((i) => isMatch(same, i, 3, 'position'))).toEqual([false, false, false, true]);
  });
});

describe('createStats', () => {
  it('counts the matches the player can find', () => {
    const created = createStats(buildSequence(2, 12, { position: [3, 7], letter: [5] }), 2);
    expect(created).toMatchObject({ totalMatchesPosition: 2, totalMatchesLetter: 1, correctPosition: 0, missedLetter: 0 });
  });
});

describe('calculateAccuracy', () => {
  it('averages both modalities in dual mode and ignores letters otherwise', () => {
    const played = stats({ totalMatchesPosition: 4, correctPosition: 4, totalMatchesLetter: 4, correctLetter: 1 });
    expect(calculateAccuracy(played, true)).toBe(62.5);
    expect(calculateAccuracy(played, false)).toBe(100);
  });

  it('lowers the score for false positives', () => {
    expect(calculateAccuracy(stats({ totalMatchesPosition: 3, correctPosition: 3, falsePositivesPosition: 1 }), false)).toBe(75);
  });

  it('rounds to one decimal place', () => {
    expect(calculateAccuracy(stats({ totalMatchesPosition: 3, correctPosition: 1 }), false)).toBe(33.3);
  });

  it('is 100 when there was nothing to find and nothing was pressed', () => {
    expect(calculateAccuracy(stats({}), true)).toBe(100);
  });
});

describe('getAccuracyTier', () => {
  it.each([
    [100, 'excellent'], [90.1, 'excellent'], [90, 'good'], [70, 'good'],
    [69.9, 'fair'], [50, 'fair'], [49.9, 'poor'], [0, 'poor'],
  ])('%s is %s', (accuracy, tier) => expect(getAccuracyTier(accuracy)).toBe(tier));
});
