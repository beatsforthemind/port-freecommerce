// The less travelled paths of the Examiner's game, in a real browser: taking a claim on foot
// with sound on, the casebook key, the clerk's pointer, declining to replace an open claim,
// putting a claim down at the title view, resuming it after a reload (with and without the
// claim in the page address), a stored claim that no longer fits, the claim of the day, and
// what is not on paper (a marker at the scene, a wait at a reader) with motion reduced.
//
//   node scripts/check-claim-paths.mjs [--url http://127.0.0.1:5173/]
//
// Needs the dev server or the preview server, and Playwright: set PLAYWRIGHT to the folder
// of an installed copy (…/node_modules/playwright). Exits 1 if any check fails.
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const url = args.includes('--url') ? args[args.indexOf('--url') + 1] : 'http://127.0.0.1:5173/';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT || 'playwright')); }
catch { console.error('Playwright was not found. Set PLAYWRIGHT=/path/to/node_modules/playwright.'); process.exit(2); }
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const ready = () => page.waitForFunction(() => window.stationExperience?.state.ready && !document.querySelector('#claim-button').disabled, null, { timeout: 120000 });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`); };
await page.goto(url);
await ready();
check('title button reads TAKE A CLAIM', (await page.textContent('#claim-label')) === 'TAKE A CLAIM');
await page.click('#sound-button');
await page.waitForTimeout(600);
await page.click('#enter-button');
await page.waitForTimeout(400);
check('sound is on', await page.evaluate(() => window.stationExperience.state.sound));
const office = await page.evaluate(() => window.stationExperience.located.find(p => p.name === 'Contracts & Claims').stand);
await page.evaluate(o => window.stationExperience.moveTo([o.x, o.y + 1.75, o.z], o.yaw), office);
await page.waitForTimeout(300);
await page.keyboard.press('KeyE');
await page.waitForSelector('.xr-desk[open]');
await page.click('.xr-offer:has-text("A plain claim")');
await page.waitForSelector('.xr-casebook[open]');
const first = await page.evaluate(() => window.stationExperience.examiner.state.title);
check('a plain claim opens from the office on foot, with sound on', Boolean(first), first);
check('the address carries the claim', /claim=\d+&level=easy/.test(page.url()), page.url().split('?')[1]);
// C closes and opens the casebook.
await page.keyboard.press('KeyC');
await page.waitForTimeout(200);
check('C closes the casebook', !(await page.$('.xr-casebook[open]')));
await page.keyboard.press('KeyC');
check('C opens it again', Boolean(await page.waitForSelector('.xr-casebook[open]')));
// The clerk's pointer and taking a new claim over an open one.
await page.click('.xr-foot-actions .xr-action:has-text("Claims desk")');
await page.waitForSelector('.xr-desk[open]');
await page.click('.xr-action:has-text("Ask the clerk")');
const pointer = await page.textContent('.xr-pointer');
check('the clerk gives a pointer', /still to read/.test(pointer), pointer.slice(0, 90));
await page.click('.xr-offer:has-text("A tangled claim")');
check('taking another claim asks first', Boolean(await page.waitForSelector('.xr-confirm')));
await page.click('.xr-confirm .xr-action:has-text("Keep the open claim")');
check('keeping the open claim keeps it', (await page.evaluate(() => window.stationExperience.examiner.state.title)) === first);
// Back to the title view puts the claim down and offers it again.
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.click('#home');
await page.waitForTimeout(400);
const label = await page.textContent('#claim-label');
check('the title view offers to resume', label === `RESUME ${first.split(':')[0].toUpperCase()}`, label);
check('no claim is open on the title view', !(await page.evaluate(() => window.stationExperience.examiner.state.open)));
check('the address no longer carries it', !/claim=/.test(page.url()));
await page.click('#enter-button');
await page.waitForTimeout(500);
check('entering the station the plain way shows no game display', await page.evaluate(() => document.querySelector('.xr-hud').hidden));
// Reload and resume by the button.
await page.reload();
await ready();
check('after a reload the button still offers to resume', /^RESUME CLAIM/.test(await page.textContent('#claim-label')));
await page.click('#claim-button');
await page.waitForSelector('.xr-casebook[open]', { timeout: 30000 });
check('resuming opens the same claim', (await page.evaluate(() => window.stationExperience.examiner.state.title)) === first);
// With the claim open the address carries it; a reload must offer to resume it, not to start it again.
await page.keyboard.press('Escape');
check('the address carries the open claim', /claim=\d+/.test(page.url()));
await page.reload();
await ready();
check('reloading with the claim in the address offers to resume it', /^RESUME CLAIM/.test(await page.textContent('#claim-label')), await page.textContent('#claim-label'));
await page.click('#claim-button');
await page.waitForSelector('.xr-casebook[open]', { timeout: 30000 });
check('and resumes it', (await page.evaluate(() => window.stationExperience.examiner.state.title)) === first);
// A save from another station is dropped, and the desk says so plainly by offering fresh claims.
await page.evaluate(() => { const stored = JSON.parse(localStorage.getItem('pfc-claim')); stored.station = 'elsewhere'; localStorage.setItem('pfc-claim', JSON.stringify(stored)); });
await page.reload();
await ready();
await page.click('#claim-button');
await page.waitForSelector('.xr-desk[open]', { timeout: 30000 });
check('a claim drawn on another station is not resumed', !(await page.evaluate(() => window.stationExperience.examiner.state.open)) && (await page.evaluate(() => localStorage.getItem('pfc-claim'))) === null);
const said = await page.textContent('.xr-desk .xr-pointer').catch(() => '');
check('and the clerk says why', /older register/.test(said), said);
check('and the title button stops offering it', (await page.textContent('#claim-label')) === 'TAKE A CLAIM', await page.textContent('#claim-label'));
// The claim of the day by link.
await page.goto(`${url}?claim=today`);
await ready();
await page.click('#claim-button');
await page.waitForSelector('.xr-desk[open]');
await page.click('.xr-desk .xr-offer-primary');
await page.waitForSelector('.xr-casebook[open]');
check('the claim of the day opens from a link', /CLAIM OF THE DAY/.test(await page.textContent('.xr-casebook .eyebrow')) && /claim=today/.test(page.url()));

// What is not on paper, for a visitor who has asked for reduced motion: the crowd stands
// still for them, so a wait at a reader has to end with the party in reach.
const still = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const quiet = await still.newPage();
quiet.on('pageerror', e => errors.push(e.message));
quiet.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
let live = null;
// The first of a few fixed claims in which a party walks past a reader.
for (const seed of [27, 20, 3, 5, 8]) {
  await quiet.goto(`${url}?claim=${seed}&level=standard`);
  await quiet.waitForFunction(() => window.stationExperience?.state.ready && !document.querySelector('#claim-button').disabled, null, { timeout: 120000 });
  await quiet.click('#claim-button');
  await quiet.waitForSelector('.xr-desk[open]', { timeout: 30000 });
  await quiet.click('.xr-desk .xr-offer-primary');
  await quiet.waitForSelector('.xr-casebook[open]');
  live = await quiet.evaluate(() => window.stationExperience.examiner.pending);
  if (live.readers.length && live.markers.length) break;
  await quiet.evaluate(() => localStorage.clear());
}
const escape = async () => { for (let i = 0; i < 4 && await quiet.$('dialog[open]'); i++) { await quiet.keyboard.press('Escape'); await quiet.waitForTimeout(120); } };
const standAt = point => quiet.evaluate(({ x, y, z, yaw }) => window.stationExperience.moveTo([x, y + 1.75, z], yaw), point);
const hinted = () => quiet.evaluate(() => document.querySelector('#interaction-hint').hidden ? '' : document.querySelector('#interaction-label').textContent);
const game = () => quiet.evaluate(() => window.stationExperience.examiner.state);
const located = await quiet.evaluate(() => window.stationExperience.located.map(place => ({ id: place.id, stand: place.stand })));
await escape();
check('a claim with a marker to look at and a reader to watch opens with motion reduced', live.readers.length > 0 && live.markers.length > 0, `${live.markers.length} markers, ${live.readers.length} readers`);
// The scene's paper is read from where a visitor stands; what lies there is not handed over with it.
const sceneId = (await game()).scene, scene = located.find(place => place.id === sceneId).stand;
await standAt({ ...scene, yaw: scene.yaw + Math.PI });
await quiet.waitForTimeout(300);
await quiet.keyboard.press('KeyE');
await quiet.waitForSelector('.xr-place-sheet[open]');
check('the scene says how many markers are set out', /marker/.test(await quiet.textContent('.xr-place-sheet .xr-scene-note')), await quiet.textContent('.xr-place-sheet .xr-scene-note'));
await escape();
check('reading the scene\'s paper does not hand over what lies there', (await quiet.evaluate(() => window.stationExperience.examiner.pending.markers.length)) === live.markers.length);
const marker = live.markers[0], dx = scene.x - marker.x, dz = scene.z - marker.z, away = Math.hypot(dx, dz) || 1;
await standAt({ x: marker.x + dx / away * .7, y: marker.y, z: marker.z + dz / away * .7, yaw: Math.atan2(dx, dz) + Math.PI });
await quiet.waitForTimeout(300);
check('a marker is offered from beside it', new RegExp(`Marker ${marker.number}`).test(await hinted()), await hinted());
await quiet.keyboard.press('KeyE');
await quiet.waitForSelector('.xr-place-sheet[open]');
check('and looking at it puts its record in the casebook', (await quiet.locator(`.xr-place-sheet .xr-record[data-item="${marker.id}"]`).count()) === 1);
await escape();
// The reader: nobody is walking, so the wait itself must bring the party into reach.
const reader = located.find(place => place.id === live.readers[0]).stand;
await standAt({ ...reader, yaw: reader.yaw + Math.PI });
await quiet.waitForTimeout(300);
check('standing by the reader says it is being watched', /WATCHING THE READER/.test(await quiet.textContent('.xr-watch')), await quiet.textContent('.xr-watch'));
await quiet.keyboard.press('KeyE');
await quiet.waitForSelector('.xr-place-sheet[open]');
const before = (await game()).found;
check('with motion reduced the reader always offers a wait', (await quiet.locator('.xr-place-sheet [data-wait]').count()) === 1, await quiet.textContent('.xr-place-sheet .xr-watch-due'));
await quiet.click('.xr-place-sheet [data-wait]');
const read = await quiet.waitForFunction(count => window.stationExperience.examiner.state.found > count, before, { timeout: 15000 }).then(() => true, () => false);
check('and the wait ends with the party read', read);
check('what the reader printed is shown', read && /READER/.test(await quiet.textContent('.xr-print')), read ? (await quiet.textContent('.xr-print')).slice(0, 90) : '');
check('the game draws four things at most', (await game()).layer.drawCalls <= 4, String((await game()).layer.drawCalls));
await browser.close();
if (errors.length) console.log(`The page reported problems:\n  ${errors.join('\n  ')}`);
console.log(failed || errors.length ? `check-claim-paths: FAILED (${failed} checks, ${errors.length} page problems)` : 'check-claim-paths: passed');
if (failed || errors.length) process.exitCode = 1;
