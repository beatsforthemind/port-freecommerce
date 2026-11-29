// The later phases of the Examiner's game, below the interface: what lies at a scene, a
// copied pass, and what is watched at a reader today.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCase, check, possibleFindings, playerView, initialState, reduce, availableAt, availableTopics, tracesAt, liveAt, plain, stationOf, TRUST_RULES, LEVELS as LEVEL_TABLE } from '../src/case/index.js';
import { placeLeads, layersOf, trustOf, kindLabel, standing } from '../src/game/leads.js';
import { manifest, LEVELS, without } from './helpers.mjs';

const station = stationOf(manifest);
const asCards = finding => ({ body: `b${finding.body}`, pass: `p${finding.pass}`, name: `n${finding.name}`, how: `how:${finding.how}`, tie: `tie:${finding.tie}` });
const first = (level, test, from = 0) => { for (let seed = from; seed < from + 400; seed++) { const made = generateCase(seed, manifest, { level }); if (test(made)) return made; } throw new Error('no such case in 400 seeds'); };
const wardrobe = (made, body) => station.figure(made.bodies[body]).wardrobe;
const record = (id, kind, f, extra = {}) => ({ id, kind, brief: false, src: 'reader', at: f.x || null, who: null, needs: [], cards: [], f, text: ['added'], ...extra });

test('the manifest says which readers each walking figure passes today', () => {
  const walkers = manifest.figures.filter(figure => figure.group === 'resident' || figure.group === 'commuter');
  const readers = new Set(manifest.places.filter(place => ['terminal', 'gate', 'escalator'].includes(place.kind)).map(place => place.id));
  assert.ok(walkers.every(figure => Array.isArray(figure.readers)));
  assert.ok(manifest.figures.filter(figure => figure.place).every(figure => figure.readers === undefined), 'a keeper stands at a counter and passes nothing');
  const passing = walkers.filter(figure => figure.readers.length);
  assert.ok(passing.length >= 20 && passing.length < walkers.length);
  for (const figure of passing) for (const [place, wait] of figure.readers) { assert.ok(readers.has(place)); assert.ok(wait > 0 && wait <= 960); }
});

test('every scene shows how it was done and is looked at, not read', () => {
  for (const level of LEVELS) for (const seed of [3, 4, 5]) {
    const made = generateCase(seed, manifest, { level }), state = initialState(made);
    const traces = made.items.filter(item => item.src === 'trace');
    assert.ok(traces.some(item => item.kind === 'mark' && item.f.form === 'sight'));
    assert.ok(traces.every(item => item.at === made.scene));
    assert.deepEqual(tracesAt(made, state, made.scene).map(trace => trace.id), traces.map(item => item.id));
    assert.ok(availableAt(made, state, made.scene).every(id => made.items.find(item => item.id === id).src !== 'trace'), 'a trace is not handed over with the paper');
    // Looking at one finds it, and the fixture gives the card for how it was done.
    const sight = traces.find(item => item.kind === 'mark');
    const result = reduce(made, state, { type: 'discover', item: sight.id });
    assert.ok(result.events.some(event => event.type === 'found'));
    assert.ok(sight.cards.includes(made.truth.finding.how));
    assert.equal(tracesAt(made, result.state, made.scene).find(trace => trace.id === sight.id).found, true);
  }
});

test('what was left at a scene is worn by the one who did it, and by somebody else too', () => {
  const made = first('standard', candidate => candidate.items.some(item => item.kind === 'trace' && item.f.form === 'look'));
  const trace = made.items.find(item => item.kind === 'trace' && item.f.form === 'look'), culprit = made.truth.who[made.truth.culprit];
  const fits = made.bodies.map((_figure, b) => Object.keys(trace.f.look).every(key => wardrobe(made, b)[key] === trace.f.look[key]));
  assert.ok(fits[culprit.body]);
  assert.ok(fits.filter(Boolean).length > 1, 'a trace alone never picks the culprit out');
  assert.ok(/thread|armband|buckle/.test(plain(made, station, trace.text)));
  // A trace that the culprit does not wear leaves the truth out.
  const key = Object.keys(trace.f.look)[0], other = made.bodies.map((_figure, b) => wardrobe(made, b)[key]).find(value => value !== trace.f.look[key]);
  const view = playerView(made), wrong = { ...view, items: view.items.map(item => item.id === trace.id ? { ...item, f: { ...item.f, look: { [key]: other } } } : item) };
  assert.ok(!possibleFindings(wrong, manifest).findings.some(finding => asCards(finding).body === made.truth.finding.body));
});

