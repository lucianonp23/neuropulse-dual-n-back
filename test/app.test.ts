import { cleanup, fireEvent, render, screen } from '@testing-library/vue';
import { nextTick } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildSequence } from './helpers';

// The whole app, as the player uses it. Only the sound and the random sequence are replaced.
const MATCHES = { position: [4, 8], letter: [6] };
vi.mock('../src/lib/game-logic', async (original) => ({
  ...(await original<object>()),
  generateSequence: (n: number, trials: number) => buildSequence(n, trials, MATCHES),
}));
vi.mock('../src/lib/audio/audio-service', async (original) => {
  const { DEFAULT_AUDIO_SETTINGS } = await original<typeof import('../src/lib/audio/audio-service')>();
  const silent = new Proxy({ settings: { ...DEFAULT_AUDIO_SETTINGS } } as Record<string, unknown>, {
    get: (target, name: string) => (target[name] ??= () => {}),
  });
  return { audioService: silent };
});
// vue-sonner measures its toasts, which fails in jsdom when a test ends right after one appears.
vi.mock('vue-sonner', () => ({
  Toaster: { render: () => null },
  toast: { success: () => {}, error: () => {}, info: () => {} },
}));

const INTERVAL = 3000;
const TRIALS = 20;
const button = (name: RegExp) => screen.getByRole('button', { name });
const press = (key: string) => fireEvent.keyDown(window, { key });
async function nextTrial() {
  vi.advanceTimersByTime(INTERVAL);
  await nextTick();
}

async function openApp() {
  vi.resetModules();
  render((await import('../src/App.vue')).default);
}

/** Runs a session from the lobby, pressing the given keys at each trial. */
async function playSession(keys: Record<number, string[]>) {
  await fireEvent.click(button(/INICIAR TREINAMENTO/));
  for (let i = 0; i < TRIALS; i++) {
    for (const key of keys[i] ?? []) await press(key);
    await nextTrial();
  }
}
const PERFECT = { 4: ['a'], 6: ['l'], 8: ['A'] };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('plays a perfect session with the keyboard and moves to the next level', async () => {
  await openApp();
  await playSession(PERFECT);
  expect(screen.getByText('Relatório de Desempenho')).toBeTruthy();
  expect(screen.getByText(/Sessão N-Back N=2 Concluída/)).toBeTruthy();
  expect(screen.getByText(/Você subiu para o Nível N=3/)).toBeTruthy();
  await fireEvent.click(button(/INICIAR NOVO NÍVEL \(N=3\)/));
  expect(screen.getByText('1 / 20')).toBeTruthy();
});

it('keeps the new level when the app is opened again', async () => {
  await openApp();
  await playSession(PERFECT);
  cleanup();
  await openApp();
  expect(screen.getByText('N = 3')).toBeTruthy();
});

it('offers the same level again after a weak session', async () => {
  await openApp();
  await playSession({});
  expect(screen.getByText(/Você atingiu 0%/)).toBeTruthy();
  expect(button(/TENTAR NOVAMENTE NÍVEL N=2/)).toBeTruthy();
  await fireEvent.click(button(/VOLTAR AO MENU/));
  expect(button(/INICIAR TREINAMENTO/)).toBeTruthy();
});

it('accepts both buttons touched at once, and only after the first n trials', async () => {
  await openApp();
  await fireEvent.click(button(/INICIAR TREINAMENTO/));
  const position = () => button(/POSIÇÃO/) as HTMLButtonElement;
  const letter = () => button(/LETRA/) as HTMLButtonElement;
  expect(position().disabled).toBe(true);
  await nextTrial();
  await nextTrial();
  expect(position().disabled).toBe(false);
  await Promise.all([fireEvent.pointerDown(position()), fireEvent.pointerDown(letter())]);
  expect(position().disabled).toBe(true);
  expect(letter().disabled).toBe(true);
  await nextTrial();
  // Lifting the finger on the next trial sends a click, which must not count as an answer.
  await fireEvent.click(position(), { detail: 1 });
  expect(position().disabled).toBe(false);
});

it('leaves the session with Esc', async () => {
  await openApp();
  await fireEvent.click(button(/INICIAR TREINAMENTO/));
  await press('Escape');
  expect(button(/INICIAR TREINAMENTO/)).toBeTruthy();
  await nextTrial();
  expect(screen.queryByText(/Progresso da Sessão/)).toBeNull();
});

it('lets the player choose when to go up with automatic level-up off', async () => {
  await openApp();
  await fireEvent.click(screen.getByTitle('Desativar auto-avanço de nível'));
  await playSession(PERFECT);
  await fireEvent.click(button(/Subir para N=3/));
  expect(button(/INICIAR NOVO NÍVEL \(N=3\)/)).toBeTruthy();
});
