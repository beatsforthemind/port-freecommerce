import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCase, initialState, reduce, availableTopics, availableAt, tracesAt, liveAt, evaluate, cardsHeld, save, load, FILINGS_ALLOWED, SLOTS } from '../src/case/index.js';
import { manifest, everythingFound, frozen } from './helpers.mjs';

// A standard case that has every kind of record these tests ask for.
const rich = candidate => ['told', 'served', 'sale', 'mark', 'said'].every(kind => candidate.items.some(item => item.kind === kind));
let seed = 21;
while (!rich(generateCase(seed, manifest, { level: 'standard' }))) seed++;
const made = frozen(generateCase(seed, manifest, { level: 'standard' }));
const types = result => result.events.map(event => event.type);
const wrongCard = (finding, slot) => made.cards.find(card => card.kind === slot && card.id !== finding[slot]).id;

test('a new case starts with the docket and nothing else', () => {
  const state = initialState(made);
  assert.deepEqual(state.found, made.items.filter(item => item.brief).map(item => item.id));
  assert.equal(state.status, 'open');
  const held = cardsHeld(made, state);
  for (const card of made.cards) if (['body', 'pass', 'name'].includes(card.kind)) assert.ok(held.has(card.id));
});

test('records are discovered where they lie, once, and only when what they need is in hand', () => {
  let state = frozen(initialState(made));
  const log = made.items.find(item => item.kind === 'sale');
  assert.ok(availableAt(made, state, log.at).includes(log.id));
  const result = reduce(made, state, { type: 'discover', item: log.id });
  assert.deepEqual(types(result), ['found']);
  assert.ok(!state.found.includes(log.id), 'the state passed in is not changed');
  state = frozen(result.state);
  assert.deepEqual(types(reduce(made, state, { type: 'discover', item: log.id })), ['rejected']);
  assert.deepEqual(types(reduce(made, state, { type: 'discover', item: 'no-such-record' })), ['rejected']);
  const statement = made.items.find(item => item.kind === 'said');
  assert.deepEqual(types(reduce(made, state, { type: 'discover', item: statement.id })), ['rejected'], 'a statement must be asked for');
  assert.ok(!availableAt(made, state, log.at).includes(log.id));
});

test('a party gives an account, and speaks of others only after it', () => {
  let state = initialState(made);
  const told = made.items.find(item => item.kind === 'told'), speaker = told.who;
  let topics = availableTopics(made, state, speaker);
  assert.deepEqual(topics.map(topic => topic.kind), ['account']);
  let result = reduce(made, state, { type: 'ask', person: speaker, topic: topics[0].id });
  assert.equal(result.events[0].type, 'answered');
  state = result.state;
  topics = availableTopics(made, state, speaker);
  assert.ok(topics.find(topic => topic.kind === 'account').asked);
  const others = topics.find(topic => topic.kind === 'others');
  assert.ok(others.items.includes(told.id));
  // Asking again is allowed, gives the same records and uses nothing up.
  result = reduce(made, state, { type: 'ask', person: speaker, topic: topics[0].id });
  assert.deepEqual(types(result), ['answered']);
  assert.deepEqual(result.state.found, state.found);
  assert.deepEqual(types(reduce(made, state, { type: 'ask', person: speaker, topic: 'nonsense' })), ['rejected']);
});

test('a keeper is asked about a sale only with the till line in hand', () => {
  let state = initialState(made);
  const account = made.items.find(item => item.kind === 'served'), keeper = account.who;
  assert.ok(!availableTopics(made, state, keeper).some(topic => topic.kind === 'sale' && topic.items.includes(account.id)));
  state = reduce(made, state, { type: 'discover', item: account.needs[0] }).state;
  const topic = availableTopics(made, state, keeper).find(candidate => candidate.kind === 'sale' && candidate.about === account.needs[0]);
  assert.ok(topic);
  state = reduce(made, state, { type: 'ask', person: keeper, topic: topic.id }).state;
  assert.ok(state.found.includes(account.id));
});

test('links are the player\'s own notes: two layers, cards in hand, and never judged', () => {
  let state = initialState(made);
  assert.deepEqual(types(reduce(made, state, { type: 'link', a: 'b0', b: 'b1' })), ['rejected']);
  assert.deepEqual(types(reduce(made, state, { type: 'link', a: 'b0', b: made.truth.finding.how })), ['rejected']);
  let result = reduce(made, state, { type: 'link', a: 'p1', b: 'b0' });
  assert.deepEqual(result.events, [{ type: 'linked', a: 'b0', b: 'p1' }]);
  state = result.state;
  assert.deepEqual(types(reduce(made, state, { type: 'link', a: 'b0', b: 'p1' })), ['rejected']);
  result = reduce(made, state, { type: 'unlink', a: 'b0', b: 'p1' });
  assert.deepEqual(result.state.links, []);
});

