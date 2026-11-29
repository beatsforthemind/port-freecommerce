/**
 * The checker: the gate a case must pass before it ships. It is a second implementation,
 * written apart from the generator and from solve.js, and it imports nothing from them.
 *
 * It takes only what the player can read (the player's view of a case, and the station
 * manifest) and works the other way round from the solver. The solver argues forward to one
 * answer. The checker lists every possible world: every way of pairing the names, passes and
 * bodies, every party who might have done it, every minute it might have started. A world
 * survives if no record contradicts it under the trust rules. A case is fair only if every
 * surviving world gives the same Finding.
 *
 * A case passes when
 * A second issue of a pass was in the hand of whoever did it, not of the pass's holder, and
 * what was left at the scene was left by them. What is watched at a reader today is a record
 * like any other.
 *
 *   - exactly one full Finding survives,
 *   - the same one survives when any single record outside the docket is taken away,
 *   - every record can be reached from the docket through what each one needs first,
 *   - the five cards of the Finding can all be collected, and
 *   - every party caught in a lie, other than the one who did it, is placed elsewhere by a
 *     record and is ruled out without relying on any other party's word.
 */

const WORLD_LIMIT = 6000;

function dressed(wardrobe, look) {
  for (const key of Object.keys(look)) if (wardrobe[key] !== look[key]) return false;
  return true;
}

/** Sort the records into tables, by what each one constrains. */
function tabulate(view, records) {
  const t = { bookings: [], watches: [], byPass: view.passes.map(() => []), byName: view.names.map(() => []), sales: [], accounts: [], glimpsed: [], marks: [], access: [], ties: [], sightings: [], denials: [], hows: new Set(), tieValues: new Set(),
    // A second issue of a pass: where it was read, whether it paid, and whose pass it copies. What was left at the scene.
    copies: [], copied: new Set(), left: [] };
  for (const card of view.cards) {
    if (card.kind === 'how') t.hows.add(card.value);
    if (card.kind === 'tie') t.tieValues.add(card.value);
  }
  for (const record of records) {
    const f = record.f;
    if (record.kind === 'booking') t.bookings.push(f);
    else if (record.kind === 'watch') t.watches.push(f);
    else if ((record.kind === 'ping' || record.kind === 'sale') && f.copy) { t.copies.push({ stretch: [f.x, f.t, f.t], paid: record.kind === 'sale' }); t.copied.add(f.p); }
    else if (record.kind === 'trace') { if (f.form === 'card') t.copied.add(f.p); else t.left.push(f.look); }
    else if (record.kind === 'ping') t.byPass[f.p].push([f.x, f.t, f.t]);
    else if (record.kind === 'sale') { t.byPass[f.p].push([f.x, f.t, f.t]); t.sales.push(f); }
    else if (record.kind === 'duty') t.byName[f.n].push([f.x, f.t1, f.t2]);
    else if (record.kind === 'served') t.accounts.push(f);
    else if (record.kind === 'seen') t.sightings.push({ x: f.x, from: f.t1, to: f.t2, look: f.look, speaker: -1 });
    else if (record.kind === 'unit') t.sightings.push({ x: f.x, from: f.t, to: f.t, look: f.look, speaker: -1 });
    else if (record.kind === 'told') t.sightings.push({ x: f.x, from: f.t1, to: f.t2, look: f.look, speaker: f.s });
    else if (record.kind === 'absent') t.denials.push(f);
    else if (record.kind === 'glimpse') t.glimpsed.push(f);
    else if (record.kind === 'mark') t.marks.push(f.how);
    else if (record.kind === 'access') t.access.push(f);
    else if (record.kind === 'tie') {
      t.ties.push(f);
      for (const row of f.rows) if (row.x) (f.layer === 'n' ? t.byName : t.byPass)[row.id].push([row.x, row.t, row.t]);
    }
  }
  return t;
}

/**
 * Every Finding some surviving world gives, up to `limit` different ones. `onlyBody` asks
 * only about worlds in which that body did it.
 */
