// Generates n cases per level and runs every check on each one.
//
//   node scripts/verify-cases.mjs [n] [levels]     n defaults to 500; levels to easy,standard,hard
//
// It exits with an error if any case fails a hard check: not generated, not repeatable, not
// passed by the checker, at odds with its own truth or with the station, or badly worded.
// The statistical checks (one shape dominating, guilt following list position or paperwork)
// fail the run when they pass the limits written beside them.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { generateCase, check, solve, playerView, caseText, stationOf, save, load, LEVELS } from '../src/case/index.js';
import { audit, lint, paperwork } from './case-audit.mjs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('src/data/station-manifest.json', root), 'utf8'));
const station = stationOf(manifest);
const placeIndex = new Map(manifest.places.map((place, i) => [place.id, i]));
const secondsBetween = (from, to) => manifest.seconds[placeIndex.get(from)][placeIndex.get(to)];
// The visitor walks at 3.6 m/s (src/gait.js); the manifest's seconds are at the residents' pace.
const VISITOR_PACE = 3.6;
const COUNT = Number(process.argv[2] || 500);
const levels = (process.argv[3] || 'easy,standard,hard').split(',');
// A generation budget in milliseconds, and how much of the run one deduction shape may take.
const BUDGET_MS = 150, SHAPE_SHARE = .2;
// Chi-square limits at one in a thousand, by degrees of freedom.
const CHI = { 3: 16.27, 4: 18.47, 5: 20.52, 6: 22.46, 7: 24.32 };

let failed = false;
const fail = text => { failed = true; console.log(`  FAIL  ${text}`); };
const pct = (part, whole) => `${(100 * part / whole).toFixed(1)}%`;

