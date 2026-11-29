// The Examiner's game, below the interface: a session, its storage, and what it offers next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { manifest, LEVELS } from './helpers.mjs';
import { createSession, stationMark, dailySeed, gradeOf, SAVE_KEY, LICENCE_KEY } from '../src/game/session.js';
import { placeLeads, peopleLeads, assembled, unlinked, mentions, layersOf, trustOf, timeOf, kindLabel, standing, placesIn } from '../src/game/leads.js';
import { cardsHeld } from '../src/case/index.js';

/** Storage as the browser gives it: strings by key. `refuse` makes every write fail. */
function memory({ refuse = false } = {}) {
  const map = new Map();
  return {
    map,
    read: key => map.has(key) ? map.get(key) : null,
    write: (key, value) => { if (refuse) return false; map.set(key, String(value)); return true; },
    remove: key => { map.delete(key); return true; },
  };
}
const fixedClock = () => new Date(Date.UTC(2026, 10, 28, 15, 0, 0));

/** Reads every record and asks every question, the way a thorough player would. */
function workTheClaim(session) {
  for (let round = 0; round < 6; round++) {
    let moved = false;
    for (const lead of placeLeads(session.made, session.state)) if (lead.ready || lead.look || lead.live) {
      for (const item of session.made.items) if (item.at === lead.place && !item.who && !session.state.found.includes(item.id)) {
        if (session.dispatch({ type: 'discover', item: item.id }).some(event => event.type === 'found')) moved = true;
      }
    }
    for (const person of peopleLeads(session.made, session.state)) for (const topic of person.topics) if (!topic.asked) {
      session.dispatch({ type: 'ask', person: person.figure, topic: topic.id });
      moved = true;
    }
    if (!moved) break;
  }
}

test('a session opens a claim with the docket in hand and stores it', () => {
  const storage = memory(), session = createSession({ manifest, storage, clock: fixedClock });
  assert.equal(session.open, false);
  assert.equal(session.peek(), null);
  const made = session.start({ seed: 7, level: 'easy' });
  assert.equal(session.open, true);
  assert.equal(session.state.found.length, made.items.filter(item => item.brief).length);
  assert.deepEqual(session.notes.read, session.state.found, 'the docket is read when it is handed over');
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.equal(stored.station, stationMark(manifest));
  assert.equal(stored.title, made.title);
  assert.equal(JSON.stringify(stored).includes('truth'), false, 'a save never holds the truth');
  assert.deepEqual(session.peek(), { title: made.title, level: 'easy', seed: 7, daily: null });
});

test('a whole claim can be worked through the session at every level, and the licence records it', () => {
  for (const level of LEVELS) {
    const storage = memory(), session = createSession({ manifest, storage, clock: fixedClock });
    const made = session.start({ seed: 11, level });
    const heard = [];
    session.on(events => heard.push(...events));
    workTheClaim(session);
    assert.equal(session.state.found.length, made.items.length, `${level}: every record can be reached through the leads`);
    assert.ok(placeLeads(session.made, session.state).every(lead => lead.ready === 0 && lead.look === 0 && lead.live === 0 && lead.found === lead.total));
    assert.ok(peopleLeads(session.made, session.state).every(person => person.open === 0));
    assert.ok(heard.some(event => event.type === 'found') && heard.some(event => event.type === 'answered'));
    // A wrong Finding first: it uses a filing and closes nothing.
    const truth = made.truth.finding, held = cardsHeld(session.made, session.state);
    const wrongHow = made.cards.find(card => card.kind === 'how' && card.id !== truth.how && held.has(card.id));
    if (wrongHow) {
      const [verdict] = session.dispatch({ type: 'file', finding: { ...truth, how: wrongHow.id } });
      assert.deepEqual({ type: verdict.type, holds: verdict.holds, failed: verdict.failed, left: verdict.left }, { type: 'verdict', holds: false, failed: 1, left: 2 });
      assert.equal(session.licence.closed.length, 0);
    }
    const [verdict] = session.dispatch({ type: 'file', finding: truth });
    assert.equal(verdict.holds, true);
    assert.equal(session.state.status, 'held');
    assert.equal(session.licence.closed.length, 1);
    const entry = session.licence.closed[0];
    assert.deepEqual({ ref: entry.ref, held: entry.held, filings: entry.filings, level: entry.level }, { ref: made.ref, held: true, filings: wrongHow ? 2 : 1, level });
    assert.equal(JSON.parse(storage.map.get(LICENCE_KEY)).closed.length, 1);
    // Setting a closed claim aside clears the store; the licence stays.
    session.setAside();
    assert.equal(storage.map.has(SAVE_KEY), false);
    assert.equal(createSession({ manifest, storage, clock: fixedClock }).licence.closed.length, 1);
  }
});

