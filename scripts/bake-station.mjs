// Builds the real station in Node, behind a small stand-in for the browser, and writes the
// station manifest the case generator reads: named places, walking seconds between them, and
// the present-day figures with what each one wears.
//
//   node scripts/bake-station.mjs           write src/data/station-manifest.json
//   node scripts/bake-station.mjs --check   fail if the station has drifted from that file
//
// Nothing in src/ is modified. The station's own modules are imported and run as they are.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const src = name => new URL(`src/${name}`, root).href;
const manifestPath = fileURLToPath(new URL('src/data/station-manifest.json', root));
const CHECK = process.argv.includes('--check');

// ---------- a stand-in for the browser: enough for the builders to run, nothing is drawn ----------
function chameleon() {
  const proxy = new Proxy(function () {}, {
    get(_target, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === 'then') return undefined;
      if (key === 'width' || key === 'height') return 1024;
      if (key === 'data') return new Uint8ClampedArray(4 * 1024 * 1024);
      if (key === 'length') return 0;
      if (key === Symbol.iterator) return function* () {};
      return proxy;
    },
    set() { return true; },
    apply() { return proxy; },
    construct() { return proxy; },
  });
  return proxy;
}
function fakeCanvas() {
  const context = new Proxy({}, {
    get(_target, key) {
      if (key === 'measureText') return () => ({ width: 10 });
      if (key === 'getImageData' || key === 'createImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * (w || 1) * (h || 1)), width: w, height: h });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (key === 'canvas') return canvas;
      return () => {};
    },
    set() { return true; },
  });
  const canvas = { width: 1024, height: 1024, style: {}, getContext: () => context, addEventListener() {}, toDataURL: () => '' };
  return canvas;
}
globalThis.document = {
  createElement: () => fakeCanvas(), createElementNS: () => fakeCanvas(),
  querySelector: () => null, querySelectorAll: () => [],
  fonts: { load: async () => [], ready: Promise.resolve(), check: () => true },
  documentElement: { style: {} },
};
globalThis.window = globalThis;
globalThis.devicePixelRatio = 1;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });

// ---------- what the station does not export, declared once ----------
// The residents' walking pace in metres per second (population-timetable.js plays 0.86 at 1.5).
const PACE = 1.3;
const STEP = 1;
// The office that licenses the Examiner, by its name on Deck 01.
const CLAIMS_OFFICE = 'Contracts & Claims';

/**
 * What one figure wears, as the words a witness could use. This is the only place the bake
 * reads a wardrobe. The garments themselves are decided by the shared wardrobe module
 * (src/data/wardrobe.js), and each figure builder publishes the record it drew from, so the
 * signature is what the renderer shows and nothing is worked out twice.
 *
 * Skin tone is deliberately left out: nobody is described by it.
 */
function wardrobeSignature(wardrobe) {
  const words = wardrobe && wardrobe.words;
  if (!words || !words.cut || !words.colour || !words.head) throw new Error('A figure was published without a wardrobe the bake can read.');
  return { cut: words.cut, colour: words.colour, head: words.head, pack: Boolean(words.pack), armband: words.armband || 'none', apron: Boolean(words.apron) };
}

