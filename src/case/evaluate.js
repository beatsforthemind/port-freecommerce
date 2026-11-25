/**
 * The Finding evaluator. A Finding is five cards: the body, pass and name of one person, and
 * the two slots the frame adds. It is judged whole: it holds, or it fails on a number of
 * points. Nothing here says which points.
 */
import { SLOTS } from './data/frames.js';

/** The cards in hand: everything granted by the records found so far. */
export function cardsHeld(made, state) {
  const found = new Set(state.found), held = new Set();
  for (const item of made.items) if (found.has(item.id)) for (const card of item.cards) held.add(card);
  return held;
}

/** Why a Finding cannot be filed as it stands, or null if it can. */
export function findingFault(made, state, finding) {
  if (!finding || typeof finding !== 'object') return 'A Finding needs five cards.';
  const held = cardsHeld(made, state);
  for (const slot of SLOTS) {
    const id = finding[slot], card = made.cards.find(other => other.id === id);
    if (!card) return `The ${slot} slot is empty or holds an unknown card.`;
    if (card.kind !== slot) return `The ${slot} slot holds a card of another kind.`;
    if (!held.has(id)) return `The ${slot} slot holds a card that has not been collected.`;
  }
  return null;
}

/**
 * Judge a Finding against the truth. Returns { holds, failed }: `failed` is how many of the
 * five slots are wrong, and never which. A Finding that cannot be filed fails on all five.
 */
export function evaluate(made, state, finding) {
  if (findingFault(made, state, finding)) return { holds: false, failed: SLOTS.length };
  let failed = 0;
  for (const slot of SLOTS) if (finding[slot] !== made.truth.finding[slot]) failed++;
  return { holds: failed === 0, failed };
}
