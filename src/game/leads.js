/**
 * What a case in play offers the Examiner next, and how its records are read: where records
 * wait, who can be asked what, which cards a record mentions, which identity layer it speaks
 * of and how far it is to be trusted. Pure logic over a case and its state: nothing here
 * draws, and nothing here looks at the truth.
 */
import { availableAt, availableTopics, cardsHeld, solve, stationOf } from '../case/index.js';

const speakerOf = item => item.src === 'party' || item.src === 'keeper' ? item.who : null;

/** The layer each kind of record speaks of. Registers are kept twice: by name and by pass. */
export function layersOf(item) {
  switch (item.kind) {
    case 'ping': case 'sale': return ['pass'];
    case 'served': case 'seen': case 'unit': case 'glimpse': case 'said': case 'told': case 'absent': return ['body'];
    case 'duty': return ['name'];
    case 'booking': return ['name', 'pass'];
    case 'watch': return ['pass', 'body'];
    case 'access': case 'tie': return [item.f.layer === 'n' ? 'name' : 'pass'];
    case 'mark': return ['scene'];
    default: return ['docket'];
  }
}

const KIND_LABELS = {
  claim: 'The claim', names: 'Parties named', passes: 'Pass summary', figures: 'Attendance',
  ping: 'Reader', sale: 'Till', served: 'Keeper, on a sale', seen: 'Keeper, on visitors', absent: 'Keeper, on an account',
  unit: 'Service unit log', glimpse: 'Unit log at the scene', duty: 'Duty sheet', booking: 'Register', watch: 'Reader watch',
  access: 'Access register', tie: 'Register', mark: 'At the scene', said: 'Party, own account', told: 'Party, about another',
};
/** A short name for the kind of record, as a heading. */
export const kindLabel = item => KIND_LABELS[item.kind] || item.kind;

/**
 * How far a record is to be trusted, by the rules the player is told: `rule` is the number
 * of the trust rule that governs it and `words` a reminder of it.
 */
export function trustOf(item) {
  if (item.kind === 'said') return { rule: 3, level: 'none', words: 'Their own account. It proves nothing.' };
  if (item.kind === 'told') return { rule: 4, level: 'weak', words: 'Holds, unless the speaker is the one who did it.' };
  if (item.src === 'keeper') return { rule: 2, level: 'vague', words: 'Honest, but vague about the time and what was seen.' };
  if (item.kind === 'claim') return { rule: 0, level: 'docket', words: 'The claim as lodged. The claimant\'s belief is not record.' };
  if (item.brief) return { rule: 7, level: 'docket', words: 'Issued with the docket.' };
  return { rule: 1, level: 'true', words: 'True, but narrow: one thing at one place.' };
}

/** The minute of the shift a record speaks of, for putting records in order; null if it has none. */
export function timeOf(item) {
  const f = item.f || {};
  if (Number.isFinite(f.t)) return f.t;
  if (Number.isFinite(f.t1)) return f.t1;
  if (Array.isArray(f.stays) && f.stays.length) return f.stays[0].t1;
  if (Array.isArray(f.rows)) { const times = f.rows.map(row => row.t).filter(Number.isFinite); if (times.length) return Math.min(...times); }
  return null;
}

/** The ids of the identity, method and tie cards a record's text refers to. */
export function mentions(item) {
  const cards = new Set();
  const visit = segments => {
    for (const part of segments) {
      if (typeof part === 'string') continue;
      if (part.pass !== undefined) cards.add(`p${part.pass}`);
      else if (part.name !== undefined) cards.add(`n${part.name}`);
      else if (part.body !== undefined) cards.add(`b${part.body}`);
      else if (part.card !== undefined) cards.add(part.card);
    }
  };
  visit(item.text);
  for (const card of item.cards) if (!/^[bpn]\d+$/.test(card)) cards.add(card);
  return cards;
}

/** The places a record's text names, in order of mention. */
export function placesIn(item) {
  const places = [];
  for (const part of item.text) if (typeof part !== 'string' && part.place !== undefined && !places.includes(part.place)) places.push(part.place);
  return places;
}

/**
 * Where records wait. One row for every place that holds a record which is read there and
 * not asked of a person: `{place, total, found, ready}`. `ready` counts the records that can
 * be read now. The docket's own records are already in hand and are not counted.
 */