function survivors(view, manifest, records, limit, onlyBody = -1) {
  const N = view.parties, [opens, closes] = view.span, length = view.minutes;
  const placeIndex = new Map(manifest.places.map((place, i) => [place.id, i]));
  const figures = new Map(manifest.figures.map(figure => [figure.id, figure.wardrobe]));
  const wardrobes = view.bodies.map(id => figures.get(id));
  // Whole minutes to walk it, rounded up.
  const gap = (from, to) => {
    if (from === to) return 0;
    const seconds = manifest.seconds[placeIndex.get(from)][placeIndex.get(to)], over = seconds % 60;
    return (seconds - over) / 60 + (over ? 1 : 0);
  };
  // Two stretches of presence, each [place, first minute, last minute], can belong to one person.
  const together = (a, b) => a[0] === b[0] || (a[2] < b[1] ? b[1] - a[2] >= gap(a[0], b[0]) : b[2] < a[1] && a[1] - b[2] >= gap(b[0], a[0]));
  const t = tabulate(view, records);
  // A register kept by name and the same register kept by pass list the same people; where
  // their rows carry the same tag or file number, row for row.
  const twins = [];
  const members = register => new Set(register.ids || register.rows.map(row => row.id));
  for (const kept of [t.access, t.ties]) for (const one of kept) for (const two of kept) {
    if (one.layer !== 'n' || two.layer !== 'p' || one.how !== two.how) continue;
    const rows = [];
    for (const row of one.rows || []) for (const other of two.rows || []) if (row.ref === other.ref) rows.push([row.id, other.id]);
    twins.push({ names: members(one), passes: members(two), rows });
  }

  const passOf = new Array(N).fill(-1), bodyOf = new Array(N).fill(-1), spent = { p: new Array(N).fill(false), b: new Array(N).fill(false) };
  const presence = new Array(N).fill(null);
  const found = new Map();
  let worlds = 0, overflow = false;

  // Can one person hold this name, this pass and this body? Returns where they are known to have been.
  function person(n, p, b) {
    for (const booking of t.bookings) if ((booking.n === n) !== (booking.p === p)) return null;
    for (const watch of t.watches) if ((watch.p === p) !== (watch.b === b)) return null;
    for (const twin of twins) {
      if (twin.names.has(n) !== twin.passes.has(p)) return null;
      for (const [name, pass] of twin.rows) if ((name === n) !== (pass === p)) return null;
    }
    const wardrobe = wardrobes[b];
    for (const sale of t.sales) if (sale.p === p) for (const account of t.accounts) {
      if (account.x === sale.x && sale.t >= account.t1 && sale.t <= account.t2 && !dressed(wardrobe, account.look)) return null;
    }
    const where = [...t.byName[n], ...t.byPass[p]];
    for (let i = 0; i < where.length; i++) for (let j = i + 1; j < where.length; j++) if (!together(where[i], where[j])) return null;
    for (const denial of t.denials) if (dressed(wardrobe, denial.look)) for (const stretch of where) {
      if (stretch[0] === denial.x && stretch[1] <= denial.t2 && stretch[2] >= denial.t1) return null;
    }
    return where;
  }

  // Give every loose sighting to someone it could describe, at a minute they could have been
  // there. Sightings only get in each other's way when they fall to the same person.
  function placeSightings(loose, guilty) {
    const options = [];
    for (const sight of loose) {
      const list = [];
      for (let n = 0; n < N; n++) {
        const b = bodyOf[n];
        if (b === sight.speaker || !dressed(wardrobes[b], sight.look)) continue;
        for (let minute = sight.from; minute <= sight.to; minute++) {
          const here = [sight.x, minute, minute];
          if (presence[n].every(stretch => together(stretch, here)) && (n !== guilty.n || guilty.was.every(stretch => together(stretch, here)))) list.push([n, here]);
        }
      }
      if (!list.length) return false;
      options.push(list);
    }
    options.sort((one, two) => one.length - two.length);
    const extra = presence.map(() => []);
    let patience = 20000;
    const fill = at => {
      if (at === options.length) return true;
      for (const [n, here] of options[at]) {
        // Out of patience: let the world stand. A world wrongly kept can only fail a case.
        if (--patience < 0) return true;
        if (!extra[n].every(stretch => together(stretch, here))) continue;
        extra[n].push(here);
        if (fill(at + 1)) return true;
        extra[n].pop();
      }
      return false;
    };
    return fill(0);
  }

  function judge() {
    if (++worlds > WORLD_LIMIT) { overflow = true; return; }
    for (const how of t.hows) {
      if (t.marks.some(mark => mark !== how)) continue;
      for (let n = 0; n < N; n++) {
        const p = passOf[n], b = bodyOf[n];
        if (onlyBody >= 0 && b !== onlyBody) continue;
        if (t.glimpsed.some(glimpse => !dressed(wardrobes[b], glimpse.look))) continue;
        if (t.left.some(look => !dressed(wardrobes[b], look))) continue;
        // A copy is of someone else's pass, and whoever did it was wherever the copy was read:
        // a keeper who took it describes them, and no keeper denies them there.
        if (t.copied.has(p)) continue;
        if (t.copies.some(copy => !presence[n].every(stretch => together(stretch, copy.stretch)))) continue;
        if (t.copies.some(copy => copy.paid && t.accounts.some(account => account.x === copy.stretch[0] && copy.stretch[1] >= account.t1 && copy.stretch[1] <= account.t2 && !dressed(wardrobes[b], account.look)))) continue;
        if (t.copies.some(copy => t.denials.some(denial => denial.x === copy.stretch[0] && copy.stretch[1] >= denial.t1 && copy.stretch[1] <= denial.t2 && dressed(wardrobes[b], denial.look)))) continue;
        if (t.access.some(register => register.how === how && !register.ids.includes(register.layer === 'n' ? n : p))) continue;
        // The tie: a row of every register shown must be theirs, and the rows must agree.
        let values = null;
        for (const register of t.ties) {
          const mine = register.rows.filter(row => row.id === (register.layer === 'n' ? n : p));
          const offered = new Map(mine.map(row => [row.v, row]));
          if (values === null) values = offered;
          else for (const value of [...values.keys()]) if (!offered.has(value)) values.delete(value);
        }
        if (values === null) values = new Map([...t.tieValues].map(value => [value, null]));
        for (const [value, row] of values) {
          const key = `${b}|${p}|${n}|${how}|${value}`;
          if (found.has(key)) continue;
          for (let start = opens; start + length - 1 <= closes; start++) {
            const act = [view.scene, start, start + length - 1];
            if (t.glimpsed.some(glimpse => glimpse.t < act[1] || glimpse.t > act[2])) continue;
            // What was taken is put away after it is taken.
            if (row && row.x && row.t - act[2] < gap(view.scene, row.x)) continue;
            if (!presence[n].every(stretch => together(stretch, act))) continue;
            if (!t.copies.every(copy => together(copy.stretch, act))) continue;
            const loose = t.sightings.filter(sight => sight.speaker !== b);
            if (!placeSightings(loose, { n, was: [act, ...t.copies.map(copy => copy.stretch)] })) continue;
            found.set(key, { body: b, pass: p, name: n, how, tie: value });
            break;
          }
          if (found.size >= limit) return;
        }
      }
    }
  }

  function assign(n) {
    if (overflow || found.size >= limit) return;
    if (n === N) { judge(); return; }
    for (let p = 0; p < N; p++) {
      if (spent.p[p]) continue;
      for (let b = 0; b < N; b++) {
        if (spent.b[b]) continue;
        const where = person(n, p, b);
        if (!where) continue;
        passOf[n] = p; bodyOf[n] = b; spent.p[p] = spent.b[b] = true; presence[n] = where;
        assign(n + 1);
        spent.p[p] = spent.b[b] = false;
        if (overflow || found.size >= limit) return;
      }
    }
  }
  assign(0);
  return { findings: [...found.values()], overflow, worlds };
}

