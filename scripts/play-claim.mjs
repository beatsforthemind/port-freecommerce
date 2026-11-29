// Plays a whole claim in a real browser, the way a thorough player would, and fails loudly if
// any step of the game does not work: opting in, taking a claim, reading every record where
// the port keeps it, looking at every marker at the scene, waiting at every reader a party
// walks past, asking every question, joining cards, filing, and the verdict.
//
//   node scripts/play-claim.mjs [--url http://127.0.0.1:5173/] [--phone] [--landscape]
//                               [--level easy|standard|hard] [--seed N] [--shots DIR] [--wrong]
//
// It needs the dev server (npm run dev) and Playwright, which is not a dependency of the
// project: set PLAYWRIGHT to the folder of an installed copy (…/node_modules/playwright), or
// install it anywhere Node can resolve it. The truth of the case is read from the page's own
// modules only to file the right Finding at the end; everything before that goes through the
// interface. It imports no module of the page: the dev server may serve the entry script under a
// versioned address, and importing it again would build a second station.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = name => args.includes(`--${name}`);
const option = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const url = option('url', 'http://127.0.0.1:5173/');
const level = option('level', 'easy'), seed = Number(option('seed', '7'));
const shots = option('shots', null);
const phone = flag('phone'), landscape = flag('landscape');

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT || 'playwright')); }
catch { console.error('Playwright was not found. Set PLAYWRIGHT=/path/to/node_modules/playwright.'); process.exit(2); }