test('a claim resumes with its records, notes and links, and survives being set aside', () => {
  const storage = memory(), session = createSession({ manifest, storage, clock: fixedClock });
  const made = session.start({ seed: 23, level: 'standard' });
  const lead = placeLeads(session.made, session.state).find(row => row.ready);
  const item = made.items.find(other => other.at === lead.place && !other.who && !other.brief);
  session.dispatch({ type: 'discover', item: item.id });
  session.dispatch({ type: 'link', a: 'b0', b: 'p1' });
  session.note('starred', item.id);
  session.note('struck', 'n2');
  session.note('met', made.bodies[0]);
  session.guide(lead.place);
  session.setAside();
  assert.equal(session.open, false);
  assert.ok(storage.map.has(SAVE_KEY), 'an open claim set aside stays stored');

  const again = createSession({ manifest, storage, clock: fixedClock });
  assert.equal(again.peek().title, made.title);
  assert.equal(again.resume(), true);
  assert.equal(again.made.title, made.title);
  assert.ok(again.state.found.includes(item.id));
  assert.deepEqual(again.state.links, [['b0', 'p1']]);
  assert.deepEqual(again.notes.starred, [item.id]);
  assert.deepEqual(again.notes.struck, ['n2']);
  assert.deepEqual(again.notes.met, [made.bodies[0]]);
  assert.equal(again.notes.guide, lead.place);
});

test('a stored claim that does not fit is dropped, never repaired', () => {
  for (const spoil of [
    stored => { stored.station = 'another'; },
    stored => { stored.save.v = 999; },
    stored => { stored.save.found.push('no-such-record'); },
    stored => { stored.v = 0; },
  ]) {
    const storage = memory(), session = createSession({ manifest, storage, clock: fixedClock });
    session.start({ seed: 5, level: 'easy' });
    const stored = JSON.parse(storage.map.get(SAVE_KEY));
    spoil(stored);
    storage.map.set(SAVE_KEY, JSON.stringify(stored));
    const again = createSession({ manifest, storage, clock: fixedClock });
    // A claim from another station or version can be seen to be stale without generating it.
    if (again.peek() === null) {
      assert.equal(again.dropStale(), true, 'a stale claim is dropped when asked');
      assert.equal(storage.map.has(SAVE_KEY), false);
      assert.equal(again.dropStale(), false, 'and only once');
      storage.map.set(SAVE_KEY, JSON.stringify(stored));
    }
    assert.equal(again.resume(), false);
    assert.equal(again.open, false);
    assert.equal(storage.map.has(SAVE_KEY), false);
  }
  // A claim that still fits is left alone.
  const kept = memory(), keeper = createSession({ manifest, storage: kept, clock: fixedClock });
  keeper.start({ seed: 5, level: 'easy' });
  assert.equal(createSession({ manifest, storage: kept, clock: fixedClock }).dropStale(), false);
  assert.equal(kept.map.has(SAVE_KEY), true);
  const storage = memory();
  storage.map.set(SAVE_KEY, '{not json');
  storage.map.set(LICENCE_KEY, '[]');
  const session = createSession({ manifest, storage, clock: fixedClock });
  assert.equal(session.peek(), null);
  assert.equal(session.resume(), false);
  assert.deepEqual(session.licence.closed, []);
});

