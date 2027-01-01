import { LETTERS, type TrialData } from '../src/lib/game-logic';

/**
 * A sequence whose only matches are the given ones. Positions and letters cycle, so
 * without them nothing repeats n steps back. Works for n from 1 to 3.
 */
export function buildSequence(
  n: number,
  trials: number,
  matches: { position?: number[]; letter?: number[] } = {},
): TrialData[] {
  const sequence: TrialData[] = [];
  for (let i = 0; i < trials; i++) {
    sequence.push({
      position: matches.position?.includes(i) ? sequence[i - n].position : i % 9,
      letter: matches.letter?.includes(i) ? sequence[i - n].letter : LETTERS[i % LETTERS.length],
    });
  }
  return sequence;
}
