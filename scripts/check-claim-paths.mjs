// The less travelled paths of the Examiner's game, in a real browser: taking a claim on foot
// with sound on, the casebook key, the clerk's pointer, declining to replace an open claim,
// putting a claim down at the title view, resuming it after a reload (with and without the
// claim in the page address), a stored claim that no longer fits, and the claim of the day.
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
await browser.close();
if (errors.length) console.log(`The page reported problems:\n  ${errors.join('\n  ')}`);
console.log(failed || errors.length ? `check-claim-paths: FAILED (${failed} checks, ${errors.length} page problems)` : 'check-claim-paths: passed');
if (failed || errors.length) process.exitCode = 1;