// ---------- build the station ----------
async function buildWorld() {
  const { createStation } = await import(src('world.js'));
  const { createDistricts } = await import(src('districts.js'));
  const { createNavigation, sectorAt } = await import(src('navigation.js'));
  const { ESCALATORS, ESCALATOR_SPEED } = await import(src('escalator-layout.js'));
  const { CONCOURSE_LEVELS, PUBLIC_LIFT_SHAFTS } = await import(src('concourse-levels.js'));
  const { createPopulation } = await import(src('population.js'));
  // The naming of places is shared with the running app: src/places.js.
  const { listPlaces, standPoint, READER_KINDS, READER_REACH_BAKED, READER_FLOOR } = await import(src('places.js'));
  const { POPULATION_TIMETABLE_SECONDS, CROWD_PACE } = await import(src('population-timetable.js'));
  const glow = chameleon(), signage = chameleon();
  const station = createStation({ glow, signage });
  const districts = createDistricts({ glow, signage });
  const colliders = [...station.colliders, ...districts.colliders];
  const districtSurfaces = districts.layouts.flatMap(layout => layout.surfaces.map(surface => ({ ...surface, sector: layout.id })));
  const navigation = createNavigation({ surfaces: [...station.surfaces, ...districtSurfaces], colliders });
  const journeyNavigation = createNavigation({ surfaces: [...(station.journeySurfaces || station.surfaces), ...districtSurfaces], colliders });
  const population = createPopulation({ districtLayouts: districts.layouts, promenadeRoutes: station.routes, navigation: journeyNavigation });
  const market = districts.layouts.find(layout => layout.id === 'market');
  for (const [what, list] of [['promenade keepers', station.keepers], ['Exchange stallkeepers', market && market.stallkeepers], ['resident wardrobes', population.wardrobes], ['commuter wardrobes', districts.commuterWardrobes]]) {
    if (!Array.isArray(list) || !list.length) throw new Error(`The station no longer publishes its ${what}.`);
  }
  return { station, districts, market, navigation, population, sectorAt, ESCALATORS, ESCALATOR_SPEED, CONCOURSE_LEVELS, PUBLIC_LIFT_SHAFTS, listPlaces, standPoint, READER_KINDS, READER_REACH_BAKED, READER_FLOOR, period: POPULATION_TIMETABLE_SECONDS / CROWD_PACE };
}

// ---------- walking times: a flood over the walkable floors ----------
// Cells are one metre apart. A step is taken only where the station's own navigation lets a
// body stand at the midpoint and at the far end, so walls, rails and counters are respected.
// Escalators and the two lifts are not floors; they join the grid as timed one-way links.
function walkingSeconds(w, places) {
  const nav = w.navigation;
  const ids = new Map(), cells = [];
  const key = (x, z, h) => `${x},${z},${Math.round(h)}`;
  const cell = (x, z, h) => {
    const k = key(x, z, h);
    let id = ids.get(k);
    if (id === undefined) { id = cells.length; ids.set(k, id); cells.push({ x, z, h, edges: null }); }
    return id;
  };
  function snap(point) {
    for (let r = 0; r <= 5; r += .5) for (let i = 0; i < (r ? 16 : 1); i++) {
      const x = Math.round((point.x + Math.cos(i * Math.PI / 8) * r) / STEP) * STEP, z = Math.round((point.z + Math.sin(i * Math.PI / 8) * r) / STEP) * STEP;
      const h = nav.heightAt(x, z, point.y);
      if (Number.isFinite(h) && Math.abs(h - point.y) < .6 && nav.canWalk(x, z, h)) return cell(x, z, h);
    }
    return -1;
  }
  const links = new Map();
  const link = (from, to, seconds, what) => {
    const a = snap(from), b = snap(to);
    if (a < 0 || b < 0) throw new Error(`${what} does not meet a walkable floor.`);
    if (!links.has(a)) links.set(a, []);
    links.get(a).push([b, seconds * PACE]);
  };
  for (const e of w.ESCALATORS) {
    const seconds = Math.hypot(e.topZ - e.bottomZ, e.topHeight - e.bottomHeight) / w.ESCALATOR_SPEED;
    const bottom = { x: e.x, z: e.bottomZ + (e.bottomZ > e.topZ ? 1.5 : -1.5), y: e.bottomHeight }, top = { x: e.x, z: e.topZ + (e.bottomZ > e.topZ ? -1.5 : 1.5), y: e.topHeight };
    if (e.direction > 0) link(bottom, top, seconds, e.name); else link(top, bottom, seconds, e.name);
  }
  for (const shaft of w.PUBLIC_LIFT_SHAFTS) for (const a of w.CONCOURSE_LEVELS) for (const b of w.CONCOURSE_LEVELS) if (a !== b) {
    const door = { x: shaft.entranceX - shaft.side * 1.2, z: shaft.z };
    // Doors, the ride at the car's speed, and a wait for it to come.
    link({ ...door, y: a.height }, { ...door, y: b.height }, Math.max(1.8, Math.abs(a.height - b.height) * .6) + 4 * .65 + 6, shaft.name);
  }
  const anchors = places.map(place => {
    const id = snap(place);
    if (id < 0) throw new Error(`${place.name} does not stand on a walkable floor.`);
    return id;
  });
  function edgesOf(id) {
    const { x, z, h } = cells[id], edges = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const mx = x + dx * STEP / 2, mz = z + dz * STEP / 2, mh = nav.heightAt(mx, mz, h);
      if (!Number.isFinite(mh) || Math.abs(mh - h) > .32 || !nav.canWalk(mx, mz, mh)) continue;
      const nx = x + dx * STEP, nz = z + dz * STEP, nh = nav.heightAt(nx, nz, mh);
      if (!Number.isFinite(nh) || Math.abs(nh - mh) > .32 || !nav.canWalk(nx, nz, nh)) continue;
      edges.push([cell(nx, nz, nh), Math.hypot(dx, dz) * STEP]);
    }
    for (const jump of links.get(id) || []) edges.push(jump);
    return edges;
  }
  // The shortest way from one cell to every other, with a binary heap.
  function flood(start) {
    const dist = new Map([[start, 0]]), heap = [[0, start]];
    const push = item => { let i = heap.push(item) - 1; while (i > 0) { const up = i - 1 >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
    const pop = () => {
      const first = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
      }
      return first;
    };
    while (heap.length) {
      const [d, id] = pop();
      if (d > dist.get(id)) continue;
      const node = cells[id];
      for (const [next, cost] of node.edges || (node.edges = edgesOf(id))) {
        const nd = d + cost;
        if (nd < (dist.get(next) ?? Infinity)) { dist.set(next, nd); push([nd, next]); }
      }
    }
    return dist;
  }
  const seconds = [];
  for (let i = 0; i < places.length; i++) {
    const dist = flood(anchors[i]);
    seconds.push(places.map((other, j) => {
      const d = dist.get(anchors[j]);
      if (d === undefined) throw new Error(`No public way from ${places[i].name} to ${other.name}.`);
      return i === j ? 0 : Math.max(1, Math.round(d / PACE));
    }));
  }
  return { seconds, cells: cells.length };
}

