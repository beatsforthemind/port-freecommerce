import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCase, check, playerView, stationOf, LOOK_KEYS } from '../src/case/index.js';
import { audit, lint, paperwork } from '../scripts/case-audit.mjs';
import { manifest, LEVELS } from './helpers.mjs';

const station = stationOf(manifest);

test('the manifest names every place, with a trade, hours and whether anyone staffs it', () => {
  const ids = new Set(manifest.places.map(place => place.id));
  assert.equal(ids.size, manifest.places.length);
  assert.ok(manifest.places.length >= 80);
  assert.ok(typeof manifest.station.name === 'string' && manifest.station.name.length > 3);
  assert.ok(ids.has(manifest.station.claimsOffice));
  for (const place of manifest.places) {
    assert.ok(place.name && place.sector && Number.isInteger(place.deck) && place.kind);
    assert.ok(place.hours === null || place.hours === 'always' || (Array.isArray(place.hours) && place.hours.every(Number.isInteger)));
    assert.equal(typeof place.staffed, 'boolean');
    assert.equal(place.x, undefined, 'no coordinates leave the bake');
  }
});

test('walking times are whole seconds between every pair of places, one to five minutes at most', () => {
  const n = manifest.places.length;
  assert.equal(manifest.seconds.length, n);
  manifest.seconds.forEach((row, i) => {
    assert.equal(row.length, n);
    row.forEach((seconds, j) => assert.ok(Number.isInteger(seconds) && (i === j ? seconds === 0 : seconds >= 1)));
  });
  let longest = 0;
  for (const a of manifest.places) for (const b of manifest.places) longest = Math.max(longest, station.walk(a.id, b.id));
  assert.ok(longest >= 3 && longest <= 5);
  assert.equal(station.walk(manifest.places[0].id, manifest.places[0].id), 0);
});

test('testimony is placed by the staffed flag: every staffed place has a figure, and no other does', () => {
  const staffed = manifest.places.filter(place => place.staffed);
  assert.ok(staffed.length >= 20);
  for (const place of manifest.places) assert.equal(Boolean(station.keeperOf(place.id)), place.staffed, place.name);
  for (const figure of manifest.figures) {
    for (const key of LOOK_KEYS) assert.ok(figure.wardrobe[key] !== undefined && figure.wardrobe[key] !== null, `${figure.id} ${key}`);
    assert.equal(figure.wardrobe.skin, undefined, 'nobody is described by skin');
  }
  assert.ok(manifest.figures.filter(figure => figure.group === 'resident' || figure.group === 'commuter').length >= 90);
});

test('opening hours are read from the manifest, across midnight too', () => {
  const posted = manifest.places.find(place => Array.isArray(place.hours) && place.hours[0] < place.hours[1]);
  assert.ok(station.openAt(posted.id, posted.hours[0]) && !station.openAt(posted.id, posted.hours[1]) && !station.openAt(posted.id, posted.hours[0] - 1));
  const late = manifest.places.find(place => Array.isArray(place.hours) && place.hours[0] > place.hours[1]);
  assert.ok(station.openAt(late.id, 0) && station.openAt(late.id, late.hours[0]) && !station.openAt(late.id, late.hours[1]));
  assert.ok(station.openAt(manifest.places.find(place => place.hours === null).id, 200));
});

test('every case is true to its own truth, to the station and to its wording, and passes the checker', () => {
  const started = performance.now();
  let made = 0;
  for (const level of LEVELS) for (let seed = 100; seed < 160; seed++) {
    const trace = [], drawn = generateCase(seed, manifest, { level, trace });
    assert.deepEqual(audit(drawn, manifest), [], `${level} ${seed}`);
    assert.deepEqual(lint(drawn, manifest), [], `${level} ${seed}`);
    assert.deepEqual(check(playerView(drawn), manifest).reasons, [], `${level} ${seed}`);
    assert.equal(paperwork(drawn).length, drawn.parties);
    assert.ok(drawn.meta.attempt < 12);
    made++;
  }
  // Generous: the budget is 150 ms a case, and each case here is also audited and checked again.
  assert.ok((performance.now() - started) / made < 150, 'generation is within its budget');
});

test('a keeper speaks only where the station has a keeper to speak', () => {
  for (const level of LEVELS) for (let seed = 200; seed < 215; seed++) {
    const made = generateCase(seed, manifest, { level });
    for (const item of made.items) if (item.src === 'keeper') {
      assert.ok(station.place(item.at).staffed);
      assert.equal(item.who, station.keeperOf(item.at));
    }
  }
  // Staff a shop that has nobody today, and take the staff from everywhere that has: testimony follows the flag.
  const moved = { ...manifest, places: manifest.places.map(place => ({ ...place, staffed: place.kind === 'shop' && place.deck === 1 })), figures: manifest.figures.filter(figure => !figure.place).concat(manifest.places.filter(place => place.kind === 'shop' && place.deck === 1).map((place, i) => ({ ...manifest.figures.find(figure => figure.place), id: `keeper-${place.id}`, place: place.id, wardrobe: manifest.figures[i].wardrobe }))) };
  const elsewhere = stationOf(moved);
  for (let seed = 0; seed < 8; seed++) {
    const made = generateCase(seed, moved, {});
    const keepers = made.items.filter(item => item.src === 'keeper');
    assert.ok(keepers.length > 0);
    for (const item of keepers) assert.ok(elsewhere.place(item.at).deck === 1 && elsewhere.place(item.at).staffed);
  }
});