test('a browser that refuses storage still plays: everything stays in memory', () => {
  const session = createSession({ manifest, storage: memory({ refuse: true }), clock: fixedClock });
  const made = session.start({ seed: 3, level: 'easy' });
  workTheClaim(session);
  const [verdict] = session.dispatch({ type: 'file', finding: made.truth.finding });
  assert.equal(verdict.holds, true);
  assert.equal(session.licence.closed.length, 1);
});

test('three failed filings close a claim unresolved, and the licence says so', () => {
  const session = createSession({ manifest, storage: memory(), clock: fixedClock });
  const made = session.start({ seed: 9, level: 'easy' });
  workTheClaim(session);
  const truth = made.truth.finding, wrongBody = made.cards.find(card => card.kind === 'body' && card.id !== truth.body).id;
  for (let i = 0; i < 3; i++) session.dispatch({ type: 'file', finding: { ...truth, body: wrongBody } });
  assert.equal(session.state.status, 'spent');
  assert.equal(session.filingsLeft, 0);
  assert.deepEqual(session.licence.closed.map(entry => entry.held), [false]);
  assert.equal(session.dispatch({ type: 'file', finding: truth })[0].type, 'rejected');
});

test('the day\'s claim is the same for everyone on one day and is marked on the licence', () => {
  assert.equal(dailySeed(new Date(Date.UTC(2026, 10, 28, 0, 0, 1))), 20261128);
  assert.equal(dailySeed(new Date(Date.UTC(2026, 10, 28, 23, 59, 59))), 20261128);
  assert.notEqual(dailySeed(new Date(Date.UTC(2026, 10, 29))), 20261128);
  const a = createSession({ manifest, storage: memory(), clock: fixedClock }), b = createSession({ manifest, storage: memory(), clock: fixedClock });
  const first = a.start({ daily: true }), second = b.start({ daily: true });
  assert.equal(first.title, second.title);
  assert.equal(first.level, 'standard');
  assert.equal(a.daily, '2026-11-28');
  assert.equal(a.dailyDone(), false);
  workTheClaim(a);
  a.dispatch({ type: 'file', finding: first.truth.finding });
  assert.equal(a.dailyDone(), true);
  assert.throws(() => a.start({ seed: -1 }));
  assert.throws(() => a.start({ seed: 1.5 }));
});

test('grades follow the claims that held', () => {
  const licence = held => ({ closed: Array.from({ length: held + 2 }, (_entry, i) => ({ held: i < held })) });
  assert.equal(gradeOf(licence(0)).grade, 'Provisional Examiner');
  assert.equal(gradeOf(licence(1)).grade, 'Examiner, Third Class');
  assert.equal(gradeOf(licence(4)).grade, 'Examiner, Second Class');
  assert.equal(gradeOf(licence(10)).grade, 'Examiner, First Class');
  assert.equal(gradeOf(licence(20)).grade, 'Senior Examiner');
  assert.deepEqual(gradeOf(licence(4)), { grade: 'Examiner, Second Class', held: 4, closed: 6 });
});

test('leads name every place that holds a record and every person with something to say', () => {
  for (const level of LEVELS) for (const seed of [2, 14, 31]) {
    const session = createSession({ manifest, storage: memory(), clock: fixedClock });
    const made = session.start({ seed, level });
    const places = placeLeads(made, session.state), people = peopleLeads(made, session.state);
    const expected = new Set(made.items.filter(item => !item.brief && !item.who && item.at).map(item => item.at));
    assert.deepEqual(new Set(places.map(row => row.place)), expected);
    assert.equal(places.reduce((sum, row) => sum + row.total, 0), made.items.filter(item => !item.brief && !item.who).length);
    assert.equal(people.filter(person => person.role === 'party').length, made.parties);
    assert.ok(people.filter(person => person.role === 'party').every(person => person.open >= 1), 'every party can be asked for an account from the start');
    for (const person of people.filter(other => other.role === 'keeper')) assert.equal(manifest.places.some(place => place.id === person.place && place.staffed), true);
  }
});