// ---------- today's walks: which pass readers each figure comes within reach of ----------
// The crowd repeats one timetable. Every walking figure is followed through one whole turn of
// it, by the same look-ahead the game uses, and each reader they pass is listed with the
// longest a visitor standing there could wait for them, in seconds.
function readersPassed(w, places) {
  const readers = places.filter(place => w.READER_KINDS.includes(place.kind)).map(place => ({ id: place.id, stand: w.standPoint(place, w) }));
  const STEP_SECONDS = .25, steps = Math.round(w.period / STEP_SECONDS), at = { x: 0, y: 0, z: 0 };
  return id => {
    const ahead = id.startsWith('resident-') ? w.population.locateAhead : w.districts.locateCommuterAhead;
    const passes = readers.map(() => []);
    for (let step = 0; step < steps; step++) {
      if (!ahead(id, step * STEP_SECONDS, at)) throw new Error(`The station cannot say where ${id} will be.`);
      readers.forEach((reader, r) => {
        if (Math.abs(at.y - reader.stand.y) > w.READER_FLOOR || Math.hypot(at.x - reader.stand.x, at.z - reader.stand.z) > w.READER_REACH_BAKED) return;
        const list = passes[r], last = list[list.length - 1];
        if (last && step - last[1] <= 1) last[1] = step; else list.push([step, step]);
      });
    }
    const listed = [];
    readers.forEach((reader, r) => {
      const list = passes[r];
      if (!list.length) return;
      // The longest gap between two passes, counting the one that runs round the end of the timetable.
      let wait = list[0][0] + steps - list[list.length - 1][1];
      for (let i = 1; i < list.length; i++) wait = Math.max(wait, list[i][0] - list[i - 1][1]);
      listed.push([reader.id, Math.ceil(wait * STEP_SECONDS)]);
    });
    return listed.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  };
}