test('plain claims have no copied pass, and harder ones have one about as often as their level says', () => {
  assert.equal(LEVEL_TABLE.easy.fraud, 0);
  for (let seed = 0; seed < 20; seed++) assert.equal(generateCase(seed, manifest, { level: 'easy' }).truth.fraud, null);
  let copied = 0;
  for (let seed = 0; seed < 60; seed++) if (generateCase(seed, manifest, { level: 'hard' }).truth.fraud) copied++;
  assert.ok(copied > 25 && copied < 55, `${copied} of 60 tangled claims have a copied pass`);
});

test('a copied pass is read as a second issue, in the hand of the one who did it', () => {
  const made = first('standard', candidate => candidate.truth.fraud && candidate.items.some(item => item.kind === 'sale' && item.f.copy) && candidate.items.some(item => item.kind === 'served' && candidate.items.find(sale => sale.id === item.needs[0]).f.copy));
  const T = made.truth, mark = T.who[T.fraud.mark], culprit = T.who[T.culprit];
  const copies = made.items.filter(item => item.f.copy);
  assert.ok(copies.length >= 2 && copies.every(item => item.f.p === mark.pass && mark.pass !== culprit.pass));
  for (const item of copies) {
    assert.ok(T.stays[T.culprit].some(stay => stay.x === item.f.x && stay.from <= item.f.t && stay.to >= item.f.t), 'the copy went where the culprit went');
    assert.ok(plain(made, station, item.text).includes(`${made.passes[mark.pass]} / ISSUE 2`));
    assert.equal(trustOf(item, made).level, 'copy');
    assert.match(kindLabel(item), /second issue/);
  }
  // The keeper who took the copy describes the culprit, not the holder of the pass.
  const account = made.items.find(item => item.kind === 'served' && made.items.find(sale => sale.id === item.needs[0]).f.copy);
  assert.ok(Object.keys(account.f.look).every(key => wardrobe(made, culprit.body)[key] === account.f.look[key]));
  assert.match(trustOf(account, made).words, /second issue/);
  // The snapped card at the scene names the same pass.
  const card = made.items.find(item => item.kind === 'trace' && item.f.form === 'card');
  assert.equal(card.f.p, mark.pass);
  assert.deepEqual(layersOf(card), ['scene', 'pass']);
  assert.ok(T.routes[T.fraud.mark].includes('copied'));
  assert.ok(TRUST_RULES.some(rule => /ISSUE 2/.test(rule)));
  assert.ok(check(playerView(made), manifest).ok);
});

test('nobody copies their own pass: a second issue of the culprit\'s pass leaves the truth out', () => {
  const made = first('standard', candidate => !candidate.truth.fraud), view = playerView(made), culprit = made.truth.who[made.truth.culprit];
  const reader = manifest.places.find(place => place.kind === 'terminal').id;
  const forged = record('forged', 'ping', { p: culprit.pass, x: reader, t: 0, copy: true });
  const findings = possibleFindings({ ...view, items: [...view.items, forged] }, manifest).findings;
  assert.ok(!findings.some(finding => asCards(finding).pass === made.truth.finding.pass));
});

test('whoever did it was where the copy was read: a second issue read far away during the act leaves the truth out', () => {
  const made = first('standard', candidate => Boolean(candidate.truth.fraud)), view = playerView(made), T = made.truth;
  const far = manifest.places.map(place => place.id).sort((a, b) => station.walk(b, made.scene) - station.walk(a, made.scene))[0];
  const forged = record('forged', 'ping', { p: T.who[T.fraud.mark].pass, x: far, t: T.start, copy: true });
  const findings = possibleFindings({ ...view, items: [...view.items, forged] }, manifest).findings;
  assert.equal(findings.length, 0, 'nobody could have been at both');
  // Read as an ordinary pass record, the same line would have said nothing about the culprit.
  const honest = made.items.filter(item => item.f.copy).length;
  assert.ok(honest >= 1);
});

test('a case with a copied pass still holds when everything about the copy is missed but one record', () => {
  const made = first('hard', candidate => Boolean(candidate.truth.fraud)), view = playerView(made);
  for (const item of view.items.filter(other => other.f.copy || (other.kind === 'trace' && other.f.form === 'card'))) {
    const rest = possibleFindings(without(view, other => other === item), manifest).findings;
    assert.deepEqual(rest.map(asCards), [made.truth.finding]);
  }
});

