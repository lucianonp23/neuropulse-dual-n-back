import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/lib/storage';

const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
const node = () => ({ connect: vi.fn(), start: vi.fn(), stop: vi.fn(), gain: param(), frequency: param(), Q: param(), detune: param(), type: '' });

let oscillators: ReturnType<typeof node>[];
let speech: { cancel: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; getVoices: () => { lang: string }[] };

/** The service reads its saved settings when the module loads, so each test loads it again. */
async function loadService() {
  vi.resetModules();
  return (await import('../src/lib/audio/audio-service')).audioService;
}

beforeEach(() => {
  oscillators = [];
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 0;
    destination = {};
    createGain = node;
    createBiquadFilter = node;
    createOscillator = () => {
      const oscillator = node();
      oscillators.push(oscillator);
      return oscillator;
    };
  });
  speech = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [{ lang: 'en-US' }, { lang: 'pt_BR' }] };
  vi.stubGlobal('speechSynthesis', speech);
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    constructor(public text: string) {}
  });
});

describe('settings', () => {
  it('remembers changes on the next visit and keeps defaults for the rest', async () => {
    (await loadService()).setStimulusMode('pure');
    const { settings } = await loadService();
    expect(settings.stimulusMode).toBe('pure');
    expect(settings.speechLanguage).toBe('pt-BR');
  });

  it('keeps the speech rate within the supported range', async () => {
    const service = await loadService();
    service.setSpeechRate(5);
    expect(service.settings.speechRate).toBe(1.8);
    service.setSpeechRate(0.1);
    expect(service.settings.speechRate).toBe(0.8);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.audioSettings)!).speechRate).toBe(0.8);
  });
});

describe('stimuli', () => {
  it.each(['harmonic', 'pure'] as const)('synthesizes a tone in %s mode', async (mode) => {
    const service = await loadService();
    service.setStimulusMode(mode);
    service.playLetter('C');
    expect(oscillators.length).toBeGreaterThan(0);
    expect(speech.speak).not.toHaveBeenCalled();
  });

  it('speaks only the sound of the letter, with a voice of the chosen language', async () => {
    const service = await loadService();
    service.setStimulusMode('speech');
    service.playLetter('H');
    const utterance = speech.speak.mock.calls[0][0];
    expect(utterance).toMatchObject({ text: 'Agá', lang: 'pt-BR', voice: { lang: 'pt_BR' } });
  });

  it('falls back to a tone when the browser cannot speak', async () => {
    speech.speak.mockImplementation(() => { throw new Error('no speech'); });
    const service = await loadService();
    service.setStimulusMode('speech');
    service.playLetter('A');
    expect(oscillators.length).toBeGreaterThan(0);
  });
});

describe('silence', () => {
  it('plays nothing at all when muted', async () => {
    const service = await loadService();
    service.setMuted(true);
    service.playLetter('A');
    service.playCorrect();
    service.playIncorrect();
    service.playLevelUp();
    expect(oscillators).toHaveLength(0);
  });

  it('turns off only the cues when feedback sounds are off', async () => {
    const service = await loadService();
    service.setFeedbackEnabled(false);
    service.playCorrect();
    expect(oscillators).toHaveLength(0);
    service.playLetter('A');
    expect(oscillators.length).toBeGreaterThan(0);
  });

  it('does not break the game without Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const service = await loadService();
    expect(service.init()).toBeNull();
    expect(() => service.playLetter('A')).not.toThrow();
  });
});