export function placeLeads(made, state) {
  const found = new Set(state.found), rows = new Map();
  for (const item of made.items) {
    if (item.brief || speakerOf(item) || !item.at) continue;
    if (!rows.has(item.at)) rows.set(item.at, { place: item.at, total: 0, found: 0, ready: 0 });
    const row = rows.get(item.at);
    row.total++;
    if (found.has(item.id)) row.found++;
  }
  for (const row of rows.values()) row.ready = availableAt(made, state, row.place).length;
  return [...rows.values()];
}

/**
 * Who can be asked. One row for every party and every keeper with anything to say:
 * `{figure, role, place, topics, open}`. `topics` are those that can be asked now, and
 * `open` counts the ones not yet asked.
 */
export function peopleLeads(made, state) {
  const people = [];
  for (const figure of made.bodies) {
    const topics = availableTopics(made, state, figure);
    people.push({ figure, role: 'party', place: null, topics, open: topics.filter(topic => !topic.asked).length });
  }
  for (const figure of made.staff) {
    const topics = availableTopics(made, state, figure);
    const place = made.items.find(item => item.who === figure)?.at || figure.replace(/^keeper-/, '');
    people.push({ figure, role: 'keeper', place, topics, open: topics.filter(topic => !topic.asked).length });
  }
  return people;
}

/** The record a keeper's topic is about (a till line, or a party's account), or null. */
export function topicSubject(made, topic) {
  return topic.about ? made.items.find(item => item.id === topic.about) || null : null;
}

/**
 * The persons the player has assembled by linking identity cards. Each is
 * `{cards, body, pass, name, conflict}` with the card ids of each layer; `conflict` is true
 * where the player has put two cards of one layer into one person.
 */
export function assembled(made, state) {
  const parent = new Map();
  const find = id => { while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id); } return id; };
  for (const [a, b] of state.links) {
    for (const id of [a, b]) if (!parent.has(id)) parent.set(id, id);
    parent.set(find(a), find(b));
  }
  const groups = new Map();
  for (const id of parent.keys()) {
    const root = find(id);
    if (!groups.has(root)) groups.set(root, { cards: [], body: [], pass: [], name: [], conflict: false });
    const group = groups.get(root), kind = made.cards.find(card => card.id === id)?.kind;
    group.cards.push(id);
    if (group[kind]) group[kind].push(id);
  }
  const order = id => made.cards.findIndex(card => card.id === id);
  for (const group of groups.values()) {
    group.cards.sort((a, b) => order(a) - order(b));
    group.conflict = group.body.length > 1 || group.pass.length > 1 || group.name.length > 1;
  }
  return [...groups.values()].sort((a, b) => order(a.cards[0]) - order(b.cards[0]));
}

/** The identity cards in hand that the player has not linked to anything, by layer. */
export function unlinked(made, state) {
  const held = cardsHeld(made, state), linked = new Set(state.links.flat());
  const loose = { body: [], pass: [], name: [] };
  for (const card of made.cards) if (loose[card.kind] && held.has(card.id) && !linked.has(card.id)) loose[card.kind].push(card.id);
  return loose;
}

/**
 * What the office's own reasoning makes of the records in hand, for the clerk's pointer.
 * It runs the solver the cases are planned with over nothing but what the player has found,
 * so it can never say more than the player could work out. Returns
 * `{solved, open: {body, pass, name}, parties, unread, unasked}`: how many of each layer
 * are still open, and how much is left to read and to ask.
 */
export function standing(made, state, manifest) {
  const station = stationOf(manifest), found = new Set(state.found);
  const items = made.items.filter(item => found.has(item.id));
  const looks = made.bodies.map(id => station.figure(id).wardrobe);
  const result = solve({ parties: made.parties, scene: made.scene, span: made.span, minutes: made.minutes, looks }, items, station);
  const unread = placeLeads(made, state).reduce((sum, row) => sum + row.ready, 0);
  const unasked = peopleLeads(made, state).reduce((sum, row) => sum + row.open, 0);
  return {
    solved: Boolean(result.solved),
    open: { body: result.open.b.length, pass: result.open.p.length, name: result.open.n.length },
    parties: made.parties, unread, unasked,
  };
}