test('what is watched at a reader is found by being there, and joins that pass to that body', () => {
  const made = first('easy', candidate => candidate.items.some(item => item.kind === 'watch') && candidate.items.some(item => item.kind === 'shy'));
  let state = initialState(made);
  const watch = made.items.find(item => item.kind === 'watch'), shy = made.items.find(item => item.kind === 'shy');
  assert.equal(watch.src, 'live');
  assert.ok(!availableAt(made, state, watch.at).includes(watch.id), 'a reader watch is not read off the reader');
  assert.deepEqual(liveAt(made, state, watch.at).find(entry => entry.id === watch.id), { id: watch.id, figure: made.bodies[watch.f.b], found: false });
  const lead = placeLeads(made, state).find(row => row.place === watch.at);
  assert.ok(lead.live >= 1);
  assert.ok(standing(made, state, manifest).unseen >= 2, 'the clerk counts what is not on paper');
  state = reduce(made, state, { type: 'discover', item: watch.id }).state;
  assert.equal(liveAt(made, state, watch.at).find(entry => entry.id === watch.id).found, true);
  // The watched party's pass and body are one person in the truth.
  const person = made.truth.who.find(who => who.body === watch.f.b);
  assert.equal(person.pass, watch.f.p);
  assert.deepEqual(layersOf(watch), ['pass', 'body']);
  // Going unread is a tell and not evidence: the case reads the same without it.
  assert.equal(trustOf(shy, made).level, 'none');
  assert.deepEqual(possibleFindings(without(playerView(made), item => item.kind === 'shy'), manifest).findings.map(asCards), [made.truth.finding]);
  assert.match(plain(made, station, shy.text), /No pass was read|printed nothing/);
});

test('a reader watch that joins the wrong pass to a body leaves the truth out', () => {
  const made = first('standard', candidate => candidate.items.some(item => item.kind === 'watch')), view = playerView(made);
  const watch = view.items.find(item => item.kind === 'watch'), culprit = made.truth.who[made.truth.culprit];
  const wrong = { ...view, items: view.items.map(item => item === watch ? { ...item, f: { ...item.f, b: culprit.body } } : item) };
  assert.ok(!possibleFindings(wrong, manifest).findings.some(finding => asCards(finding).pass === made.truth.finding.pass && asCards(finding).body === made.truth.finding.body));
});

test('a party whose account a keeper denies can be pressed, and only a record tells the two second accounts apart', () => {
  const made = first('standard', candidate => candidate.truth.liar >= 0), T = made.truth;
  const amends = made.items.filter(item => item.kind === 'amend');
  assert.equal(amends.length, 2, 'the one who did it and the innocent with an errand to hide');
  let state = initialState(made);
  for (const amend of amends) {
    const figure = made.bodies[amend.f.s], k = T.who.findIndex(person => person.body === amend.f.s);
    const [account, denial] = amend.needs.map(id => made.items.find(item => item.id === id));
    assert.deepEqual([account.kind, denial.kind], ['said', 'absent']);
    // Nothing to press them with until the account and the keeper's denial are both in hand.
    assert.ok(!availableTopics(made, state, figure).some(topic => topic.kind === 'press'));
    const withAccount = reduce(made, state, { type: 'ask', person: figure, topic: `${figure}/account` }).state;
    assert.ok(!availableTopics(made, withAccount, figure).some(topic => topic.kind === 'press'));
    const withDenial = reduce(made, withAccount, { type: 'ask', person: denial.who, topic: `${denial.who}/confirm/${account.id}` }).state;
    const press = availableTopics(made, withDenial, figure).find(topic => topic.kind === 'press');
    assert.deepEqual(press.items, [amend.id]);
    assert.equal(press.about, denial.id);
    const there = T.stays[k].some(stay => stay.x === amend.f.x && stay.from <= amend.f.t2 && stay.to >= amend.f.t1);
    assert.equal(there, k === T.liar, 'the innocent now tells the truth, and the one who did it does not');
    if (k === T.culprit) assert.equal(station.place(amend.f.x).staffed, false, 'nobody stands where the culprit now says they were');
    assert.equal(trustOf(amend, made).level, 'none');
    assert.match(plain(made, station, amend.text), /Then I have it wrong|The keeper may be right/);
  }
  // The second accounts are said, not shown: the case reads the same without them.
  assert.deepEqual(possibleFindings(without(playerView(made), item => item.kind === 'amend'), manifest).findings.map(asCards), [T.finding]);
});