test('a Finding is filled only from cards in hand, and a refused filing uses nothing up', () => {
  const state = initialState(made), truth = made.truth.finding;
  const result = reduce(made, state, { type: 'file', finding: truth });
  assert.deepEqual(types(result), ['rejected'], 'the how and tie cards have not been collected yet');
  assert.equal(result.state.filings.length, 0);
  assert.deepEqual(evaluate(made, state, truth), { holds: false, failed: SLOTS.length });
  assert.deepEqual(types(reduce(made, everythingFound(made), { type: 'file', finding: { ...truth, tie: truth.how } })), ['rejected']);
});

test('the verdict counts failed points and never says which', () => {
  const state = everythingFound(made), truth = made.truth.finding;
  assert.deepEqual(evaluate(made, state, truth), { holds: true, failed: 0 });
  for (const slot of SLOTS) {
    const verdict = evaluate(made, state, { ...truth, [slot]: wrongCard(truth, slot) });
    assert.deepEqual(verdict, { holds: false, failed: 1 });
  }
  assert.equal(evaluate(made, state, { ...truth, body: wrongCard(truth, 'body'), name: wrongCard(truth, 'name') }).failed, 2);
  const filed = reduce(made, state, { type: 'file', finding: { ...truth, pass: wrongCard(truth, 'pass') } });
  assert.deepEqual(filed.events, [{ type: 'verdict', holds: false, failed: 1, left: FILINGS_ALLOWED - 1 }]);
});

test('a failed filing closes nothing; three are allowed; a Finding that holds ends the case', () => {
  let state = everythingFound(made);
  const truth = made.truth.finding, wrong = { ...truth, name: wrongCard(truth, 'name') };
  for (let i = 1; i < FILINGS_ALLOWED; i++) {
    state = reduce(made, state, { type: 'file', finding: wrong }).state;
    assert.equal(state.status, 'open');
    assert.equal(state.filings.length, i);
  }
  const held = reduce(made, state, { type: 'file', finding: truth });
  assert.equal(held.state.status, 'held');
  assert.deepEqual(types(reduce(made, held.state, { type: 'file', finding: truth })), ['rejected']);
  const spent = reduce(made, state, { type: 'file', finding: wrong });
  assert.equal(spent.state.status, 'spent');
  assert.deepEqual(types(reduce(made, spent.state, { type: 'file', finding: truth })), ['rejected']);
  // Even then, nothing else closes: records can still be found.
  const open = { ...spent.state, found: initialState(made).found };
  // A record grants a card only if the docket has not granted it already: the claimant's belief may be right.
  const mark = made.items.find(item => item.kind === 'mark'), inHand = cardsHeld(made, open);
  assert.deepEqual(types(reduce(made, open, { type: 'discover', item: mark.id })), mark.cards.some(card => !inHand.has(card)) ? ['found', 'card'] : ['found']);
});

test('a whole case can be played from the docket to a Finding that holds', () => {
  let state = initialState(made);
  const people = [...new Set(made.items.map(item => item.who).filter(Boolean))], places = [...new Set(made.items.map(item => item.at).filter(Boolean))];
  for (let round = 0; round < 6; round++) {
    for (const place of places) for (const id of availableAt(made, state, place)) state = reduce(made, state, { type: 'discover', item: id }).state;
    // What lies at the scene is looked at, and a party is watched for at a reader.
    for (const place of places) for (const entry of [...tracesAt(made, state, place), ...liveAt(made, state, place)]) if (!entry.found) state = reduce(made, state, { type: 'discover', item: entry.id }).state;
    for (const person of people) for (const topic of availableTopics(made, state, person)) if (!topic.asked) state = reduce(made, state, { type: 'ask', person, topic: topic.id }).state;
  }
  assert.equal(state.found.length, made.items.length, 'every record can be reached by playing');
  const result = reduce(made, state, { type: 'file', finding: made.truth.finding });
  assert.deepEqual(result.events, [{ type: 'verdict', holds: true, failed: 0, left: FILINGS_ALLOWED - 1 }]);
});

test('a save holds ids only and restores the same case and state', () => {
  let state = initialState(made);
  state = reduce(made, state, { type: 'discover', item: made.items.find(item => item.kind === 'mark').id }).state;
  state = reduce(made, state, { type: 'link', a: 'n0', b: 'p0' }).state;
  state = reduce(made, everythingFound(made), { type: 'file', finding: { ...made.truth.finding, body: wrongCard(made.truth.finding, 'body') } }).state;
  const saved = JSON.parse(JSON.stringify(save(made, state)));
  assert.deepEqual(Object.keys(saved).sort(), ['asked', 'filings', 'found', 'level', 'links', 'options', 'seed', 'v']);
  assert.ok(JSON.stringify(saved).length < 4000);
  const restored = load(saved, manifest);
  assert.deepEqual(restored.made, JSON.parse(JSON.stringify(made)));
  assert.deepEqual(restored.state, { ...state, found: [...new Set([...initialState(made).found, ...state.found])] });
  assert.throws(() => load({ ...saved, v: saved.v + 1 }, manifest));
  assert.throws(() => load({ ...saved, found: ['e9999'] }, manifest));
});
