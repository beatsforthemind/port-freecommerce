/**
 * Saving and loading. A save holds ids only: which case (seed, level and options), and what
 * the player has found, asked, linked and filed. The case itself is never stored; it is
 * generated again from its seed, and the save is checked against it.
 */
import { SLOTS } from './data/frames.js';
import { CASE_VERSION, generateCase } from './generate.js';
import { evaluate, cardsHeld } from './evaluate.js';
import { FILINGS_ALLOWED, initialState } from './state.js';

/** A case as text, the same bytes for the same case. For comparing two runs. */
export function caseText(made) { return JSON.stringify(made); }

/** The plain data to store for a case in play. */
export function save(made, state) {
  return { v: made.v, seed: made.seed, level: made.level, options: { ...made.options }, found: [...state.found], asked: [...state.asked], links: state.links.map(link => [...link]), filings: state.filings.map(filing => [...filing]) };
}

/**
 * Generate a saved case again and restore its state. Returns { made, state }. Throws if the
 * save is from another version of the generator or names anything the case does not have.
 */
export function load(saved, manifest) {
  if (!saved || saved.v !== CASE_VERSION) throw new Error('This save is from another version of the case generator.');
  const options = { level: saved.level, reader: Boolean(saved.options && saved.options.reader) };
  if (saved.options && saved.options.frame) options.frame = saved.options.frame;
  const made = generateCase(saved.seed, manifest, options);
  const state = initialState(made), ids = new Set(made.items.map(item => item.id));
  for (const id of saved.found || []) {
    if (!ids.has(id)) throw new Error(`The save names a record this case does not have: ${id}`);
    if (!state.found.includes(id)) state.found.push(id);
  }
  state.asked = [...(saved.asked || [])];
  const held = cardsHeld(made, state);
  for (const link of saved.links || []) {
    if (!Array.isArray(link) || link.length !== 2 || !link.every(id => held.has(id))) throw new Error('The save links cards that are not in hand.');
    state.links.push([...link]);
  }
  for (const filing of (saved.filings || []).slice(0, FILINGS_ALLOWED)) {
    const finding = Object.fromEntries(SLOTS.map((slot, i) => [slot, filing[i]]));
    state.filings.push(SLOTS.map(slot => finding[slot]));
    if (evaluate(made, state, finding).holds) { state.status = 'held'; break; }
  }
  if (state.status === 'open' && state.filings.length >= FILINGS_ALLOWED) state.status = 'spent';
  return { made, state };
}
