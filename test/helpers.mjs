// Shared by the tests: the committed station manifest, and a few small conveniences.
import { readFileSync } from 'node:fs';
import { initialState } from '../src/case/index.js';

export const manifest = JSON.parse(readFileSync(new URL('../src/data/station-manifest.json', import.meta.url), 'utf8'));
export const LEVELS = ['easy', 'standard', 'hard'];

/** The state of a player who has found every record. */
export const everythingFound = made => ({ ...initialState(made), found: made.items.map(item => item.id) });

/** A copy of a player's view with some records left out. */
export const without = (view, drop) => ({ ...view, items: view.items.filter(item => !drop(item)) });

/** Freeze a value all the way down, so that any attempt to change it throws. */
export function frozen(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(frozen); }
  return value;
}
