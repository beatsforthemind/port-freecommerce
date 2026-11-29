import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCase, caseText, check, playerView } from '../src/case/index.js';
import { PHRASES } from '../src/case/data/phrases.js';
import { manifest, LEVELS } from './helpers.mjs';

test('the same seed gives the same case, byte for byte', () => {
  for (const level of LEVELS) for (const seed of [0, 7, 'docket-19', 4096]) {
    assert.equal(caseText(generateCase(seed, manifest, { level })), caseText(generateCase(seed, manifest, { level })), `${level} ${seed}`);
  }
});

test('different seeds, levels and frames give different cases', () => {
  const texts = new Set();
  for (const level of LEVELS) for (let seed = 0; seed < 12; seed++) texts.add(caseText(generateCase(seed, manifest, { level })));
  assert.equal(texts.size, 36);
  for (const frame of ['theft', 'killing']) for (let seed = 0; seed < 6; seed++) {
    const made = generateCase(seed, manifest, { frame });
    assert.equal(made.frame, frame);
    assert.equal(made.hide === null, frame === 'theft', 'only a killing hides a figure');
  }
});

test('a wording change cannot change who did it', () => {
  // Every bank of phrases gains a variant, so every draw of wording differs; the facts must not.
  const facts = made => JSON.stringify({ ...made, title: null, items: made.items.map(item => ({ ...item, text: null })), cards: made.cards.map(card => ({ ...card, label: null })) });
  const before = [1, 2, 3, 4, 5, 6].map(seed => generateCase(seed, manifest, { level: 'standard' }));
  const banks = [PHRASES.claim.theft, PHRASES.claim.killing, ...Object.values(PHRASES).filter(Array.isArray)];
  for (const bank of banks) bank.push(`${bank[0]} `);
  try {
    const after = [1, 2, 3, 4, 5, 6].map(seed => generateCase(seed, manifest, { level: 'standard' }));
    assert.ok(before.some((made, i) => caseText(made) !== caseText(after[i])), 'the wording did change');
    before.forEach((made, i) => assert.equal(facts(made), facts(after[i])));
  } finally {
    for (const bank of banks) bank.pop();
  }
});

test('a case is plain data: ids, facts and text segments, no coordinates and no markup', () => {
  const places = new Set(manifest.places.map(place => place.id)), figures = new Set(manifest.figures.map(figure => figure.id));
  for (const level of LEVELS) {
    const made = generateCase(3, manifest, { level });
    assert.deepEqual(JSON.parse(JSON.stringify(made)), made);
    assert.ok(!/[<>]/.test(caseText(made)));
    for (const item of made.items) {
      if (item.at !== null) assert.ok(places.has(item.at), `${item.id} is found at a place`);
      if (item.f.x !== undefined) assert.ok(places.has(item.f.x), `${item.id} names a place by id`);
      if (item.who) assert.ok(figures.has(item.who), `${item.id} is said by a figure`);
      for (const part of item.text) assert.ok(typeof part === 'string' || Object.keys(part).some(key => ['place', 'time', 'pass', 'name', 'body', 'look', 'card'].includes(key)));
    }
  }
});

test('a party is watched at a reader only where their walk today passes one, and a case can be drawn without', () => {
  let watched = 0, unread = 0;
  for (let seed = 0; seed < 12; seed++) {
    const made = generateCase(seed, manifest, {});
    for (const item of made.items.filter(other => other.src === 'live')) {
      const figure = manifest.figures.find(other => other.id === made.bodies[item.f.b]);
      assert.ok(figure.readers.some(([place]) => place === item.at), 'the party walks past that reader today');
      const k = made.truth.who.findIndex(person => person.body === item.f.b);
      assert.equal(item.kind === 'shy', k === made.truth.culprit || k === made.truth.liar, 'only a party with something to hide goes unread');
      if (item.kind === 'watch') watched++; else unread++;
    }
    const paper = generateCase(seed, manifest, { reader: false });
    assert.ok(!paper.items.some(item => item.src === 'live'));
    assert.ok(check(playerView(paper), manifest).ok);
  }
  assert.ok(watched > 0 && unread > 0, 'some parties are read at a reader and some go unread');
});

test('generation is bounded: a station it cannot use is given up on, with the reason for every attempt', () => {
  // Nobody staffs anything, so there is nobody to give testimony and no case can be built.
  const empty = { ...manifest, places: manifest.places.map(place => ({ ...place, staffed: false })) };
  const trace = [];
  assert.throws(() => generateCase(1, empty, { trace, attempts: 5 }), /No fair case/);
  assert.deepEqual(trace, ['stops', 'stops', 'stops', 'stops', 'stops']);
});

test('an unknown level or frame is refused', () => {
  assert.throws(() => generateCase(1, manifest, { level: 'impossible' }));
  assert.throws(() => generateCase(1, manifest, { frame: 'arson' }));
});