const sameFinding = (a, b) => a.body === b.body && a.pass === b.pass && a.name === b.name && a.how === b.how && a.tie === b.tie;

/** Parties whose own account a keeper flatly denies, and what the records say of each. */
function caughtLying(view, manifest, records, finding) {
  const figures = new Map(manifest.figures.map(figure => [figure.id, figure.wardrobe]));
  const wardrobes = view.bodies.map(id => figures.get(id));
  const onlyThem = (look, body) => wardrobes.every((wardrobe, b) => dressed(wardrobe, look) === (b === body));
  const liars = [];
  for (const record of records) {
    if (record.kind !== 'said') continue;
    const body = record.f.s, denied = [];
    for (const stay of record.f.stays) {
      const denial = records.find(other => other.kind === 'absent' && other.f.x === stay.x && other.f.t1 <= stay.t2 && other.f.t2 >= stay.t1 && dressed(wardrobes[body], other.f.look));
      if (denial) denied.push({ stay, by: denial.id });
    }
    if (!denied.length) continue;
    const entry = { body, denied: denied.map(d => d.by), guilty: Boolean(finding) && finding.body === body, placed: true, cleared: true };
    if (!entry.guilty) {
      // A record that shows where they really were while they claimed to be elsewhere.
      entry.placed = denied.every(({ stay }) => records.some(other => {
        const f = other.f;
        if (other.kind === 'unit') return f.x !== stay.x && f.t >= stay.t1 && f.t <= stay.t2 && onlyThem(f.look, body);
        if (other.kind === 'seen') return f.x !== stay.x && f.t1 <= stay.t2 && f.t2 >= stay.t1 && onlyThem(f.look, body);
        if (other.kind === 'served') return f.x !== stay.x && onlyThem(f.look, body) && records.some(sale => sale.kind === 'sale' && sale.f.x === f.x && sale.f.t >= f.t1 && sale.f.t <= f.t2 && sale.f.t >= stay.t1 && sale.f.t <= stay.t2);
        return false;
      }));
      // Ruled out with every party's word set aside.
      const sober = records.filter(other => other.kind !== 'told');
      const result = survivors(view, manifest, sober, 1, body);
      entry.cleared = !result.overflow && result.findings.length === 0;
    }
    liars.push(entry);
  }
  return liars;
}

