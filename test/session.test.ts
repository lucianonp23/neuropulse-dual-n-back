import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/lib/storage';
import { buildSequence } from './helpers';

const audioService = vi.hoisted(() => ({
  init: vi.fn(), playLetter: vi.fn(), playCorrect: vi.fn(), playIncorrect: vi.fn(),
  playMissed: vi.fn(), playLevelUp: vi.fn(), playLevelDown: vi.fn(), stopSpeech: vi.fn(),
}));
const generateSequence = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/audio/audio-service', () => ({ audioService }));
vi.mock('../src/lib/game-logic', async (original) => ({ ...(await original<object>()), generateSequence }));

const TRIALS = 15;
const INTERVAL = 1000;

/** State is app-wide, so each test loads the composables again. */
async function load(matches: Parameters<typeof buildSequence>[2], patch: object = {}) {
  vi.resetModules();
  const { settings } = (await import('../src/composables/useGameSettings')).useGameSettings();
  Object.assign(settings.value, { trials: TRIALS, interval: INTERVAL, ...patch });
  generateSequence.mockImplementation((n: number, trials: number) => buildSequence(n, trials, matches));
  const session = (await import('../src/composables/useGameSession')).useGameSession();
  return { settings, session };
}

const nextTrial = () => vi.advanceTimersByTime(INTERVAL);

/** Plays to the end, answering the given trials. */
function play(session: Awaited<ReturnType<typeof load>>['session'], answers: { position?: number[]; letter?: number[] }) {
  session.startGame();
  for (let i = 0; i < TRIALS; i++) {
    if (answers.position?.includes(i)) session.respond('position');
    if (answers.letter?.includes(i)) session.respond('letter');
    nextTrial();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('trial loop', () => {
  it('shows one trial per interval, plays its letter, and ends in the results', async () => {
    const { session } = await load({});
    session.startGame();
    expect(session.phase.value).toBe('playing');
    expect(session.currentTrial.value).toEqual({ position: 0, letter: 'A' });
    nextTrial();
    expect(session.currentIndex.value).toBe(1);
    expect(audioService.playLetter).toHaveBeenLastCalledWith('B');
    for (let i = 1; i < TRIALS; i++) nextTrial();
    expect(session.phase.value).toBe('results');
    expect(audioService.playLetter).toHaveBeenCalledTimes(TRIALS);
  });

  it('stops for good when the player quits', async () => {
    const { session } = await load({});
    session.startGame();
    nextTrial();
    session.quitSession();
    vi.advanceTimersByTime(INTERVAL * TRIALS);
    expect(session.phase.value).toBe('idle');
    expect(session.currentIndex.value).toBe(-1);
    expect(audioService.playLetter).toHaveBeenCalledTimes(2);
  });

  it('does not leave two loops running when it starts again', async () => {
    const { session } = await load({});
    session.startGame();
    vi.advanceTimersByTime(INTERVAL / 2);
    session.startGame();
    nextTrial();
    expect(session.currentIndex.value).toBe(1);
    // Once per start, plus the second trial. A leftover loop would play it twice.
    expect(audioService.playLetter).toHaveBeenCalledTimes(3);
  });
});

describe('answers', () => {
  it('ignores answers until there is something to compare with', async () => {
    const { session } = await load({});
    session.startGame();
    session.respond('position');
    nextTrial();
    session.respond('position');
    expect(session.stats.value.falsePositivesPosition).toBe(0);
    nextTrial();
    session.respond('position');
    expect(session.stats.value.falsePositivesPosition).toBe(1);
  });

  it('counts one answer per modality in each trial', async () => {
    const { session } = await load({ position: [2], letter: [2] });
    session.startGame();
    nextTrial();
    nextTrial();
    session.respond('position');
    session.respond('position');
    session.respond('letter');
    expect(session.stats.value).toMatchObject({ correctPosition: 1, correctLetter: 1, falsePositivesPosition: 0 });
    expect(session.feedback).toEqual({ position: 'correct', letter: 'correct' });
    nextTrial();
    expect(session.responded).toEqual({ position: false, letter: false });
  });

  it('counts a match left unanswered as missed', async () => {
    const { session } = await load({ position: [3, 6], letter: [5] });
    play(session, { position: [3] });
    expect(session.stats.value).toMatchObject({ correctPosition: 1, missedPosition: 1, missedLetter: 1 });
    expect(audioService.playMissed).toHaveBeenCalledTimes(2);
  });

  it('gives nothing away with feedback off, but still keeps score', async () => {
    const { session } = await load({ position: [2, 5] }, { feedback: false });
    play(session, { position: [2, 3] });
    expect(session.stats.value).toMatchObject({ correctPosition: 1, falsePositivesPosition: 1, missedPosition: 1 });
    expect(session.feedback.position).toBeNull();
    for (const cue of [audioService.playCorrect, audioService.playIncorrect, audioService.playMissed]) {
      expect(cue).not.toHaveBeenCalled();
    }
  });
});

describe('progression', () => {
  const matches = { position: [3, 6, 9], letter: [4, 7] };

  it('goes up one level above 90% and remembers it', async () => {
    const { session, settings } = await load(matches);
    play(session, matches);
    expect(session.accuracy.value).toBe(100);
    expect(settings.value.n).toBe(3);
    expect(session.previousN.value).toBe(2);
    expect(session.sessionLeveledUp.value).toBe(true);
    await Promise.resolve();
    expect(localStorage.getItem(STORAGE_KEYS.nLevel)).toBe('3');
  });

  it('stays at the level with exactly 90%', async () => {
    const ten = { position: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
    const { session, settings } = await load(ten, { dual: false });
    play(session, { position: ten.position.slice(0, 9) });
    expect(session.stats.value.totalMatchesPosition).toBe(10);
    expect(session.accuracy.value).toBe(90);
    expect(settings.value.n).toBe(2);
  });

  it('never drops a level after a bad session', async () => {
    const { session, settings } = await load(matches);
    play(session, {});
    expect(session.accuracy.value).toBe(0);
    expect(settings.value.n).toBe(2);
  });

  it('waits for the player when automatic level-up is off', async () => {
    const { session, settings } = await load(matches, { autoLevelUp: false });
    play(session, matches);
    expect(settings.value.n).toBe(2);
    session.manualLevelUp();
    expect(settings.value.n).toBe(3);
    expect(session.previousN.value).toBe(2);
  });

  it('can repeat the previous level', async () => {
    const { session, settings } = await load(matches);
    play(session, matches);
    session.repeatPreviousLevel();
    expect(settings.value.n).toBe(2);
    expect(session.phase.value).toBe('playing');
    expect(session.stats.value.correctPosition).toBe(0);
  });

  it('does not go past the highest level', async () => {
    const { session, settings } = await load({}, { n: 8 });
    session.manualLevelUp();
    expect(settings.value.n).toBe(8);
  });
});

describe('saved settings', () => {
  it('uses the saved ones', async () => {
    localStorage.setItem(STORAGE_KEYS.nLevel, '5');
    localStorage.setItem(STORAGE_KEYS.feedback, 'false');
    const { settings } = await load({});
    expect(settings.value).toMatchObject({ n: 5, feedback: false, autoLevelUp: true });
  });

  it.each(['0', '99', '"abc"', '{'])('ignores an invalid level: %s', async (saved) => {
    localStorage.setItem(STORAGE_KEYS.nLevel, saved);
    expect((await load({})).settings.value.n).toBe(2);
  });
});