function listFigures(w, places) {
  const figures = [], stats = w.population.stats, passed = readersPassed(w, places);
  const snapshot = w.population.behaviorSnapshot, residents = snapshot.length - stats.serviceUnits;
  const add = (id, group, place, wardrobe) => {
    if (figures.some(figure => figure.id === id)) throw new Error(`Two figures share the id ${id}`);
    figures.push({ id, group, place, wardrobe: wardrobeSignature(wardrobe), ...(place ? {} : { readers: passed(id) }) });
  };
  for (const { id, wardrobe } of w.population.wardrobes) add(id, 'resident', null, wardrobe);
  for (const { id, wardrobe } of w.districts.commuterWardrobes) add(id, 'commuter', null, wardrobe);
  for (const keeper of w.station.keepers) add(`keeper-${keeper.id}`, 'keeper', keeper.id, keeper.wardrobe);
  for (const keeper of w.market.stallkeepers) add(`keeper-${keeper.id}`, 'stallkeeper', keeper.id, keeper.wardrobe);
  // The builders publish a few counts. They must agree with what the signatures say.
  const count = (group, test = () => true) => figures.filter(figure => figure.group === group && test(figure.wardrobe)).length;
  const expect = (what, got, want) => { if (got !== want) throw new Error(`${what}: the bake says ${got}, the station says ${want}.`); };
  expect('Residents', count('resident'), residents);
  expect('Residents carrying a pack', count('resident', wardrobe => wardrobe.pack), stats.travelPacks);
  expect('Commuters', count('commuter'), w.districts.behaviorSnapshot.length);
  expect('Commuters carrying a pack', count('commuter', wardrobe => wardrobe.pack), w.districts.group.userData.commuters.travelPacks);
  expect('Shopkeepers', count('keeper'), w.station.promenadeStats.keepers + w.station.stats.deckKeepers.keepers);
  expect('Exchange stallkeepers', count('stallkeeper'), w.market.stats.stallkeepers);
  const units = snapshot.slice(residents).map(actor => ({ id: actor.journeyId || actor.id, role: actor.role }));
  return { figures, units };
}

function stationName() {
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const title = /<title>([^<]+)<\/title>/.exec(html);
  if (!title) throw new Error('index.html has no title to take the station name from.');
  return title[1].split(/\s[—–-]\s/)[0].trim();
}

const started = performance.now();
const world = await buildWorld();
const built = performance.now();
const located = world.listPlaces(world);
const { seconds, cells } = walkingSeconds(world, located);
const { figures, units } = listFigures(world, located);
const claims = located.find(place => place.name === CLAIMS_OFFICE);
if (!claims) throw new Error(`The station no longer has a ${CLAIMS_OFFICE} office.`);
const manifest = {
  version: 2,
  station: { name: stationName(), claimsOffice: claims.id },
  pace: PACE,
  places: located.map(({ id, name, sector, deck, kind, trade, hours, staffed }) => ({ id, name, sector, deck, kind, trade, hours, staffed })),
  seconds,
  figures,
  units,
};
// One place, one figure and one row of seconds to a line: a change shows up as a readable diff.
const lines = list => `[\n${list.map(item => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`;
const text = `{\n  "version": ${manifest.version},\n  "station": ${JSON.stringify(manifest.station)},\n  "pace": ${manifest.pace},\n  "places": ${lines(manifest.places)},\n  "seconds": ${lines(manifest.seconds)},\n  "figures": ${lines(manifest.figures)},\n  "units": ${lines(manifest.units)}\n}\n`;
if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(manifest)) throw new Error('The manifest does not survive being written and read back.');

const flat = seconds.flat().filter(value => value > 0);
const summary = `${manifest.places.length} places (${manifest.places.filter(place => place.staffed).length} staffed), ${figures.length} figures (${figures.filter(figure => figure.readers && figure.readers.length).length} pass a reader), ${units.length} service units; walking ${Math.min(...flat)} to ${Math.max(...flat)} s over ${cells} cells; station built in ${Math.round(built - started)} ms, baked in ${Math.round(performance.now() - built)} ms`;
if (CHECK) {
  let committed = '';
  try { committed = readFileSync(manifestPath, 'utf8'); } catch { /* reported below */ }
  if (committed === text) console.log(`Station manifest is current: ${summary}.`);
  else {
    console.error(`The station has drifted from src/data/station-manifest.json. Run "node scripts/bake-station.mjs" and review the change.`);
    const before = committed.split('\n'), after = text.split('\n');
    let shown = 0;
    for (let i = 0; i < Math.max(before.length, after.length) && shown < 12; i++) if (before[i] !== after[i]) {
      console.error(`  line ${i + 1}\n    committed: ${(before[i] ?? '(none)').slice(0, 160)}\n    station:   ${(after[i] ?? '(none)').slice(0, 160)}`);
      shown++;
    }
    process.exitCode = 1;
  }
} else {
  writeFileSync(manifestPath, text);
  console.log(`Wrote src/data/station-manifest.json: ${summary}.`);
}