for (const levelId of levels) {
  const level = LEVELS[levelId], N = level.parties;
  const tally = { made: 0, attempts: 0, worst: 0, repeat: 0, checked: 0, solved: 0, clean: 0, worded: 0, restored: 0, records: 0, sites: 0, trimmed: 0, blurred: 0, liars: 0, worlds: 0, described: 0, partial: 0, tour: 0 };
  const times = [], checkTimes = [], examples = [], reasons = {}, shapes = new Map(), frames = {}, scenes = {}, hows = {};
  const position = { body: new Array(N).fill(0), pass: new Array(N).fill(0), name: new Array(N).fill(0) };
  const paper = { most: 0, least: 0, rank: 0 }, routes = {};
  for (let seed = 0; seed < COUNT; seed++) {
    const trace = [];
    let made = null;
    const t0 = performance.now();
    try { made = generateCase(seed, manifest, { level: levelId, trace }); } catch (error) { examples.push(`seed ${seed}: ${error.message}`); }
    times.push(performance.now() - t0);
    for (const reason of trace) { const key = reason.replace(/: e\d.*$/, ''); reasons[key] = (reasons[key] || 0) + 1; }
    if (!made) continue;
    tally.made++; tally.attempts += made.meta.attempt + 1; tally.worst = Math.max(tally.worst, made.meta.attempt + 1);
    // The same seed gives the same bytes.
    if (caseText(generateCase(seed, manifest, { level: levelId })) === caseText(made)) tally.repeat++; else examples.push(`seed ${seed}: differs on a second run`);
    // The checker, from the player's side, and its answer against the truth.
    const view = playerView(made), c0 = performance.now(), verdict = check(view, manifest);
    checkTimes.push(performance.now() - c0); tally.worlds += verdict.worlds;
    const f = verdict.finding, T = made.truth.finding;
    const right = f && `b${f.body}` === T.body && `p${f.pass}` === T.pass && `n${f.name}` === T.name && `how:${f.how}` === T.how && `tie:${f.tie}` === T.tie;
    if (verdict.ok && right) tally.checked++; else examples.push(`seed ${seed}: checker: ${verdict.reasons.join('; ') || 'a different Finding from the truth'}`);
    // Lies: the culprit and the innocent liar, and nobody else, are caught; the innocent is placed and cleared.
    const caught = verdict.liars.map(liar => liar.body).sort().join(), told = [...new Set(made.truth.lies.map(lie => lie.body))].sort().join();
    if (caught === told && verdict.liars.every(liar => liar.placed && liar.cleared)) tally.liars++; else examples.push(`seed ${seed}: lies caught ${caught}, told ${told}`);
    // The planning solver proves it too.
    const looks = made.bodies.map(id => station.figure(id).wardrobe);
    const proof = solve({ parties: N, scene: made.scene, span: made.span, minutes: made.minutes, looks }, made.items, station);
    if (proof.solved) tally.solved++; else examples.push(`seed ${seed}: the solver cannot prove it`);
    // The truth, the station and the wording.
    const problems = audit(made, manifest), faults = lint(made, manifest);
    if (!problems.length) tally.clean++; else examples.push(`seed ${seed}: ${problems[0]}`);
    if (!faults.length) tally.worded++; else examples.push(`seed ${seed}: ${faults[0]}`);
    // A save is ids only and restores to the same case.
    const restored = load(JSON.parse(JSON.stringify(save(made, { found: made.items.map(item => item.id), asked: [], links: [], filings: [] }))), manifest);
    if (caseText(restored.made) === caseText(made) && restored.state.found.length === made.items.length) tally.restored++; else examples.push(`seed ${seed}: a save does not restore`);

    for (const item of made.items) if (['served', 'seen', 'unit', 'told', 'glimpse'].includes(item.kind)) {
      tally.described++;
      if (looks.filter(wardrobe => Object.keys(item.f.look).every(key => wardrobe[key] === item.f.look[key])).length > 1) tally.partial++;
    }
    tally.records += made.items.length; tally.trimmed += made.meta.trimmed; tally.blurred += made.meta.blurred;
    const sites = [...new Set(made.items.map(item => item.at).filter(Boolean))];
    tally.sites += sites.length;
    // A nearest-first round of every place that holds a record, starting from the claims office.
    const todo = sites.filter(id => id !== manifest.station.claimsOffice);
    for (let here = manifest.station.claimsOffice; todo.length;) {
      todo.sort((a, b) => secondsBetween(here, a) - secondsBetween(here, b));
      tally.tour += secondsBetween(here, todo[0]);
      here = todo.shift();
    }
    shapes.set(made.meta.shape, (shapes.get(made.meta.shape) || 0) + 1);
    frames[made.frame] = (frames[made.frame] || 0) + 1; scenes[made.sceneKind] = (scenes[made.sceneKind] || 0) + 1; hows[T.how] = (hows[T.how] || 0) + 1;
    const guilty = made.truth.who[made.truth.culprit];
    position.body[guilty.body]++; position.pass[guilty.pass]++; position.name[guilty.name]++;
    const counts = paperwork(made), mine = counts[made.truth.culprit], top = Math.max(...counts), low = Math.min(...counts);
    if (mine === top && counts.filter(count => count === top).length === 1) paper.most++;
    if (mine === low && counts.filter(count => count === low).length === 1) paper.least++;
    paper.rank += counts.filter(count => count < mine).length + (counts.filter(count => count === mine).length - 1) / 2;
    made.truth.routes.forEach((list, k) => { if (k !== made.truth.culprit) for (const route of list) routes[route] = (routes[route] || 0) + 1; });
  }

  const made = tally.made, sorted = [...times].sort((a, b) => a - b), mean = list => list.reduce((sum, value) => sum + value, 0) / (list.length || 1);
  console.log(`\n${levelId.toUpperCase()}  ${N} parties, ${level.liars} innocent liar${level.liars === 1 ? '' : 's'}, ${COUNT} seeds`);
  console.log(`  generated ${made}/${COUNT}; attempts mean ${(tally.attempts / made).toFixed(2)}, worst ${tally.worst}; rejected attempts ${JSON.stringify(reasons)}`);
  console.log(`  time per case: mean ${mean(times).toFixed(1)} ms, median ${sorted[sorted.length >> 1].toFixed(1)}, p99 ${sorted[Math.floor(sorted.length * .99)].toFixed(1)}, worst ${sorted.at(-1).toFixed(1)}; checker alone mean ${mean(checkTimes).toFixed(1)} ms over ${(tally.worlds / made).toFixed(1)} worlds`);
  console.log(`  same bytes twice ${tally.repeat}/${made}; checker passes and agrees with the truth ${tally.checked}/${made}; solver proves ${tally.solved}/${made}`);
  console.log(`  true to its own truth and to the station ${tally.clean}/${made}; wording clean ${tally.worded}/${made}; lies caught, placed and cleared ${tally.liars}/${made}; save restores ${tally.restored}/${made}`);
  console.log(`  a round of every place that holds a record: mean ${(tally.tour / made * manifest.pace / VISITOR_PACE / 60).toFixed(1)} minutes of walking at the visitor's pace`);
  console.log(`  records mean ${(tally.records / made).toFixed(1)} at ${(tally.sites / made).toFixed(1)} places; withdrawn ${(tally.trimmed / made).toFixed(1)}, blurred ${(tally.blurred / made).toFixed(1)} per case`);
  console.log(`  descriptions ${(tally.described / made).toFixed(1)} per case, of which ${(tally.partial / made).toFixed(1)} fit more than one party`);
  console.log(`  frames ${JSON.stringify(frames)}; scenes ${JSON.stringify(scenes)}; means ${Object.keys(hows).length} kinds`);
  console.log(`  how innocents are planned out ${JSON.stringify(routes)}`);
  const share = Math.max(...shapes.values()) / made;
  console.log(`  deduction shapes ${shapes.size}; the commonest covers ${pct(Math.max(...shapes.values()), made)} (limit ${SHAPE_SHARE * 100}%)`);
  for (const [layer, slots] of Object.entries(position)) {
    const chi = slots.reduce((sum, count) => sum + (count - made / N) ** 2 / (made / N), 0);
    console.log(`  culprit's place in the ${layer} list ${JSON.stringify(slots)}  chi-square ${chi.toFixed(1)} (limit ${CHI[N - 1]})`);
    if (chi > CHI[N - 1]) fail(`guilt follows position in the ${layer} list`);
  }
  // Even odds for "the one with the most" or "the fewest" would be 1 in N. A player's rule of thumb must not beat that by half.
  console.log(`  culprit has uniquely the most paperwork in ${pct(paper.most, made)}, uniquely the least in ${pct(paper.least, made)} (even odds ${pct(1, N)}, limit ${pct(1.5, N)}); mean rank ${(paper.rank / made).toFixed(2)} of 0 to ${N - 1}`);
  if (paper.most / made > 1.5 / N) fail('the party with the most paperwork is too often guilty');
  if (paper.least / made > 1.5 / N) fail('the party with the least paperwork is too often guilty');
  if (made !== COUNT) fail(`${COUNT - made} seeds produced no case`);
  for (const [what, count] of [['repeatable', tally.repeat], ['passed by the checker', tally.checked], ['proved by the solver', tally.solved], ['true to the station', tally.clean], ['cleanly worded', tally.worded], ['right about lies', tally.liars], ['restored from a save', tally.restored]]) if (count !== made) fail(`${made - count} cases not ${what}`);
  if (share > SHAPE_SHARE) fail('one deduction shape dominates');
  if (mean(times) > BUDGET_MS) fail(`mean generation time is over ${BUDGET_MS} ms`);
  if (Object.keys(frames).length < 2) fail('only one frame was generated');
  for (const example of examples.slice(0, 8)) console.log(`    ${example}`);
}

// The size of the core and its text, as a browser would fetch it.
const files = [...readdirSync(new URL('src/case/', root)).filter(name => name.endsWith('.js')).map(name => `src/case/${name}`), ...readdirSync(new URL('src/case/data/', root)).map(name => `src/case/data/${name}`)];
const source = files.map(name => readFileSync(new URL(name, root)));
const raw = source.reduce((sum, buffer) => sum + buffer.length, 0), zipped = gzipSync(Buffer.concat(source)).length;
const manifestBytes = readFileSync(new URL('src/data/station-manifest.json', root));
console.log(`\nsrc/case: ${files.length} files, ${(raw / 1024).toFixed(1)} kB as written, ${(zipped / 1024).toFixed(1)} kB gzipped (unminified); station manifest ${(manifestBytes.length / 1024).toFixed(1)} kB, ${(gzipSync(manifestBytes).length / 1024).toFixed(1)} kB gzipped`);
console.log(failed ? '\nverify-cases: FAILED' : '\nverify-cases: all checks passed');
process.exitCode = failed ? 1 : 0;