/**
 * Check a case from the player's side. Returns { ok, reasons, unique, finding, count,
 * fragile, unreachable, fileable, liars, worlds }. `reasons` is empty when the case is fair.
 */
export function check(view, manifest, options = {}) {
  const records = view.items, reasons = [];
  const all = survivors(view, manifest, records, 2);
  const unique = !all.overflow && all.findings.length === 1;
  const finding = unique ? all.findings[0] : null;
  if (all.overflow) reasons.push('too many possible worlds to settle');
  else if (!all.findings.length) reasons.push('no Finding is consistent with the records');
  else if (!unique) reasons.push('more than one Finding survives');

  // Take each record away in turn. The docket itself is always in the player's hands.
  const fragile = [];
  if (unique && options.removals !== false) for (const record of records) {
    if (record.brief) continue;
    const rest = survivors(view, manifest, records.filter(other => other !== record), 2);
    if (rest.overflow || rest.findings.length !== 1 || !sameFinding(rest.findings[0], finding)) fragile.push(record.id);
  }
  if (fragile.length) reasons.push(`the case turns on single records: ${fragile.join(', ')}`);

  // What each record needs first must lead back to the docket.
  const byId = new Map(records.map(record => [record.id, record]));
  const reached = new Set(records.filter(record => record.brief).map(record => record.id));
  for (let grew = true; grew;) {
    grew = false;
    for (const record of records) if (!reached.has(record.id) && record.needs.every(id => reached.has(id) && byId.has(id))) { reached.add(record.id); grew = true; }
  }
  const unreachable = records.filter(record => !reached.has(record.id)).map(record => record.id);
  if (unreachable.length) reasons.push(`records that cannot be reached: ${unreachable.join(', ')}`);

  // The Finding is filed from cards, and each card comes from a record.
  let fileable = false;
  if (finding) {
    const held = new Set(records.filter(record => reached.has(record.id)).flatMap(record => record.cards));
    const wanted = [`b${finding.body}`, `p${finding.pass}`, `n${finding.name}`, `how:${finding.how}`, `tie:${finding.tie}`];
    fileable = wanted.every(id => held.has(id) && view.cards.some(card => card.id === id));
    if (!fileable) reasons.push('the Finding cannot be filed from the cards the records give');
  }

  const liars = caughtLying(view, manifest, records, finding);
  for (const liar of liars) {
    if (!liar.placed) reasons.push(`a party caught lying is not placed elsewhere by any record: b${liar.body}`);
    if (!liar.cleared) reasons.push(`a party caught lying is not ruled out by records alone: b${liar.body}`);
  }
  return { ok: reasons.length === 0, reasons, unique, finding, count: all.findings.length, fragile, unreachable, fileable, liars, worlds: all.worlds };
}

/** Every Finding the records allow, up to `limit`. For tests and diagnosis. */
export function possibleFindings(view, manifest, limit = 50) {
  return survivors(view, manifest, view.items, limit);
}
