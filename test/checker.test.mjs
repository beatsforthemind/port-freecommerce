import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCase, check, possibleFindings, playerView, solve, stationOf } from '../src/case/index.js';
import { manifest, LEVELS, without } from './helpers.mjs';

const station = stationOf(manifest);
const truthOf = made => made.truth.finding;
const asCards = finding => ({ body: `b${finding.body}`, pass: `p${finding.pass}`, name: `n${finding.name}`, how: `how:${finding.how}`, tie: `tie:${finding.tie}` });
const cases = LEVELS.flatMap(level => [11, 12, 13].map(seed => generateCase(seed, manifest, { level })));

test('the checker is given only what the player can read', () => {
  const view = playerView(cases[0]);
  assert.equal(view.truth, undefined);
  assert.equal(view.meta, undefined);
  assert.ok(!JSON.stringify(view).includes('"culprit"'));
});

test('known-good cases pass, and the one Finding left is the truth', () => {
  for (const made of cases) {
    const verdict = check(playerView(made), manifest);
    assert.deepEqual(verdict.reasons, []);
    assert.ok(verdict.ok && verdict.unique && verdict.fileable);
    assert.deepEqual(asCards(verdict.finding), truthOf(made));
    assert.deepEqual(possibleFindings(playerView(made), manifest).findings.map(asCards), [truthOf(made)]);
  }
});

test('the planning solver and the checker agree', () => {
  for (const made of cases) {
    const looks = made.bodies.map(id => station.figure(id).wardrobe);
    const proof = solve({ parties: made.parties, scene: made.scene, span: made.span, minutes: made.minutes, looks }, made.items, station);
    assert.ok(proof.solved);
    assert.deepEqual(asCards(proof.finding), truthOf(made));
  }
});

test('a case with the joins between names and passes taken out is not unique', () => {
  for (const made of cases) {
    const verdict = check(without(playerView(made), item => item.kind === 'booking' || item.kind === 'tie' || item.kind === 'access'), manifest);
    assert.ok(!verdict.ok && !verdict.unique);
    assert.ok(verdict.count !== 1);
  }
});

test('a case with no record of what was done at the scene is not unique', () => {
  const made = cases.find(candidate => candidate.cards.filter(card => card.kind === 'how').length > 1);
  const verdict = check(without(playerView(made), item => item.kind === 'mark'), manifest);
  assert.ok(!verdict.ok && verdict.count > 1);
});

test('a case that turns on one record is reported as fragile', () => {
  for (const made of cases) {
    // With one of the two registers gone, the other is the only record of the tie.
    const verdict = check(without(playerView(made), item => item.kind === 'tie' && item.f.layer === 'p'), manifest);
    const other = made.items.find(item => item.kind === 'tie' && item.f.layer === 'n').id;
    assert.ok(!verdict.ok);
    assert.ok(verdict.fragile.includes(other));
  }
});

test('a record that contradicts the truth leaves the truth out', () => {
  for (const made of cases) {
    // The culprit's pass is "read" far from the scene in the middle of the act.
    const guilty = made.truth.who[made.truth.culprit];
    const far = manifest.places.map(place => place.id).sort((a, b) => station.walk(b, made.scene) - station.walk(a, made.scene))[0];
    const forged = { id: 'forged', kind: 'ping', brief: false, src: 'reader', at: far, who: null, needs: [], cards: [], f: { p: guilty.pass, x: far, t: made.truth.start }, text: ['forged'] };
    const view = playerView(made);
    const verdict = check({ ...view, items: [...view.items, forged] }, manifest);
    assert.ok(!verdict.finding || asCards(verdict.finding).pass !== truthOf(made).pass);
    assert.ok(!verdict.ok);
  }
});

test('a record that cannot be reached, or a card that cannot be collected, fails the case', () => {
  const made = cases[3], view = playerView(made);
  const orphan = view.items.map(item => item.kind === 'glimpse' ? { ...item, needs: ['nothing-gives-this'] } : item);
  const lost = check({ ...view, items: orphan }, manifest);
  assert.ok(!lost.ok && lost.unreachable.length === 1);
  const stripped = view.items.map(item => item.kind === 'tie' ? { ...item, cards: [] } : item);
  const unfiled = check({ ...view, items: stripped }, manifest);
  assert.ok(!unfiled.ok && !unfiled.fileable);
});

test('lies: the culprit and the innocent liar are caught, and the innocent is placed and cleared', () => {
  for (const made of cases.filter(candidate => candidate.truth.liar >= 0)) {
    const verdict = check(playerView(made), manifest), liar = made.truth.who[made.truth.liar].body, guilty = made.truth.who[made.truth.culprit].body;
    assert.deepEqual(verdict.liars.map(entry => entry.body).sort(), [liar, guilty].sort());
    const innocent = verdict.liars.find(entry => entry.body === liar);
    assert.ok(!innocent.guilty && innocent.placed && innocent.cleared);
    // Take away every record that shows where the liar really was: the checker must notice.
    const hidden = without(playerView(made), item => ['unit', 'seen', 'served'].includes(item.kind) && made.truth.about[item.id] === made.truth.liar);
    const blind = check(hidden, manifest, { removals: false });
    assert.ok(!blind.ok && !blind.liars.find(entry => entry.body === liar).placed);
  }
});

test('easy cases have no liar but the culprit', () => {
  for (const made of cases.filter(candidate => candidate.level === 'easy')) {
    assert.equal(made.truth.liar, -1);
    assert.equal(made.truth.lies.length, 1);
  }
});
