/**
 * The solver the generator plans with. It reasons forward, a step at a time, the way a careful
 * player would: join the identity layers, give each identity the places it is known to have
 * been, rule identities out, and stop when one body, one pass and one name are left.
 *
 * It uses only the rules the player is told (data/frames.js, TRUST_RULES). It is sound and not
 * complete: whatever it concludes follows from the evidence, but it will not find every proof.
 * check.js is a separate implementation that enumerates every possibility instead.
 *
 * Identities are numbers within their layer: n is a name, p a pass, b a body.
 */
import { wears } from './station.js';

const LAYERS = ['n', 'p', 'b'];
const grid = size => Array.from({ length: size }, () => new Array(size).fill(true));
const lists = size => Array.from({ length: size }, () => []);

/**
 * `view` is { parties, scene, span: [first, last], minutes, looks } and `items` the evidence to
 * reason from. Returns { solved, finding, why, can }: `why` gives, for every identity ruled
 * out, the kind of step that did it.
 */
export function solve(view, items, station) {
  const N = view.parties, scene = view.scene, D = view.minutes, looks = view.looks;
  const first = view.span[0], last = view.span[1] - D + 1;
  const walk = station.walk;
  // Which name can hold which pass, which pass which body, which name which body.
  const can = { np: grid(N), pb: grid(N), nb: grid(N) };
  const why = { n: new Array(N).fill(''), p: new Array(N).fill(''), b: new Array(N).fill('') };
  // Where each identity is known to have been: { x, s, e, some, by }. `some` means "at some
  // minute of the span"; `by` is the body of a party who said so, or -1 for a record.
  const at = { n: lists(N), p: lists(N), b: lists(N) };
  const sightings = [], sales = [], served = [], glimpses = [], marks = new Set(), access = [], ties = [];
  // A copied pass: where its copy was read, the sales it paid for, and which passes are known to have been copied.
  // And what was left at the scene, as descriptions of whoever left it.
  const copies = [], copySales = [], copied = new Set(), traces = [];
  let moved = true;

  // Bumped whenever a join or a known place changes, so that what is known of a person is worked out once between changes.
  let stamp = 0;
  const forbid = (matrix, i, j) => { if (can[matrix][i][j]) { can[matrix][i][j] = false; moved = true; stamp++; } };
  const join = (matrix, i, j) => { for (let k = 0; k < N; k++) { if (k !== j) forbid(matrix, i, k); if (k !== i) forbid(matrix, k, j); } };
  const rule = (layer, i, reason) => { if (!why[layer][i]) { why[layer][i] = reason; moved = true; } };
  // The same three tables, read from either side.
  const tables = { n: { p: [can.np, false], b: [can.nb, false] }, p: { n: [can.np, true], b: [can.pb, false] }, b: { n: [can.nb, true], p: [can.pb, true] } };
  const cell = (la, i, lb, j) => { const table = tables[la][lb]; return table[1] ? table[0][j][i] : table[0][i][j]; };
  // The one identity in another layer that this one must be, or -1 while there is a choice.
  function partner(la, i, lb) {
    const table = tables[la][lb], rows = table[0], turned = table[1];
    let found = -1;
    for (let j = 0; j < N; j++) if (turned ? rows[j][i] : rows[i][j]) { if (found >= 0) return -1; found = j; }
    return found;
  }
  function person(layer, i) {
    const who = { n: -1, p: -1, b: -1 };
    who[layer] = i;
    for (const other of LAYERS) if (other !== layer) who[other] = partner(layer, i, other);
    return who;
  }

  for (const item of items) {
    const f = item.f;
    switch (item.kind) {
      case 'ping': case 'sale':
        // A second issue was in the hand of the one who did it, and says nothing of the pass's holder.
        if (f.copy) { copies.push(f); copied.add(f.p); if (item.kind === 'sale') copySales.push(f); break; }
        at.p[f.p].push({ x: f.x, s: f.t, e: f.t, some: false, by: -1 });
        if (item.kind === 'sale') sales.push(f);
        break;
      case 'trace': if (f.form === 'card') copied.add(f.p); else traces.push(f.look); break;
      case 'duty': at.n[f.n].push({ x: f.x, s: f.t1, e: f.t2, some: false, by: -1 }); break;
      case 'booking': join('np', f.n, f.p); break;
      case 'watch': join('pb', f.p, f.b); break;
      case 'served': served.push(f); break;
      case 'seen': sightings.push({ x: f.x, s: f.t1, e: f.t2, look: f.look, by: -1, done: false }); break;
      case 'unit': sightings.push({ x: f.x, s: f.t, e: f.t, look: f.look, by: -1, done: false }); break;
      case 'told': sightings.push({ x: f.x, s: f.t1, e: f.t2, look: f.look, by: f.s, done: false }); break;
      case 'glimpse': glimpses.push(f); break;
      case 'mark': marks.add(f.how); break;
      case 'access': access.push(f); break;
      case 'tie':
        ties.push(f);
        for (const row of f.rows) if (row.x) at[f.layer][row.id].push({ x: row.x, s: row.t, e: row.t, some: false, by: -1 });
        break;
      default: break;
    }
  }
  const how = marks.size === 1 ? [...marks][0] : null;

  // Two registers of the same thing, one by name and one by pass, list the same people.
  const pairUp = (byName, byPass) => {
    for (let n = 0; n < N; n++) for (let p = 0; p < N; p++) if (byName.has(n) !== byPass.has(p)) forbid('np', n, p);
  };
  for (const a of access) for (const b of access) if (a.layer === 'n' && b.layer === 'p' && a.how === b.how) pairUp(new Set(a.ids), new Set(b.ids));
  for (const a of ties) for (const b of ties) if (a.layer === 'n' && b.layer === 'p') {
    pairUp(new Set(a.rows.map(row => row.id)), new Set(b.rows.map(row => row.id)));
    // The same tag or file number in both is the same person.
    for (const row of a.rows) for (const other of b.rows) if (row.ref === other.ref) join('np', row.id, other.id);
  }

  // Two things known of one person agree if there is time to walk between them.
  function agree(u, v) {
    if (u.x === v.x) return true;
    if (u.e < v.s) return v.s - u.e >= walk(u.x, v.x);
    if (v.e < u.s) return u.s - v.e >= walk(v.x, u.x);
    return false;
  }
  const point = { x: '', s: 0, e: 0 };
  function fits(known, x, s, e) {
    if (!known.some) { point.x = x; point.s = s; point.e = e; return agree(known, point); }
    for (let m = known.s; m <= known.e; m++) {
      if (known.x === x) return true;
      if (m < s ? s - m >= walk(known.x, x) : m > e && m - e >= walk(x, known.x)) return true;
    }
    return false;
  }
  // What is known of a person. A party's word about them counts only once the speaker is known
  // to be someone else: then either the word is true, or the speaker did it and this person did not.
  function known(who, withWord) {
    const out = [];
    for (const layer of LAYERS) if (who[layer] >= 0) for (const k of at[layer][who[layer]]) {
      if (k.by < 0) out.push(k);
      else if (withWord && (who.b >= 0 ? who.b !== k.by : (who.p >= 0 && !can.pb[who.p][k.by]) || (who.n >= 0 && !can.nb[who.n][k.by]))) out.push(k);
    }
    return out;
  }
  const remembered = new Array(6 * N).fill(null), rememberedAt = new Array(6 * N).fill(-1);
  function knownOf(layer, i, withWord) {
    const slot = ((withWord ? 3 : 0) + LAYERS.indexOf(layer)) * N + i;
    if (rememberedAt[slot] !== stamp) { remembered[slot] = known(person(layer, i), withWord); rememberedAt[slot] = stamp; }
    return remembered[slot];
  }
  // Could this person have been at the scene for the whole act, at any start the claim allows,
  // and at every post where the copy was read?
  function hadTime(layer, i) {
    const who = person(layer, i), facts = knownOf(layer, i, true);
    for (const copy of copies) for (const k of facts) if (!fits(k, copy.x, copy.t, copy.t)) return false;
    const rows = [];
    for (const tie of ties) if (who[tie.layer] >= 0) for (const row of tie.rows) if (row.id === who[tie.layer] && row.x) rows.push(row);
    search: for (let a = first; a <= last; a++) {
      for (const g of glimpses) if (g.t < a || g.t > a + D - 1) continue search;
      for (const copy of copies) if (copy.t < a ? a - copy.t < walk(copy.x, scene) : copy.t - (a + D - 1) < walk(scene, copy.x)) continue search;
      for (const k of facts) if (!fits(k, scene, a, a + D - 1)) continue search;
      // Goods go into custody after they are taken, not before.
      if (rows.length && !rows.some(row => row.t - (a + D - 1) >= walk(scene, row.x))) continue search;
      return true;
    }
    return false;
  }

  for (let round = 0; moved && round < 60; round++) {
    moved = false;
    // A keeper's account of a sale describes the holder of the pass that paid.
    for (const sale of sales) for (const s of served) if (s.x === sale.x && sale.t >= s.t1 && sale.t <= s.t2) {
      for (let b = 0; b < N; b++) if (!wears(looks[b], s.look)) forbid('pb', sale.p, b);
    }
    // One body, one pass, one name each: a settled row settles its column, and the three tables must agree.
    for (const matrix of ['np', 'pb', 'nb']) for (let i = 0; i < N; i++) {
      let row = -1, rows = 0, column = -1, columns = 0;
      for (let j = 0; j < N; j++) { if (can[matrix][i][j]) { row = j; rows++; } if (can[matrix][j][i]) { column = j; columns++; } }
      if (rows === 1) for (let k = 0; k < N; k++) if (k !== i) forbid(matrix, k, row);
      if (columns === 1) for (let k = 0; k < N; k++) if (k !== i) forbid(matrix, column, k);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (can.np[i][j] && !can.nb[i].some((ok, b) => ok && can.pb[j][b])) forbid('np', i, j);
      if (can.pb[i][j] && !can.np.some((row, n) => row[i] && can.nb[n][j])) forbid('pb', i, j);
      if (can.nb[i][j] && !can.np[i].some((ok, p) => ok && can.pb[p][j])) forbid('nb', i, j);
    }
    // A partial description belongs to whoever is left once the others are shown to be elsewhere.
    for (const sight of sightings) {
      if (sight.done) continue;
      let only = -1, count = 0;
      for (let b = 0; b < N && count < 2; b++) {
        if (b === sight.by || !wears(looks[b], sight.look)) continue;
        const facts = knownOf('b', b, false);
        let possible = false;
        for (let m = sight.s; m <= sight.e && !possible; m++) possible = facts.every(k => fits(k, sight.x, m, m));
        if (possible) { only = b; count++; }
      }
      if (count === 1) { at.b[only].push({ x: sight.x, s: sight.s, e: sight.e, some: sight.s !== sight.e, by: sight.by }); sight.done = true; moved = true; stamp++; }
    }
    // Two identities that are recorded too far apart at once are not the same person.
    for (const matrix of ['np', 'pb', 'nb']) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (!can[matrix][i][j] || partner(matrix[0], i, matrix[1]) === j) continue;
      const mine = knownOf(matrix[0], i, false), theirs = knownOf(matrix[1], j, false);
      if (mine.length && theirs.length && mine.some(u => theirs.some(v => u.some && v.some ? false : u.some ? !fits(u, v.x, v.s, v.e) : v.some ? !fits(v, u.x, u.s, u.e) : !agree(u, v)))) forbid(matrix, i, j);
    }
    // What the act itself requires of whoever did it.
    for (const g of glimpses) for (let b = 0; b < N; b++) if (!wears(looks[b], g.look)) rule('b', b, 'look');
    for (const look of traces) for (let b = 0; b < N; b++) if (!wears(looks[b], look)) rule('b', b, 'trace');
    // Nobody copies their own pass, and the keeper who took a copy describes the one who did it.
    for (const p of copied) rule('p', p, 'copied');
    for (const sale of copySales) for (const s of served) if (s.x === sale.x && sale.t >= s.t1 && sale.t <= s.t2) {
      for (let b = 0; b < N; b++) if (!wears(looks[b], s.look)) rule('b', b, 'copy');
    }
    if (how) for (const register of access) if (register.how === how) for (let i = 0; i < N; i++) if (!register.ids.includes(i)) rule(register.layer, i, 'access');
    for (const tie of ties) for (let i = 0; i < N; i++) if (!tie.rows.some(row => row.id === i)) rule(tie.layer, i, 'tie');
    for (const layer of LAYERS) for (let i = 0; i < N; i++) {
      if (why[layer][i]) continue;
      if (hadTime(layer, i)) continue;
      const who = person(layer, i);
      for (const other of LAYERS) if (who[other] >= 0) rule(other, who[other], 'time');
    }
    // An identity is out once everyone it could belong to is out.
    for (const la of LAYERS) for (const lb of LAYERS) if (la !== lb) for (let i = 0; i < N; i++) {
      if (why[la][i]) continue;
      let open = false;
      for (let j = 0; j < N && !open; j++) open = cell(la, i, lb, j) && !why[lb][j];
      if (!open) rule(la, i, 'link');
    }
    // The last one standing in a layer fixes the other two.
    for (const la of LAYERS) {
      const open = why[la].reduce((list, reason, i) => reason ? list : [...list, i], []);
      if (open.length !== 1) continue;
      for (const lb of LAYERS) if (lb !== la) for (let j = 0; j < N; j++) if (!cell(la, open[0], lb, j)) rule(lb, j, 'rest');
    }
  }

  const left = layer => { const open = []; why[layer].forEach((reason, i) => { if (!reason) open.push(i); }); return open; };
  const open = { n: left('n'), p: left('p'), b: left('b') };
  let tie = null, ambiguous = false;
  for (const register of ties) if (open[register.layer].length === 1) for (const row of register.rows) if (row.id === open[register.layer][0]) {
    if (tie !== null && tie !== row.v) ambiguous = true;
    tie = row.v;
  }
  const solved = open.n.length === 1 && open.p.length === 1 && open.b.length === 1 && how !== null && tie !== null && !ambiguous;
  return { solved, finding: solved ? { body: open.b[0], pass: open.p[0], name: open.n[0], how, tie } : null, why, can, open };
}