test('records are read by layer, by trust, by time and by the cards they mention', () => {
  const session = createSession({ manifest, storage: memory(), clock: fixedClock });
  const made = session.start({ seed: 7, level: 'standard' });
  const layers = new Set(), trusts = new Set();
  for (const item of made.items) {
    const of = layersOf(item);
    assert.ok(of.length >= 1 && of.every(layer => ['body', 'pass', 'name', 'scene', 'docket'].includes(layer)), item.kind);
    of.forEach(layer => layers.add(layer));
    const trust = trustOf(item);
    assert.ok(trust.words.length > 10);
    trusts.add(trust.level);
    assert.ok(kindLabel(item).length > 2);
    const minute = timeOf(item);
    assert.ok(minute === null || (Number.isInteger(minute) && minute >= 0 && minute <= made.horizon), `${item.kind} ${minute}`);
    for (const card of mentions(item)) assert.ok(made.cards.some(other => other.id === card), card);
    for (const place of placesIn(item)) assert.ok(manifest.places.some(other => other.id === place));
  }
  assert.deepEqual([...layers].sort(), ['body', 'docket', 'name', 'pass', 'scene']);
  assert.ok(trusts.has('true') && trusts.has('none') && trusts.has('docket'));
  const booking = made.items.find(item => item.kind === 'booking');
  assert.deepEqual([...mentions(booking)].sort(), [`n${booking.f.n}`, `p${booking.f.p}`].sort());
  const said = made.items.find(item => item.kind === 'said');
  assert.equal(trustOf(said).rule, 3);
  assert.deepEqual([...mentions(said)], [`b${said.f.s}`]);
});

test('linked cards assemble into persons, and a person with two of one layer is a conflict', () => {
  const session = createSession({ manifest, storage: memory(), clock: fixedClock });
  const made = session.start({ seed: 7, level: 'standard' });
  assert.deepEqual(assembled(made, session.state), []);
  assert.equal(unlinked(made, session.state).body.length, made.parties);
  session.dispatch({ type: 'link', a: 'b0', b: 'p1' });
  session.dispatch({ type: 'link', a: 'p1', b: 'n2' });
  session.dispatch({ type: 'link', a: 'b3', b: 'n3' });
  let people = assembled(made, session.state);
  assert.deepEqual(people.map(person => person.cards), [['b0', 'p1', 'n2'], ['b3', 'n3']]);
  assert.ok(people.every(person => !person.conflict));
  assert.deepEqual(unlinked(made, session.state).pass.includes('p1'), false);
  session.dispatch({ type: 'link', a: 'b0', b: 'n3' });
  people = assembled(made, session.state);
  assert.equal(people.length, 1);
  assert.equal(people[0].conflict, true);
  session.dispatch({ type: 'unlink', a: 'b0', b: 'n3' });
  assert.equal(assembled(made, session.state).length, 2);
});

test('the clerk\'s pointer reasons only from what is in hand', () => {
  for (const level of LEVELS) {
    const session = createSession({ manifest, storage: memory(), clock: fixedClock });
    const made = session.start({ seed: 19, level });
    const before = standing(made, session.state, manifest);
    assert.equal(before.solved, false, 'the docket alone settles nothing');
    assert.deepEqual(before.open, { body: made.parties, pass: made.parties, name: made.parties });
    assert.ok(before.unread > 0 && before.unasked >= made.parties);
    workTheClaim(session);
    const after = standing(made, session.state, manifest);
    assert.equal(after.solved, true, `${level}: with every record in hand the office can settle it`);
    assert.deepEqual(after.open, { body: 1, pass: 1, name: 1 });
    assert.equal(after.unread, 0);
    assert.equal(after.unasked, 0);
  }
});
