/**
 * The state of a case in play, and the one function that changes it. State is plain data and
 * holds ids only: records found, topics asked, cards the player has linked, Findings filed.
 * `reduce` never changes the state it is given; it returns a new one and what happened.
 *
 * Nothing is timed and nothing expires. A failed filing closes nothing; a case allows 3.
 */
import { SLOTS } from './data/frames.js';
import { cardsHeld, evaluate, findingFault } from './evaluate.js';

export const FILINGS_ALLOWED = 3;
const IDENTITY = new Set(['body', 'pass', 'name']);

/** A new case: the docket is already in hand. */
export function initialState(made) {
  return { v: made.v, seed: made.seed, level: made.level, found: made.items.filter(item => item.brief).map(item => item.id), asked: [], links: [], filings: [], status: 'open' };
}

const itemsById = made => new Map(made.items.map(item => [item.id, item]));
const ready = (item, found) => item.needs.every(id => found.has(id));

/** The figure a party or keeper is, for asking. Parties are the docket's figures. */
function speakerOf(item) { return item.src === 'party' || item.src === 'keeper' ? item.who : null; }

/** A record that is not read off paper or a screen: it is looked at where it lies, or watched as it happens. */
const PHYSICAL = new Set(['trace', 'live']);

/** Records that can be read at a place now: not yet found, not held by a person, not something to be looked for or watched, and with what they need in hand. */
export function availableAt(made, state, placeId) {
  const found = new Set(state.found);
  return made.items.filter(item => item.at === placeId && !speakerOf(item) && !PHYSICAL.has(item.src) && !found.has(item.id) && ready(item, found)).map(item => item.id);
}

/** What lies at a place to be looked at: `[{ id, found }]`, in a fixed order, one to a marker. */
export function tracesAt(made, state, placeId) {
  const found = new Set(state.found);
  return made.items.filter(item => item.src === 'trace' && item.at === placeId).map(item => ({ id: item.id, found: found.has(item.id) }));
}

/** What can be watched at a reader today: `[{ id, figure, found }]`, `figure` being the party whose walk passes it. */
export function liveAt(made, state, placeId) {
  const found = new Set(state.found);
  return made.items.filter(item => item.src === 'live' && item.at === placeId).map(item => ({ id: item.id, figure: made.bodies[item.f.b], found: found.has(item.id) }));
}

/**
 * What a person can be asked now. `personId` is a figure id: a party's, or a keeper's.
 * Each topic is { id, kind, about, items, asked }: asking it yields its records.
 *   account    a party's own account of the shift
 *   others     who else a party saw
 *   sale       a keeper, about one till line (`about` is that record)
 *   visitors   a keeper, about which parties came by
 *   confirm    a keeper, about a party's account (`about` is that record)
 *   press      a party, with a keeper's denial of their account (`about` is the denial)
 */
export function availableTopics(made, state, personId) {
  const found = new Set(state.found), asked = new Set(state.asked), topics = new Map();
  for (const item of made.items) {
    if (speakerOf(item) !== personId || !ready(item, found)) continue;
    const kind = { said: 'account', told: 'others', served: 'sale', seen: 'visitors', absent: 'confirm', amend: 'press' }[item.kind];
    const about = kind === 'sale' || kind === 'confirm' ? item.needs[0] : kind === 'press' ? item.needs[1] : null;
    const id = `${personId}/${kind}${about ? `/${about}` : ''}`;
    if (!topics.has(id)) topics.set(id, { id, kind, about, items: [], asked: asked.has(id) });
    topics.get(id).items.push(item.id);
  }
  return [...topics.values()];
}

const reject = (state, reason) => ({ state, events: [{ type: 'rejected', reason }] });

function collect(made, state, ids) {
  const before = cardsHeld(made, state), found = [...state.found], events = [];
  for (const id of ids) if (!found.includes(id)) { found.push(id); events.push({ type: 'found', item: id }); }
  const next = { ...state, found };
  for (const card of cardsHeld(made, next)) if (!before.has(card)) events.push({ type: 'card', card });
  return { next, events };
}

/**
 * Apply one action. Returns { state, events }.
 *   { type: 'discover', item }            find a record at a place
 *   { type: 'ask', person, topic }        ask a party or keeper about a topic
 *   { type: 'link', a, b } / 'unlink'     the player's own note that two identity cards are one person
 *   { type: 'file', finding }             file a Finding: { body, pass, name, how, tie }
 * A rejected action changes nothing and uses up nothing.
 */
export function reduce(made, state, action) {
  if (!action || typeof action !== 'object') return reject(state, 'No action.');
  const found = new Set(state.found);
  switch (action.type) {
    case 'discover': {
      const item = itemsById(made).get(action.item);
      if (!item) return reject(state, 'There is no such record.');
      if (found.has(item.id)) return reject(state, 'That record is already in hand.');
      if (speakerOf(item)) return reject(state, 'That is something a person must be asked.');
      if (!ready(item, found)) return reject(state, 'That record cannot be reached yet.');
      const { next, events } = collect(made, state, [item.id]);
      return { state: next, events };
    }
    case 'ask': {
      const topic = availableTopics(made, state, action.person).find(other => other.id === action.topic);
      if (!topic) return reject(state, 'That cannot be asked of them now.');
      // Statements can be asked for again: the answer is the same and nothing is used up.
      const { next, events } = collect(made, state, topic.items);
      const asked = state.asked.includes(topic.id) ? state.asked : [...state.asked, topic.id];
      return { state: { ...next, asked }, events: [{ type: 'answered', person: action.person, topic: topic.id, items: topic.items }, ...events] };
    }
    case 'link': case 'unlink': {
      const held = cardsHeld(made, state), cards = [action.a, action.b].map(id => made.cards.find(card => card.id === id));
      if (cards.some(card => !card || !held.has(card.id) || !IDENTITY.has(card.kind))) return reject(state, 'Only identity cards in hand can be linked.');
      if (cards[0].kind === cards[1].kind) return reject(state, 'A link joins two different layers.');
      const pair = [action.a, action.b].sort(), has = state.links.some(link => link[0] === pair[0] && link[1] === pair[1]);
      if (action.type === 'link') {
        if (has) return reject(state, 'Those cards are already linked.');
        return { state: { ...state, links: [...state.links, pair] }, events: [{ type: 'linked', a: pair[0], b: pair[1] }] };
      }
      if (!has) return reject(state, 'Those cards are not linked.');
      return { state: { ...state, links: state.links.filter(link => link[0] !== pair[0] || link[1] !== pair[1]) }, events: [{ type: 'unlinked', a: pair[0], b: pair[1] }] };
    }
    case 'file': {
      if (state.status !== 'open') return reject(state, state.status === 'held' ? 'The Finding already holds.' : 'No filings are left.');
      const fault = findingFault(made, state, action.finding);
      if (fault) return reject(state, fault);
      const verdict = evaluate(made, state, action.finding);
      const filings = [...state.filings, SLOTS.map(slot => action.finding[slot])];
      const status = verdict.holds ? 'held' : filings.length >= FILINGS_ALLOWED ? 'spent' : 'open';
      return { state: { ...state, filings, status }, events: [{ type: 'verdict', holds: verdict.holds, failed: verdict.failed, left: FILINGS_ALLOWED - filings.length }] };
    }
    default: return reject(state, `Unknown action: ${action.type}`);
  }
}