const log = (...words) => console.log(...words);
const fail = message => { throw new Error(message); };
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const viewport = phone ? (landscape ? { width: 844, height: 390 } : { width: 390, height: 844 }) : { width: 1440, height: 900 };
const context = await browser.newContext({ viewport, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
const page = await context.newPage();
const problems = [];
page.on('pageerror', error => problems.push(`page error: ${error.message}`));
page.on('console', message => { if (message.type() === 'error') problems.push(`console: ${message.text()}`); });
let shot = 0;
const snap = async name => { if (shots) await page.screenshot({ path: path.join(shots, `${String(++shot).padStart(2, '0')}-${name}.png`) }); };
const press = async selector => { if (phone) await page.tap(selector); else await page.click(selector); };
const examiner = () => page.evaluate(() => window.stationExperience.examiner?.state || null);

try {
  await page.goto(`${url}?claim=${seed}&level=${level}`);
  await page.waitForFunction(() => window.stationExperience?.state.ready, null, { timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector('#claim-button').disabled);
  const label = await page.textContent('#claim-label');
  if (!/LINKED CLAIM/.test(label)) fail(`The claim button should offer the linked claim, and says "${label}".`);
  await snap('arrival');

  // Opting in: the second button on the title view stands the visitor at the claims office.
  await press('#claim-button');
  await page.waitForSelector('.xr-desk[open]', { timeout: 30000 });
  await snap('desk');
  await press('.xr-desk .xr-offer-primary');
  await page.waitForSelector('.xr-casebook[open]');
  let state = await examiner();
  if (!state?.open || state.seed !== seed || state.level !== level) fail(`The linked claim did not open: ${JSON.stringify(state)}`);
  log(`Opened ${state.title} (${state.level}, ${state.frame}); ${state.found} of ${state.total} records in the docket.`);
  if (!/claim=/.test(page.url())) fail('The page address does not carry the claim.');
  await snap('casebook-claim');
  for (const tab of ['records', 'parties', 'finding', 'leads']) { await press(`.xr-tab[data-tab="${tab}"]`); await snap(`casebook-${tab}`); }

  // Where to stand at each place, from the station's own bridge.
  const plan = await page.evaluate(() => window.stationExperience.located.map(place => ({ id: place.id, name: place.name, stand: place.stand })));
  const stand = new Map(plan.map(place => [place.id, place]));
  const closeDialogs = async () => { for (let i = 0; i < 4 && await page.$('dialog[open]'); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); } };
  const interact = async () => { if (phone) await page.tap('#touch-interact'); else await page.keyboard.press('KeyE'); };
  const goTo = async (point) => page.evaluate(({ x, y, z, yaw }) => window.stationExperience.moveTo([x, y + 1.75, z], yaw), point);
  const hint = () => page.evaluate(() => document.querySelector('#interaction-hint').hidden ? '' : document.querySelector('#interaction-label').textContent);
  await closeDialogs();

  // Walk the claim until nothing is left to read or ask.
  const pending = () => page.evaluate(() => window.stationExperience.examiner.pending);

  let rounds = 0, read = 0, asked = 0, hinted = 0, looked = 0, watched = 0, waited = 0;
  for (; rounds < 8; rounds++) {
    const todo = await pending();
    if (!todo.places.length && !todo.keepers.length && !todo.parties.length && !todo.markers.length && !todo.readers.length) break;
    // What lies at the scene: walk up to each marker and look.
    const scene = (await examiner()).scene;
    for (const marker of todo.markers) {
      const from = stand.get(scene).stand, dx = from.x - marker.x, dz = from.z - marker.z, away = Math.hypot(dx, dz) || 1;
      const at = { x: marker.x + dx / away * .7, y: marker.y, z: marker.z + dz / away * .7, yaw: Math.atan2(dx, dz) };
      await goTo(at);
      await page.waitForTimeout(250);
      let words = await hint();
      for (const turn of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
        if (!/party/i.test(words)) break;
        await goTo({ ...at, yaw: at.yaw + turn });
        await page.waitForTimeout(250);
        words = await hint();
      }
      if (!new RegExp(`Marker ${marker.number}`).test(words)) fail(`Standing beside marker ${marker.number} at the scene, the game offers "${words}".`);
      await interact();
      await page.waitForSelector('.xr-place-sheet[open]', { timeout: 5000 }).catch(() => fail(`Looking at marker ${marker.number} did not open the scene's sheet.`));
      if (!await page.locator(`.xr-place-sheet .xr-record[data-item="${marker.id}"]`).count()) fail(`Marker ${marker.number} was looked at and its record is not shown.`);
      looked++;
      if (looked === 1) await snap('marker-looked-at');
      await closeDialogs();
    }
    // What can only be watched: stand by each reader a party walks past, and wait.
    for (const id of todo.readers) {
      for (let turns = 0; turns < 6; turns++) {
        if (!(await pending()).readers.includes(id)) break;
        await goTo(stand.get(id).stand);
        await page.waitForTimeout(250);
        let words = await hint();
        for (const turn of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
          if (!/party|Marker/i.test(words)) break;
          await goTo({ ...stand.get(id).stand, yaw: stand.get(id).stand.yaw + turn });
          await page.waitForTimeout(250);
          words = await hint();
        }
        if (!words) fail(`Standing at the reader at ${stand.get(id).name}, nothing of the claim is in reach.`);
        await interact();
        await page.waitForSelector('.xr-place-sheet[open]', { timeout: 5000 }).catch(() => fail(`The place sheet did not open at the reader at ${stand.get(id).name} (hint: "${words}").`));
        if (!await page.locator('.xr-place-sheet .xr-watch-block').count()) fail(`The reader at ${stand.get(id).name} does not say a party can be watched for there.`);
        if (!watched && !waited) await snap('reader-sheet');
        const before = (await examiner()).found;
        const wait = page.locator('.xr-place-sheet [data-wait]');
        if (await wait.count()) { if (phone) await wait.tap(); else await wait.click(); waited++; } else await closeDialogs();
        // The party walks into reach within a few seconds of the wait ending.
        await page.waitForFunction(count => window.stationExperience.examiner.state.found > count, before, { timeout: 45000 })
          .catch(() => fail(`Waited at the reader at ${stand.get(id).name} and nobody on the attendance list was read.`));
        watched += (await examiner()).found - before;
        if (watched === 1) await snap('reader-watched');
        await closeDialogs();
      }
    }
    for (const id of [...new Set([...todo.places, ...todo.keepers])]) {
      await goTo(stand.get(id).stand);
      await page.waitForTimeout(250);
      let words = await hint();
      // A party may be standing at the counter, in view: look another way to reach the place itself.
      for (const turn of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
        if (!/party/i.test(words)) break;
        await goTo({ ...stand.get(id).stand, yaw: stand.get(id).stand.yaw + turn });
        await page.waitForTimeout(250);
        words = await hint();
      }
      if (!words) fail(`Standing at ${stand.get(id).name}, nothing of the claim is in reach.`);
      hinted++;
      await interact();
      await page.waitForSelector('.xr-place-sheet[open]', { timeout: 5000 }).catch(() => fail(`The place sheet did not open at ${stand.get(id).name} (hint: "${words}").`));
      read += await page.locator('.xr-place-sheet .xr-new').count();
      for (let i = 0; i < 12; i++) {
        const ask = page.locator('.xr-place-sheet .xr-ask').first();
        if (!await ask.count()) break;
        if (phone) await ask.tap(); else await ask.click();
        asked++;
      }
      if (rounds === 0 && read && shot < 9) await snap('place-sheet');
      await closeDialogs();
    }
    for (const figure of todo.parties) {
      // Stand a pace in front of the party, facing them, wherever they have walked to.
      const at = await page.evaluate(id => window.stationExperience.locate(id), figure);
      if (!at) fail(`The station cannot locate ${figure}.`);
      await goTo({ x: at.x + Math.sin(at.yaw) * 1.5, y: at.y, z: at.z + Math.cos(at.yaw) * 1.5, yaw: at.yaw });
      await page.waitForTimeout(350);
      let words = await hint();
      for (let tries = 0; tries < 6 && !/party/i.test(words); tries++) {
        const now = await page.evaluate(id => window.stationExperience.locate(id), figure);
        await goTo({ x: now.x + Math.sin(now.yaw) * 1.4, y: now.y, z: now.z + Math.cos(now.yaw) * 1.4, yaw: now.yaw });
        await page.waitForTimeout(300);
        words = await hint();
      }
      if (!/party/i.test(words)) fail(`Standing beside ${figure}, the game does not offer to speak with them (hint: "${words}").`);
      if (rounds === 0 && figure === todo.parties[0]) await snap('party-in-view');
      await interact();
      await page.waitForSelector('.xr-person-sheet[open]', { timeout: 5000 });
      for (let i = 0; i < 6; i++) {
        const ask = page.locator('.xr-person-sheet .xr-ask').first();
        if (!await ask.count()) break;
        if (phone) await ask.tap(); else await ask.click();
        asked++;
      }
      if (rounds === 0 && figure === todo.parties[0]) await snap('person-sheet');
      await closeDialogs();
    }
  }
  state = await examiner();
  log(`Walked the claim in ${rounds} round(s): ${hinted} places, ${asked} questions, ${looked} markers looked at, ${watched} watched at a reader after ${waited} waits; ${state.found} of ${state.total} records in hand.`);
  if (state.found !== state.total) fail(`Only ${state.found} of ${state.total} records could be reached through the station.`);

  // Join the three layers of the one who did it, on the parties leaf.
  const truth = await page.evaluate(() => window.stationExperience.examiner.session.made.truth.finding);
  const casebookKey = async () => { if (phone) await page.tap('.xr-touch-book'); else await page.keyboard.press('KeyC'); await page.waitForSelector('.xr-casebook[open]'); };
  await casebookKey();
  await press('.xr-tab[data-tab="records"]');
  await snap('records-full');
  await press('.xr-tab[data-tab="parties"]');
  await press(`.xr-leaf .xr-chip[data-card="${truth.body}"]`);
  await snap('parties-selected');
  await press(`.xr-leaf .xr-chip[data-card="${truth.pass}"]`);
  await press(`.xr-leaf .xr-chip[data-card="${truth.pass}"]`);
  await press(`.xr-leaf .xr-chip[data-card="${truth.name}"]`);
  state = await examiner();
  if (state.links !== 2) fail(`Joining three cards should leave two links, and left ${state.links}.`);
  await snap('parties-joined');

  // Draft the Finding: the person from the joins, then the two points the frame adds.
  await press('.xr-tab[data-tab="finding"]');
  await press('.xr-take .xr-action');
  await press(`.xr-slot-cards .xr-chip[data-card="${truth.how}"]`);
  await press(`.xr-slot-cards .xr-chip[data-card="${truth.tie}"]`);
  await snap('finding-drafted');
  // A Finding cannot be filed away from the office and the terminals.
  await closeDialogs();
  const office = plan.find(place => place.name === 'Contracts & Claims');
  await goTo({ ...office.stand, x: office.stand.x + 12 });
  await casebookKey();
  await press('.xr-tab[data-tab="finding"]');
  if (!await page.evaluate(() => document.querySelector('.xr-file-button').disabled)) fail('A Finding could be filed away from the office and the terminals.');
  await closeDialogs();
  await goTo(office.stand);
  await page.waitForTimeout(250);

  if (flag('wrong')) {
    // One wrong filing first: it must use a filing and say only how many points fail.
    const other = await page.evaluate(() => { const { made } = window.stationExperience.examiner.session, truth = made.truth.finding; return made.cards.find(card => card.kind === 'body' && card.id !== truth.body).id; });
    await page.evaluate(card => window.stationExperience.examiner.session.draft('body', card), other);
    await interact();
    await page.waitForSelector('.xr-place-sheet[open]');
    await press('.xr-place-sheet .enter-button');
    await page.waitForSelector('.xr-casebook[open]');
    await press('.xr-file-button');
    state = await examiner();
    if (state.status !== 'open' || state.filings !== 1) fail(`A wrong Finding should use one filing and close nothing: ${JSON.stringify(state)}`);
    const notice = await page.textContent('.xr-notice');
    if (!/fails on 1 point/.test(notice)) fail(`The clerk should say the Finding fails on 1 point, and says "${notice}".`);
    await snap('finding-failed');
    await page.evaluate(card => window.stationExperience.examiner.session.draft('body', card), truth.body);
    await closeDialogs();
  }
  await interact();
  await page.waitForSelector('.xr-place-sheet[open]');
  await press('.xr-place-sheet .enter-button');
  await page.waitForSelector('.xr-casebook[open]');
  await press('.xr-file-button');
  await page.waitForSelector('.xr-verdict');
  state = await examiner();
  if (state.status !== 'held') fail(`The true Finding did not hold: ${JSON.stringify(state)}`);
  if (state.licence !== 1) fail('The closed claim was not entered on the licence.');
  await snap('verdict');
  log(`${await page.textContent('.xr-verdict')} Filings used: ${state.filings}. Entered on the licence.`);

  // The claim survives a reload as a closed claim on the licence, and nothing of it is open.
  await page.reload();
  await page.waitForFunction(() => window.stationExperience?.state.ready, null, { timeout: 90000 });
  const stored = await page.evaluate(() => ({ claim: localStorage.getItem('pfc-claim'), licence: JSON.parse(localStorage.getItem('pfc-licence') || 'null') }));
  if (!stored.licence || stored.licence.closed.length !== 1 || !stored.licence.closed[0].held) fail('The licence record did not survive a reload.');
  if (problems.length) fail(`The page reported problems:\n  ${problems.join('\n  ')}`);
  log(`play-claim: passed (${phone ? (landscape ? 'phone, sideways' : 'phone') : 'desktop'}, ${level}, seed ${seed}).`);
} catch (error) {
  await snap('failure').catch(() => {});
  console.error(`play-claim: FAILED: ${error.message}`);
  if (problems.length) console.error(`  page problems:\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
