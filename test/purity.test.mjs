import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCase, check, playerView, plain, stationOf } from '../src/case/index.js';
import { manifest } from './helpers.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const pure = ['case', 'data'].map(folder => join(root, folder));
function sources(folder) {
  return readdirSync(folder).flatMap(name => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? sources(path) : name.endsWith('.js') ? [path] : [];
  });
}
const files = pure.flatMap(sources);

// Code with its comments and its text taken out, so that prose cannot trip a check on code.
// A shop description may say "the fitting form in the window"; a module may not reach for one.
function codeOnly(source) {
  let out = '', i = 0;
  while (i < source.length) {
    const two = source.slice(i, i + 2), char = source[i];
    if (two === '//') { while (i < source.length && source[i] !== '\n') i++; }
    else if (two === '/*') { i = source.indexOf('*/', i + 2) + 2; }
    else if (char === '\'' || char === '"' || char === '`') {
      const quote = char; i++;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\') i++;
        // Code inside a template's ${...} is still code.
        else if (quote === '`' && source[i] === '$' && source[i + 1] === '{') { let depth = 1; i += 2; const start = i; while (i < source.length && depth) { if (source[i] === '{') depth++; else if (source[i] === '}') depth--; i++; } out += ` ${codeOnly(source.slice(start, i - 1))} `; continue; }
        i++;
      }
      i++; out += '""';
    } else { out += char; i++; }
  }
  return out;
}

test('src/case and src/data import nothing from outside themselves', () => {
  assert.ok(files.length > 12);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const specifiers = [...source.matchAll(/(?:^|[\s;])(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g)].map(match => match[1] || match[2] || match[3]);
    for (const specifier of specifiers) {
      assert.ok(specifier.startsWith('.'), `${file} imports ${specifier}`);
      const target = resolve(dirname(file), specifier);
      assert.ok(pure.some(folder => target.startsWith(folder + sep)), `${file} imports ${specifier}, outside src/case and src/data`);
    }
    assert.ok(!/\brequire\s*\(/.test(codeOnly(source)), `${file} uses require`);
  }
});

test('the checker shares no code with the generator or its solver', () => {
  const code = codeOnly(readFileSync(join(pure[0], 'check.js'), 'utf8'));
  assert.ok(!/\b(?:import|require)\b/.test(code), 'check.js imports nothing at all');
  assert.ok(!/\bcheck\b/.test(codeOnly(readFileSync(join(pure[0], 'solve.js'), 'utf8'))), 'the solver does not lean on the checker');
});

test('src/case and src/data never touch the page, the clock or the built-in dice', () => {
  const banned = [
    [/\b(?:document|window)\s*(?:\.|\[|\?\.)/, 'reaches into the page'],
    [/\bglobalThis\s*\.\s*(?:document|window)\b/, 'reaches into the page'],
    [/\bMath\s*\.\s*random\b/, 'uses Math.random'],
    [/\bnew\s+Date\b|\bDate\s*\.\s*now\b|\bDate\s*\(/, 'reads the clock'],
    [/\bTHREE\b/, 'uses the renderer'],
    [/\bperformance\s*\.\s*now\b/, 'reads the clock'],
  ];
  for (const file of files) {
    const code = codeOnly(readFileSync(file, 'utf8'));
    for (const [pattern, what] of banned) assert.ok(!pattern.test(code), `${file} ${what}`);
  }
});

test('the check on code is not fooled by prose, and does catch code', () => {
  assert.equal(/\bwindow\s*\./.test(codeOnly('const text = "the form in the window. It has three kinds"; // window.open')), false);
  assert.equal(/\bwindow\s*\./.test(codeOnly('const width = window.innerWidth;')), true);
  assert.equal(/\bMath\s*\.\s*random\b/.test(codeOnly('const label = `${Math.random()} of them`;')), true);
  assert.equal(/\bnew\s+Date\b/.test(codeOnly('/* new Date() */ const when = "new Date()";')), false);
});

test('a case generates with the clock and the built-in dice taken away', () => {
  const random = Math.random, RealDate = globalThis.Date;
  Math.random = () => { throw new Error('Math.random was called'); };
  globalThis.Date = class { constructor() { throw new Error('Date was constructed'); } static now() { throw new Error('Date.now was called'); } };
  try {
    for (const level of ['easy', 'standard', 'hard']) assert.ok(check(playerView(generateCase(5, manifest, { level })), manifest).ok);
  } finally {
    Math.random = random; globalThis.Date = RealDate;
  }
});

test('the station is named in one place: the manifest', () => {
  for (const file of sources(pure[0])) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!source.includes(manifest.station.name), `${file} spells out the station's name`);
    assert.ok(!/Sufferance|FreeCommerce|\bPFC\b/.test(source), `${file} spells out a station name`);
  }
  // Under another name, every case carries the new name and never the old one.
  const renamed = { ...manifest, station: { ...manifest.station, name: 'Port Elsewhere' } };
  const made = generateCase(8, renamed, {}), station = stationOf(renamed);
  const text = made.items.map(item => plain(made, station, item.text)).join('\n');
  assert.ok(text.includes('Port Elsewhere') && made.station === 'Port Elsewhere');
  assert.ok(!JSON.stringify(made).includes(manifest.station.name));
});
