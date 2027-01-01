import { beforeEach } from 'vitest';

// jsdom has no layout, so it only logs an error for this one.
window.scrollTo = () => {};

beforeEach(() => localStorage.clear());
