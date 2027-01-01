import { expect, it, vi } from 'vitest';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../src/lib/storage';

it('reads back what it saved', () => {
  saveJSON(STORAGE_KEYS.nLevel, 4);
  expect(loadJSON(STORAGE_KEYS.nLevel, 2)).toBe(4);
});

it('falls back when the value is missing or broken', () => {
  expect(loadJSON('missing', 'fallback')).toBe('fallback');
  localStorage.setItem('broken', '{not json');
  expect(loadJSON('broken', 'fallback')).toBe('fallback');
});

it('keeps working when the browser blocks storage', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(loadJSON('any', 7)).toBe(7);
  expect(() => saveJSON('any', 7)).not.toThrow();
});
