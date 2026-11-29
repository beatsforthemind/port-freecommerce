/**
 * The case generator. One seed, one station manifest and one difficulty give one case, the
 * same every time.
 *
 * A case is built proof first:
 *   1. setting  the frame, the scene, the hour, how it was done
 *   2. stops    the places this case uses
 *   3. cast     the parties, drawn from the figures who walk the station today, around what
 *               the scene glimpse will show
 *   4. plan     who did it, and for each innocent two independent ways of being ruled out
 *   5. time     everyone's movements last shift, laid out around the plan on the baked
 *               walking times (built to fit, never drawn and rejected)
 *   6. pool     every record the truth supports, each seen by one layer: pass, body or name
 *   7. reveal   the records the player gets: enough for the solver to prove the answer, and
 *               to prove it again with any single record missing
 *   8. words    the text of each record
 * and then the separate checker (check.js) decides whether it ships.
 *
 * Three things are layered on that. The scene is physical: what was done shows on the fixture,
 * and whoever did it left something behind. On harder levels they may have carried a copy of
 * another party's pass, read as a second issue. And today's readers read whoever walks within
 * reach of them, which joins a pass to a body for a party whose walk passes one.
 *
 * Each stage draws from its own stream of chance, so a change to one cannot disturb another.
 * Places and figures are named by id; nothing here knows a coordinate.
 */
import { stream } from './rng.js';
import { stationOf, LOOK_KEYS, wears } from './station.js';
import { FRAMES, LEVELS, JOINS } from './data/frames.js';
import { GIVEN, FAMILY, PASS_LETTERS } from './data/names.js';
import { GOODS } from './data/phrases.js';
import { solve } from './solve.js';
import { check } from './check.js';
import { compose } from './text.js';
import { playerView } from './view.js';

/** Bumped whenever the same seed would give a different case. Saves carry it. */
export const CASE_VERSION = 2;

const HORIZON = 90, MIN_STAY = 4, MAX_STAY = 12;
const READERS = new Set(['terminal', 'gate', 'escalator']);
const TILLS = new Set(['shop', 'stall']);
// The kinds of record a solver reasons from. The rest are statements and the docket.
const REASONED = new Set(['ping', 'sale', 'served', 'seen', 'unit', 'told', 'duty', 'booking', 'watch', 'glimpse', 'trace', 'mark', 'access', 'tie']);
const BLURRED = new Set(['served', 'seen', 'unit', 'told']);
const ORDER = ['claim', 'names', 'passes', 'figures', 'mark', 'glimpse', 'trace', 'access', 'tie', 'booking', 'duty', 'ping', 'sale', 'served', 'seen', 'absent', 'unit', 'watch', 'shy', 'said', 'amend', 'told'];
// What can be left behind at a scene and still say what its owner wears.
const LEAVABLE = ['colour', 'armband', 'pack'];

const pickLook = (wardrobe, keys) => Object.fromEntries(LOOK_KEYS.filter(key => keys.includes(key)).map(key => [key, wardrobe[key]]));
const signature = wardrobe => LOOK_KEYS.map(key => wardrobe[key]).join('/');
const subsets = size => size === 1 ? LOOK_KEYS.map(key => [key]) : LOOK_KEYS.flatMap((key, i) => LOOK_KEYS.slice(i + 1).flatMap(other => size === 2 ? [[key, other]] : LOOK_KEYS.slice(LOOK_KEYS.indexOf(other) + 1).map(third => [key, other, third])));

// ---------- 1. setting ----------
function drawSetting(r, station, level, options) {
  const frame = FRAMES[options.frame || r.pick(Object.keys(FRAMES))];
  let variant = null, candidates = [];
  for (const scene of r.shuffle(frame.scenes)) {
    candidates = station.places.filter(place => place.kind === scene.kind && (!scene.trades || scene.trades.includes(place.trade)) && (!scene.deck || place.deck === scene.deck) && place.id !== station.claimsOffice);
    if (candidates.length) { variant = scene; break; }
  }
  if (!variant) return null;
  const scene = r.pick(candidates);
  const how = r.pick(frame.hows), minutes = r.range(how.minutes[0], how.minutes[1]);
  const length = Math.max(minutes + 5, r.range(level.period[0], level.period[1]));
  const opens = r.range(30, 38), closes = opens + length - 1, start = r.range(opens, closes - minutes + 1);
  // Goods go missing from premises with posted hours after they close. Anywhere else, any hour of the working day.
  const posted = frame.id === 'theft' && Array.isArray(scene.hours);
  const hours = [];
  for (let base = 0; base < 1440; base += 30) {
    let shut = true;
    for (let m = opens; m <= closes && shut; m++) shut = !station.openAt(scene.id, base + m);
    if (posted ? shut : base >= 360 && base <= 1320) hours.push(base);
  }
  if (!hours.length) return null;
  return { frame, variant, scene: scene.id, how, minutes, span: [opens, closes], start, clock: r.pick(hours) };
}

// ---------- 2. stops ----------
function drawStops(r, station, setting, level) {
  const { scene, clock, frame } = setting, walk = station.walk;
  const open = id => { for (let m = 0; m < HORIZON; m += 5) if (!station.openAt(id, clock + m)) return false; return station.openAt(id, clock + HORIZON - 1); };
  const far = id => walk(id, scene) >= 2 && walk(scene, id) >= 2;
  const usable = station.places.filter(place => place.id !== scene && place.id !== station.claimsOffice);
  const staffed = r.shuffle(usable.filter(place => place.staffed && open(place.id)).map(place => place.id));
  const distant = staffed.filter(far).slice(0, 2);
  const counters = [...distant, ...staffed.filter(id => !distant.includes(id)).slice(0, level.parties > 4 ? 2 : 1)];
  const tills = r.sample(usable.filter(place => !place.staffed && TILLS.has(place.kind) && open(place.id)).map(place => place.id), 2);
  // People pass a reader at a terminal or a gate, and wait where the public may sit or stand.
  const readers = r.sample(usable.filter(place => place.kind === 'terminal' || place.kind === 'gate').map(place => place.id), 2);
  const rests = r.sample(usable.filter(place => place.kind === 'public').map(place => place.id), 2);
  const custody = frame.tie.trades ? r.shuffle(usable.filter(place => frame.tie.trades.includes(place.trade) && open(place.id)).map(place => place.id)) : [];
  const offices = r.shuffle(station.places.filter(place => place.trade === 'office').map(place => place.id));
  const terminals = r.shuffle(station.places.filter(place => place.kind === 'terminal').map(place => place.id));
  if (counters.length < 2 || !readers.length || !offices.length || !terminals.length) return null;
  return { counters, tills, readers, custody, offices, terminals, all: [...new Set([...counters, ...tills, ...readers, ...rests])], open, far, usable: usable.map(place => place.id) };
}

// ---------- 3. cast ----------
function drawCast(r, station, level, setting) {
  const N = level.parties;
  const pool = r.shuffle(station.manifest.figures.filter(figure => figure.group === 'resident' || figure.group === 'commuter'));
  const guilty = pool[0];
  const alikeWanted = r.range(level.alike[0], Math.min(level.alike[1], N - 2));
  let cast = null, glimpse = null;
  for (const keys of r.shuffle([...subsets(1), ...subsets(2)])) {
    const look = pickLook(guilty.wardrobe, keys), taken = new Set([signature(guilty.wardrobe)]), alike = [], unlike = [];
    for (const figure of pool.slice(1)) {
      if (taken.has(signature(figure.wardrobe))) continue;
      const list = wears(figure.wardrobe, look) ? alike : unlike;
      if (list.length < (list === alike ? alikeWanted : N - 1 - alikeWanted)) { list.push(figure); taken.add(signature(figure.wardrobe)); }
    }
    if (alike.length === alikeWanted && unlike.length === N - 1 - alikeWanted) { cast = [guilty, ...alike, ...unlike]; glimpse = look; break; }
  }
  if (!cast) return null;
  const given = r.sample(GIVEN, N + 2), family = r.sample(FAMILY, N + 2);
  const codes = new Set();
  while (codes.size < N + 1) codes.add(`${PASS_LETTERS[r.int(PASS_LETTERS.length)]}${PASS_LETTERS[r.int(PASS_LETTERS.length)]}-${r.range(1000, 9999)}`);
  const passes = [...codes];
  const people = r.shuffle(cast.map((figure, i) => ({ figure: figure.id, look: figure.wardrobe, guilty: i === 0, alike: i === 0 || wears(figure.wardrobe, glimpse) })))
    .map((person, k) => ({ ...person, name: `${given[k]} ${family[k]}`, family: family[k], pass: passes[k] }));
  // The smallest description that picks each party out from the others.
  for (const person of people) {
    for (let size = 1; size <= LOOK_KEYS.length && !person.mark; size++) {
      const sets = size <= 3 ? r.shuffle(subsets(size)) : [LOOK_KEYS.slice(0, size)];
      for (const keys of sets) {
        const look = pickLook(person.look, keys);
        if (people.every(other => other === person || !wears(other.look, look))) { person.mark = look; break; }
      }
    }
    if (!person.mark) person.mark = pickLook(person.look, LOOK_KEYS);
  }
  // What whoever did it left at the scene: one more thing they wear, which the glimpse did not
  // show and which at least one other party wears too.
  const culprit = people.find(person => person.guilty);
  const shares = key => people.some(person => !person.guilty && person.look[key] === culprit.look[key]);
  const telling = key => people.some(person => !person.guilty && person.alike && person.look[key] !== culprit.look[key]);
  const left = r.shuffle(LEAVABLE.filter(key => !(key in glimpse) && (key === 'colour' || (key === 'armband' ? culprit.look.armband !== 'none' : culprit.look.pack)) && shares(key)))
    .sort((a, b) => Number(telling(b)) - Number(telling(a)))[0];
  const trace = left ? { [left]: culprit.look[left] } : null;
  for (const person of people) person.traced = !trace || wears(person.look, trace);
  // The order of each docket list is its own, and none of them follows guilt.
  const rank = (list, k) => list.indexOf(k);
  const indices = people.map((_person, k) => k);
  const bodies = r.shuffle(indices);
  const byPass = [...indices].sort((a, b) => people[a].pass < people[b].pass ? -1 : 1);
  const byName = [...indices].sort((a, b) => `${people[a].family} ${people[a].name}` < `${people[b].family} ${people[b].name}` ? -1 : 1);
  people.forEach((person, k) => { person.b = rank(bodies, k); person.p = rank(byPass, k); person.n = rank(byName, k); });
  const cast_ids = new Set(people.map(person => person.figure));
  const extra = { claimant: `${given[N]} ${family[N]}`, victim: null };
  if (setting.frame.id === 'killing') {
    const figure = pool.find(candidate => !cast_ids.has(candidate.id));
    extra.victim = { name: `${given[N + 1]} ${family[N + 1]}`, pass: passes[N], figure: figure.id };
  }
  return { people, glimpse, trace, extra, order: { bodies, byPass, byName } };
}

// ---------- 4. plan ----------
// A record at minute t, at a place `out` minutes from the scene and `back` minutes from it on
// the return, rules out every start from t - length - back + 2 to t + out - 1. These lists
// are the fewest minutes whose records rule out every start the claim allows.
function coverForward(firstStart, lastStart, length, out, back) {
  const list = [];
  for (let a = firstStart; a <= lastStart;) { const t = a + length + back - 2; list.push(t); a = t + out; }
  return list;
}
function coverBackward(firstStart, lastStart, length, out, back) {
  const list = [];
  for (let a = lastStart; a >= firstStart;) { const t = a - out + 1; list.unshift(t); a = t - length - back + 1; }
  return list;
}

function drawPlan(r, station, level, setting, stops, cast) {
  const { people } = cast, N = people.length, walk = station.walk, { scene, minutes, span, frame } = setting;
  const firstStart = span[0], lastStart = span[1] - minutes + 1;
  const culprit = people.findIndex(person => person.guilty);
  const innocents = people.map((_person, k) => k).filter(k => k !== culprit);
  const holders = new Set([culprit, ...r.sample(innocents, r.range(1, N - 2))]);
  const owners = new Set([culprit, ...r.sample(innocents, frame.tie.trades ? r.range(1, Math.min(2, N - 2)) : r.range(1, N - 2))]);
  const liar = level.liars ? r.pick(innocents) : -1;
  // On harder levels the one who did it may carry a copy of another party's pass, and have it
  // read at a post near the scene on the way in.
  let fraud = null;
  if (level.fraud && r.chance(level.fraud, 6)) {
    const posts = station.places.filter(place => READERS.has(place.kind) && place.id !== scene).map(place => place.id).sort((a, b) => walk(a, scene) - walk(b, scene));
    if (posts.length) fraud = { mark: r.pick(innocents), reader: r.pick(posts.slice(0, 3)) };
  }
  const taken = new Set();
  people.forEach((person, k) => { person.holder = holders.has(k); person.owner = owners.has(k); person.liar = k === liar; person.copied = Boolean(fraud) && fraud.mark === k; person.routes = []; person.alibi = null; person.custody = null; });
  let timed = 0;
  const turn = r.shuffle(innocents);
  for (const k of turn) {
    const person = people[k];
    if (!person.alike) person.routes.push('look');
    if (!person.holder) person.routes.push('access');
    if (!person.owner) person.routes.push('tie');
    if (!person.traced) person.routes.push('trace');
    if (person.copied) person.routes.push('copied');
    // Records of where they were: by pass, by body, or by a signed duty sheet. Someone with a
    // private errand to hide was not on duty.
    const kinds = r.shuffle(person.liar ? ['pass', 'body'] : ['pass', 'body', 'duty']);
    let want = Math.max(0, 2 - person.routes.length);
    if (person.liar) want = Math.max(want, 1);
    else if (want === 0 && (r.chance(1, 3) || (timed === 0 && k === turn[turn.length - 1]))) want = 1;
    const chosen = kinds.slice(0, want);
    if (!chosen.length) continue;
    timed++;
    person.routes.push(...chosen);
    // Somewhere at least two minutes from the scene, where the right kind of record is made.
    const fits = id => stops.far(id) && !taken.has(id) && (!chosen.includes('pass') || READERS.has(station.place(id).kind) || (TILLS.has(station.place(id).kind) && stops.open(id)));
    const staffed = stops.counters.filter(fits), listed = stops.all.filter(fits);
    const anywhere = () => r.shuffle(stops.usable.filter(fits))[0];
    const x = staffed.length && r.chance(2, 3) ? r.pick(staffed) : listed.length ? r.pick(listed) : anywhere();
    if (!x) return null;
    taken.add(x);
    if (!stops.all.includes(x)) stops.all.push(x);
    const out = walk(x, scene), back = walk(scene, x), needed = [];
    const alibi = { x, pass: null, body: null, duty: null };
    if (chosen.includes('pass')) needed.push(...(alibi.pass = coverForward(firstStart, lastStart, minutes, out, back)));
    if (chosen.includes('body')) needed.push(...(alibi.body = coverBackward(firstStart, lastStart, minutes, out, back)));
    if (chosen.includes('duty')) {
      const a = firstStart + minutes + back - 3, b = lastStart - out + 2;
      alibi.duty = [Math.min(a, b), Math.max(a, b)];
      needed.push(...alibi.duty);
    }
    alibi.from = Math.max(0, Math.min(...needed) - r.range(1, 3));
    alibi.to = Math.min(HORIZON - 1, Math.max(...needed) + r.range(1, 3));
    // A duty sheet is signed for the whole post, not for the minutes that happen to matter.
    if (alibi.duty) alibi.duty = [alibi.from, alibi.to];
    person.alibi = alibi;
  }
  // What ties a party to the act afterwards: a parcel in custody, or an open dealing.
  const refs = new Set();
  const ref = letter => { for (;;) { const code = `${letter}-${r.range(100, 999)}`; if (!refs.has(code)) { refs.add(code); return code; } } };
  if (frame.tie.trades) {
    const desks = stops.custody.filter(id => !taken.has(id) && id !== scene);
    if (desks.length < owners.size) return null;
    [...owners].forEach((k, i) => { people[k].custody = { x: desks[i], ref: ref('T'), value: desks[i] }; });
  } else {
    const kinds = r.shuffle(frame.tie.kinds);
    [...owners].forEach((k, i) => { people[k].dealing = { kind: kinds[i][0], ref: ref('D'), value: kinds[i][0] }; });
  }
  return { culprit, liar, fraud, firstStart, lastStart };
}

// ---------- 5. time ----------
function drawTime(r, station, setting, stops, cast, plan) {
  const { people } = cast, walk = station.walk, { scene, minutes, span, start } = setting;
  const visitable = stops.all.filter(id => id !== scene), staffed = new Set(stops.counters);
  for (const person of people) {
    const pins = [];
    if (person.guilty) {
      if (plan.fraud) {
        const post = plan.fraud.reader, to = start - walk(post, scene) - r.range(0, 1), from = to - r.range(0, 1);
        if (from < 0) return false;
        pins.push({ x: post, from, to, tag: 'approach' });
      }
      pins.push({ x: scene, from: start, to: start + minutes - 1, tag: 'act' });
    }
    if (person.alibi) pins.push({ x: person.alibi.x, from: person.alibi.from, to: person.alibi.to, tag: 'alibi', pass: person.alibi.pass, body: person.alibi.body });
    if (person.custody) {
      const desk = person.custody.x;
      const arrive = person.guilty ? start + minutes - 1 + walk(scene, desk) + r.range(0, 4)
        : person.alibi ? person.alibi.to + walk(person.alibi.x, desk) + r.range(0, 6)
          : r.range(span[0] + minutes + walk(scene, desk), span[1] + 10);
      const stay = { x: desk, from: arrive, to: arrive + r.range(1, 3), tag: 'custody' };
      person.custody.t = r.range(stay.from, Math.min(stay.to, stay.from + 1));
      pins.push(stay);
    }
    // Free time between the fixed stays: visits to this case's places, the counters with keepers first.
    const stays = [], met = new Set();
    let before = null, counterVisits = 2;
    for (const pin of [...pins, null]) {
      const dest = pin ? pin.x : null, until = pin ? pin.from : HORIZON;
      let from = before ? before.x : null, clock = before ? before.to : -1, last = null;
      for (let visit = 0; visit < 5; visit++) {
        const arrival = x => from === null ? 0 : clock + walk(from, x);
        const latest = x => dest === null ? HORIZON - 1 : until - walk(x, dest);
        const options = visitable.filter(x => x !== from && x !== dest && latest(x) - arrival(x) + 1 >= MIN_STAY);
        if (!options.length) break;
        const wanted = counterVisits > 0 ? options.filter(x => staffed.has(x) && !met.has(x)) : [];
        const x = r.pick(wanted.length ? wanted : options);
        const arrive = arrival(x) + (from !== null && latest(x) - arrival(x) >= MIN_STAY && r.chance(1, 3) ? 1 : 0);
        last = { stay: { x, from: arrive, to: Math.min(latest(x), arrive + r.range(MIN_STAY - 1, MAX_STAY - 1)), tag: 'visit' }, latest: latest(x) };
        stays.push(last.stay);
        if (staffed.has(x)) { counterVisits--; met.add(x); }
        from = x; clock = last.stay.to;
      }
      // Nobody leaves before they need to.
      if (last) last.stay.to = last.latest;
      if (pin) { stays.push(pin); if (staffed.has(pin.x)) met.add(pin.x); }
      before = pin;
    }
    // The truth must obey the station: every move takes at least the baked walking time.
    for (let i = 0; i < stays.length; i++) {
      const stay = stays[i], earlier = stays[i - 1];
      if (stay.from > stay.to || stay.from < 0 || stay.to >= HORIZON) return false;
      if (earlier && stay.from - earlier.to < walk(earlier.x, stay.x)) return false;
    }
    person.stays = stays;
  }
  return true;
}

// ---------- 6. pool ----------
function drawPool(r, station, level, setting, stops, cast, plan, options) {
  const { people, glimpse } = cast, N = people.length, { scene, minutes, span, start, frame, how, clock } = setting;
  const pool = [];
  const add = (kind, f, about, bundle, extra = {}) => { const entry = { kind, f, about, bundle, ...extra }; pool.push(entry); return entry; };
  const unit = () => r.int(station.units.length || 1);
  const someLook = person => pickLook(person.look, r.sample(LOOK_KEYS, r.range(1, 2)));
  // What a witness says of someone: enough to pick them out, or on harder levels one thing only.
  const noticed = person => r.chance(level.vague, 6) ? pickLook(person.look, [r.pick(LOOK_KEYS)]) : { ...person.mark };
  // What the keeper who took a copied pass noticed of the customer: one thing, and not one that picks them out.
  const glanced = person => {
    const keys = r.shuffle(LOOK_KEYS.filter(key => people.some(other => other !== person && other.look[key] === person.look[key])));
    const key = keys.find(other => !(other in glimpse) && !(cast.trace && other in cast.trace)) || keys[0];
    return key ? pickLook(person.look, [key]) : { ...glimpse };
  };
  const copiedPass = plan.fraud ? people[plan.fraud.mark].p : -1;
  const tradingAt = (x, stay) => { for (let m = stay.from; m <= stay.to; m++) if (!station.openAt(x, clock + m)) return false; return TILLS.has(station.place(x).kind); };

  // What everyone tells the Examiner, and where it is false.
  const lies = [];
  people.forEach((person, k) => {
    person.hidden = null;
    if (!person.guilty && !person.liar) return;
    const act = person.stays.findIndex(stay => stay.tag === (person.guilty ? 'act' : 'alibi'));
    let end = act;
    while (person.stays[end + 1] && person.stays[end + 1].tag === 'custody') end++;
    // Where the copy was used is left out of the account too: the post by the scene, and the till before it.
    let first = act;
    if (person.guilty && plan.fraud && person.stays[act - 1] && person.stays[act - 1].tag === 'approach') {
      first--; person.stays[first].copy = true;
      const before = person.stays[first - 1];
      if (before && before.tag === 'visit' && tradingAt(before.x, before) && r.chance(2, 3)) { first--; before.copy = true; }
    }
    const earlier = person.stays[first - 1], later = person.stays[end + 1];
    const hidden = [earlier ? earlier.to + 1 : 0, later ? later.from - 1 : HORIZON - 1];
    const been = new Set(person.stays.map(stay => stay.x));
    const counters = station.places.filter(place => place.staffed && !been.has(place.id) && place.id !== scene && stops.open(place.id)).map(place => place.id);
    const listed = counters.filter(id => stops.counters.includes(id));
    const x = listed.length ? r.pick(listed) : r.pick(counters);
    const real = person.stays[act];
    const from = Math.max(hidden[0], Math.min(real.from, span[0] - r.range(1, 3))), to = Math.min(hidden[1], Math.max(real.to, span[1] + r.range(1, 3)));
    person.hidden = hidden;
    person.lie = { x, t1: from, t2: to };
    lies.push({ who: person.b, k, x, t1: from, t2: to });
  });
  const been = person => new Set(person.stays.map(stay => stay.x));
  people.forEach((person, k) => {
    const told = [];
    if (person.lie) told.push({ ...person.lie });
    for (const stay of person.stays) {
      if (stay.tag === 'act' || stay.to < span[0] - 14 || stay.from > span[1] + 14) continue;
      if (person.hidden && stay.from <= person.hidden[1] && stay.to >= person.hidden[0]) continue;
      // A careful liar does not claim two places they could not have walked between.
      if (person.lie && (stay.to < person.lie.t1 ? person.lie.t1 - stay.to < station.walk(stay.x, person.lie.x) : stay.from - person.lie.t2 < station.walk(person.lie.x, stay.x))) continue;
      told.push({ x: stay.x, t1: stay.from, t2: stay.to });
    }
    // An account covers the hour around the claim: the four stays nearest its middle, a lie always among them.
    const distance = stay => person.lie && stay.x === person.lie.x && stay.t1 === person.lie.t1 ? -1 : Math.abs(stay.t1 + stay.t2 - span[0] - span[1]);
    const account = told.sort((a, b) => distance(a) - distance(b) || a.t1 - b.t1).slice(0, 4).sort((a, b) => a.t1 - b.t1);
    person.said = add('said', { s: person.b, stays: account }, k, 'base');
    if (!person.lie) return;
    const denial = add('absent', { x: person.lie.x, t1: person.lie.t1, t2: person.lie.t2, look: person.mark }, k, 'base', { liar: k });
    // Pressed with the keeper's denial, a party gives a second account in the same words. An
    // innocent with an errand to hide now says where they were. The one who did it names
    // somewhere open and unstaffed, where nobody can say otherwise.
    let second = null;
    if (person.guilty) {
      const others = account.filter(stay => stay.x !== person.lie.x || stay.t1 !== person.lie.t1);
      const walkable = x => others.every(stay => stay.t2 < person.lie.t1 ? person.lie.t1 - stay.t2 >= station.walk(stay.x, x) : stay.t1 - person.lie.t2 >= station.walk(x, stay.x));
      const open = station.places.filter(place => place.kind === 'public' && place.id !== scene && !been(person).has(place.id)).map(place => place.id);
      const x = r.pick(open.filter(walkable).length ? open.filter(walkable) : open);
      second = { x, t1: person.lie.t1, t2: person.lie.t2 };
    } else second = { x: person.alibi.x, t1: person.alibi.from, t2: person.alibi.to };
    add('amend', { s: person.b, ...second }, k, 'base', { liar: k, denial });
  });

  // Pass layer: tills and readers.
  const sales = [];
  people.forEach((person, k) => {
    for (const stay of person.stays) {
      if (stay.tag === 'act' || stay.tag === 'custody') continue;
      const kind = station.place(stay.x).kind;
      // A copy reads as its original, in a second issue.
      if (stay.copy) {
        if (stay.tag === 'approach') add('ping', { p: copiedPass, x: stay.x, t: r.range(stay.from, stay.to), copy: true }, k, 'base');
        else sales.push({ k, stay, x: stay.x, t: r.range(stay.from, stay.to), planned: false, copy: true });
      } else if (tradingAt(stay.x, stay)) for (const t of stay.pass || [r.range(stay.from, stay.to)]) sales.push({ k, stay, x: stay.x, t, planned: Boolean(stay.pass) });
      else if (READERS.has(kind)) for (const t of stay.pass || [stay.from]) add('ping', { p: person.p, x: stay.x, t }, k, stay.pass ? `pass:${k}` : `ping:${pool.length}`);
    }
  });
  // Two parties never pay at one till in the same minute, so a keeper's account fits one sale.
  for (const sale of sales) {
    if (sale.planned) continue;
    for (let tries = 0; tries < 6 && sales.some(other => other !== sale && other.x === sale.x && other.t === sale.t); tries++) sale.t = r.range(sale.stay.from, sale.stay.to);
  }
  const clear = sales.filter(sale => sale.planned || !sales.some(other => other !== sale && other.x === sale.x && other.t === sale.t));
  const accounts = [];
  for (const sale of clear) {
    const person = people[sale.k], place = station.place(sale.x), goods = GOODS[place.trade] || GOODS.other;
    const keeper = place.staffed, route = sale.copy ? 'base' : sale.planned ? `pass:${sale.k}` : keeper ? `till:${sale.k}:${accounts.length}` : `sale:${pool.length}`;
    const entry = add('sale', { p: sale.copy ? copiedPass : person.p, x: sale.x, t: sale.t, goods: r.pick(goods), ...(sale.copy ? { copy: true } : {}) }, sale.k, route);
    if (!keeper) continue;
    // The keeper remembers the customer, roughly when, and no other party's sale falls in that span.
    let t1 = Math.max(sale.stay.from, sale.t - r.range(1, 3)), t2 = Math.min(sale.stay.to, sale.t + r.range(1, 3));
    for (const other of clear) if (other.x === sale.x && other.k !== sale.k) { if (other.t < sale.t) t1 = Math.max(t1, other.t + 1); else t2 = Math.min(t2, other.t - 1); }
    accounts.push(add('served', { x: sale.x, t1, t2, look: sale.copy ? glanced(person) : noticed(person) }, sale.k, sale.copy ? `copy:${accounts.length}` : sale.planned ? `till:${sale.k}:${accounts.length}` : route, { sale: entry }));
  }

  // Body layer: keepers, service units and the parties themselves.
  people.forEach((person, k) => {
    for (const stay of person.stays) {
      if (stay.tag === 'act') continue;
      const place = station.place(stay.x), alibi = stay.tag === 'alibi';
      if (place.staffed) {
        const m = r.range(stay.from, stay.to);
        add('seen', { x: stay.x, t1: Math.max(stay.from, m - 2), t2: Math.min(stay.to, m + 2), look: alibi ? { ...person.mark } : someLook(person) }, k, `seen:${pool.length}`);
      }
      if (stay.body) for (const t of stay.body) add('unit', { x: stay.x, t, look: { ...person.mark }, unit: unit() }, k, `body:${k}`);
      else if (stay.to - stay.from >= 4 && r.chance(1, 2)) add('unit', { x: stay.x, t: r.range(stay.from, stay.to), look: someLook(person), unit: unit() }, k, `unit:${pool.length}`);
      // The record that shows where someone with something to hide really was.
      if (alibi && person.liar) add('unit', { x: stay.x, t: r.range(Math.max(stay.from, person.lie.t1), Math.min(stay.to, person.lie.t2)), look: { ...person.mark }, unit: unit() }, k, 'base', { fixed: true });
    }
  });
  people.forEach((speaker, s) => people.forEach((other, j) => {
    if (s === j) return;
    for (const mine of speaker.stays) for (const theirs of other.stays) {
      if (mine.x !== theirs.x || mine.tag === 'act' || theirs.tag === 'act') continue;
      if (speaker.hidden && mine.from <= speaker.hidden[1] && mine.to >= speaker.hidden[0]) continue;
      const from = Math.max(mine.from, theirs.from), to = Math.min(mine.to, theirs.to);
      if (to - from >= 2) add('told', { s: speaker.b, x: mine.x, t1: from, t2: Math.min(to, from + 4), look: noticed(other) }, j, `told:${pool.length}`, { speaker: s });
    }
  }));

  // Name layer: bookings and duty sheets. Every party is booked somewhere.
  people.forEach((person, k) => {
    add('booking', { n: person.n, p: person.p }, k, `book:${k}`, { at: stops.offices[k % stops.offices.length] });
    if (person.alibi && person.alibi.duty) add('duty', { n: person.n, x: person.alibi.x, t1: person.alibi.duty[0], t2: person.alibi.duty[1] }, k, `duty:${k}`);
    // Today a reader reads whoever walks within reach of it, and anyone with something to hide goes unread.
    const posts = options.reader ? station.figure(person.figure).readers || [] : [];
    if (posts.length && (person.guilty || person.liar)) add('shy', { b: person.b, x: posts[0][0] }, k, 'base', { at: posts[0][0] });
    else if (posts.length) add('watch', { p: person.p, b: person.b, x: posts[0][0] }, k, 'base', { at: posts[0][0] });
  });

  // The scene: two records of how it was done, and what a passing unit saw of who did it.
  add('mark', { how: how.id, form: 'log' }, -1, 'base', { at: scene });
  add('mark', { how: how.id, form: 'note' }, -1, 'base', { at: scene });
  // What the scene itself shows to someone who stands at it: the fixture, and what was left behind.
  add('mark', { how: how.id, form: 'sight' }, -1, 'base', { at: scene });
  if (cast.trace) add('trace', { form: 'look', look: { ...cast.trace } }, -1, 'base', { at: scene });
  if (plan.fraud) add('trace', { form: 'card', p: copiedPass }, -1, 'base', { at: scene });
  add('glimpse', { x: scene, t: r.range(start, start + minutes - 1), look: { ...glimpse }, unit: unit() }, -1, 'base', { at: scene });
  // Registers, each kept twice: by name on paper and by pass at a reader.
  const sorted = list => [...list].sort((a, b) => a - b);
  const holders = people.filter(person => person.holder);
  add('access', { how: how.id, layer: 'n', ids: sorted(holders.map(person => person.n)) }, -1, 'base', { at: stops.offices[0] });
  add('access', { how: how.id, layer: 'p', ids: sorted(holders.map(person => person.p)) }, -1, 'base', { at: stops.terminals[0] });
  const owners = people.filter(person => person.custody || person.dealing);
  const row = (person, layer) => person.custody
    ? { id: person[layer], ref: person.custody.ref, v: person.custody.value, x: person.custody.x, t: person.custody.t }
    : { id: person[layer], ref: person.dealing.ref, v: person.dealing.value };
  const byRef = (a, b) => a.ref < b.ref ? -1 : 1;
  add('tie', { layer: 'n', rows: owners.map(person => row(person, 'n')).sort(byRef) }, -1, 'base', { at: stops.offices[stops.offices.length > 1 ? 1 : 0] });
  add('tie', { layer: 'p', rows: owners.map(person => row(person, 'p')).sort(byRef) }, -1, 'base', { at: stops.terminals[stops.terminals.length > 1 ? 1 : 0] });
  // One register for something that was not used: paper that proves nothing.
  let decoy = null;
  if (level.parties > 4) {
    decoy = r.pick(frame.hows.filter(other => other.id !== how.id));
    add('access', { how: decoy.id, layer: 'n', ids: sorted(r.sample(people, r.range(2, N - 1)).map(person => person.n)) }, -1, 'base', { at: stops.offices[0] });
  }
  const alleged = r.chance(1, 2) ? how.id : r.pick(frame.hows.filter(other => other.id !== how.id && (!decoy || other.id !== decoy.id))).id;
  return { pool, lies, alleged, decoy: decoy ? decoy.id : null };
}

// ---------- 7. reveal ----------
function reveal(r, station, level, setting, cast, plan, drawn, truth, options) {
  const { pool } = drawn, { people } = cast;
  const view = { parties: people.length, scene: setting.scene, span: setting.span, minutes: setting.minutes, looks: cast.order.bodies.map(k => people[k].look) };
  const shown = pool.map(entry => entry.bundle === 'base');
  let solves = 0;
  const proves = skip => {
    solves++;
    const result = solve(view, pool.filter((_entry, i) => shown[i] && i !== skip), station);
    const f = result.finding;
    return result.solved && f.body === truth.body && f.pass === truth.pass && f.name === truth.name && f.how === truth.how && f.tie === truth.tie;
  };
  // The first record whose loss would leave the answer unproved.
  const weakest = () => { for (let i = 0; i < pool.length; i++) if (shown[i] && REASONED.has(pool[i].kind) && !proves(i)) return i; return -1; };
  const bundles = new Map();
  pool.forEach((entry, i) => { if (entry.bundle !== 'base') { if (!bundles.has(entry.bundle)) bundles.set(entry.bundle, []); bundles.get(entry.bundle).push(i); } });
  const set = (name, value) => { for (const i of bundles.get(name)) shown[i] = value; };
  const kind = name => name.slice(0, name.indexOf(':'));
  const about = name => pool[bundles.get(name)[0]].about;

  // The planned proof: who holds which pass, one counter where each was served, and both of each innocent's ways out.
  // A party who can be watched at a reader today is joined there instead, and a keeper who took a copied pass is heard.
  const joined = new Set(pool.filter(entry => entry.kind === 'watch').map(entry => entry.about));
  for (const name of bundles.keys()) {
    const k = about(name), type = kind(name);
    if (type === 'book' || type === 'pass' || type === 'body' || type === 'duty' || type === 'copy') set(name, true);
    else if (type === 'till' && !joined.has(k)) { joined.add(k); set(name, true); }
  }
  const spare = () => r.shuffle([...bundles.keys()].filter(name => bundles.get(name).some(i => !shown[i])));
  if (!proves(-1)) {
    for (const name of spare()) { if (kind(name) !== 'till' && kind(name) !== 'told') continue; set(name, true); if (proves(-1)) break; }
    if (!proves(-1)) return { fail: 'unproved' };
  }
  // A second route: any single record may be missed.
  for (let repairs = 0; ; repairs++) {
    const weak = weakest();
    if (weak < 0) break;
    if (repairs >= 14) return { fail: 'fragile' };
    const person = pool[weak].about, candidates = spare();
    candidates.sort((a, b) => (about(a) === person ? 0 : 1) - (about(b) === person ? 0 : 1));
    let mended = false;
    for (const name of candidates) {
      const before = bundles.get(name).map(i => shown[i]);
      set(name, true);
      if (proves(weak)) { mended = true; break; }
      bundles.get(name).forEach((i, at) => { shown[i] = before[at]; });
    }
    if (!mended) return { fail: 'fragile' };
  }
  // Harder levels take back what the proof can spare, and blur what witnesses saw.
  const sound = () => proves(-1) && weakest() < 0;
  let trimmed = 0, blurred = 0;
  const removable = r.shuffle([...bundles.keys()].filter(name => bundles.get(name).every(i => shown[i] && !pool[i].fixed)));
  for (const name of removable.slice(0, level.trim)) {
    set(name, false);
    if (sound()) trimmed++; else set(name, true);
  }
  const sharp = r.shuffle(pool.map((_entry, i) => i).filter(i => shown[i] && BLURRED.has(pool[i].kind) && !pool[i].fixed && Object.keys(pool[i].f.look).length > 1));
  for (const i of sharp.slice(0, level.blur)) {
    const entry = pool[i], full = entry.f.look, drop = r.pick(Object.keys(full));
    entry.f = { ...entry.f, look: Object.fromEntries(Object.entries(full).filter(([key]) => key !== drop)) };
    // A blurred account of a sale must still be true of every sale it covers, and it is: it says less.
    if (sound()) blurred++; else entry.f = { ...entry.f, look: full };
  }
  // Paperwork that proves nothing new. The one who did it is on every register and so tends to
  // have the most written about them. How many of the others should have more is drawn at
  // even odds from none to all, and enough of them are given true records to make it so.
  // Counted as a reader would count it: every record about a party, and every register that lists them.
  const listings = people.map(person => pool.reduce((sum, entry, i) => !shown[i] ? sum : entry.kind === 'access' ? sum + (entry.f.ids.includes(person[entry.f.layer]) ? 1 : 0) : entry.kind === 'tie' ? sum + (entry.f.rows.some(row => row.id === person[entry.f.layer]) ? 1 : 0) : sum, 0));
  // A second account and a silent reader follow from having something to hide, and are not paperwork to be evened out.
  const count = k => listings[k] + pool.reduce((sum, entry, i) => sum + (shown[i] && entry.about === k && entry.kind !== 'amend' && entry.kind !== 'shy' ? 1 : 0), 0);
  const others = r.shuffle(people.map((_person, k) => k).filter(k => k !== plan.culprit));
  const ahead = others.filter(k => count(k) > count(plan.culprit)), behind = others.filter(k => !ahead.includes(k));
  let padded = 0;
  for (const k of behind.slice(0, Math.max(0, r.range(0, others.length) - ahead.length))) {
    const goal = count(plan.culprit) + r.range(level.spare[0], level.spare[1]);
    const loose = r.shuffle(pool.map((_entry, i) => i).filter(i => !shown[i] && pool[i].about === k && REASONED.has(pool[i].kind)));
    for (const i of loose) {
      if (count(k) >= goal) break;
      shown[i] = true; padded++;
      if (pool[i].sale && !shown[pool.indexOf(pool[i].sale)]) { shown[pool.indexOf(pool[i].sale)] = true; padded++; }
    }
  }
  // A keeper's account is asked for with the till line in hand.
  pool.forEach((entry, i) => { if (shown[i] && entry.sale) shown[pool.indexOf(entry.sale)] = true; });
  const final = solve(view, pool.filter((_entry, i) => shown[i]), station);
  return { shown, view, why: final.why, solves, trimmed, blurred, padded };
}

// ---------- assembly ----------
function assemble(seed, level, attempt, station, setting, stops, cast, plan, drawn, revealed, truth, options) {
  const { people } = cast, { pool } = drawn, { frame, how, scene } = setting;
  const placeRank = new Map(station.places.map((place, i) => [place.id, i]));
  const keeper = x => station.keeperOf(x);
  const located = pool.map((entry, i) => {
    if (!revealed.shown[i]) return null;
    const f = entry.f;
    const where = { ping: ['reader', f.x], sale: ['till', f.x], served: ['keeper', f.x], seen: ['keeper', f.x], absent: ['keeper', f.x], unit: ['unit', f.x], glimpse: ['unit', f.x], duty: ['paper', f.x], booking: ['paper', entry.at], watch: ['live', f.x], shy: ['live', f.x], trace: ['trace', entry.at], mark: [f.form === 'sight' ? 'trace' : 'scene', entry.at], access: [f.layer === 'n' ? 'paper' : 'reader', entry.at], tie: [f.layer === 'n' ? 'paper' : 'reader', entry.at], said: ['party', null], amend: ['party', null], told: ['party', null] }[entry.kind];
    const who = where[0] === 'keeper' ? keeper(where[1]) : where[0] === 'party' ? people[cast.order.bodies[f.s]].figure : null;
    const time = f.t ?? f.t1 ?? (f.rows && f.rows[0] && f.rows[0].t) ?? 0;
    return { entry, kind: entry.kind, src: where[0], at: where[1], who, f, time };
  }).filter(Boolean);
  // A fixed order, so that a record keeps its id from one run to the next.
  const keys = ({ kind, at, time, f }, i) => [ORDER.indexOf(kind), placeRank.get(at) ?? -1, time, f.s ?? f.p ?? f.n ?? f.b ?? -1, f.form === 'sight' || f.form === 'card' ? 2 : f.form === 'note' || f.layer === 'p' ? 1 : 0, f.how || '', i];
  const ranked = located.map((record, i) => ({ record, key: keys(record, i) }));
  ranked.sort((a, b) => { for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i] < b.key[i] ? -1 : 1; return 0; });
  located.splice(0, located.length, ...ranked.map(({ record }) => record));
  const order = cast.order;
  const bodies = order.bodies.map(k => people[k].figure), passes = order.byPass.map(k => people[k].pass), names = order.byName.map(k => people[k].name);
  const tieRows = pool.find(entry => entry.kind === 'tie').f.rows;
  const hows = [...new Set([how.id, drawn.alleged, drawn.decoy].filter(Boolean))].sort();
  const cards = [
    ...bodies.map((figure, i) => ({ id: `b${i}`, kind: 'body', value: figure })),
    ...passes.map((code, i) => ({ id: `p${i}`, kind: 'pass', value: code })),
    ...names.map((name, i) => ({ id: `n${i}`, kind: 'name', value: name })),
    ...hows.map(id => ({ id: `how:${id}`, kind: 'how', value: id })),
    ...[...new Set(tieRows.map(row => row.v))].sort().map(value => ({ id: `tie:${value}`, kind: 'tie', value })),
  ];
  const brief = (kind, f, grants) => ({ kind, brief: true, src: 'docket', at: station.claimsOffice, who: null, f, cards: grants });
  const lead = [
    brief('claim', { scene, t1: setting.span[0], t2: setting.span[1], minutes: setting.minutes, alleged: drawn.alleged }, [`how:${drawn.alleged}`]),
    brief('names', {}, names.map((_name, i) => `n${i}`)),
    brief('passes', {}, passes.map((_code, i) => `p${i}`)),
    brief('figures', {}, bodies.map((_figure, i) => `b${i}`)),
  ];
  const items = [...lead, ...located.map(({ entry, kind, src, at, who, f }) => {
    const grants = kind === 'mark' || kind === 'access' ? [`how:${f.how}`] : kind === 'tie' ? [...new Set(f.rows.map(row => `tie:${row.v}`))] : [];
    return { kind, brief: false, src, at, who, f, cards: grants, entry };
  })];
  items.forEach((item, i) => { item.id = `e${i + 1}`; });
  // What each record needs first: a keeper is asked about a sale or a claim already in hand,
  // and a party speaks of others only after accounting for themselves.
  const figuresItem = items.find(item => item.kind === 'figures').id;
  const idOf = entry => items.find(item => item.entry === entry).id;
  for (const item of items) {
    const entry = item.entry;
    item.needs = item.brief ? [] : item.kind === 'served' ? [idOf(entry.sale)]
      : item.kind === 'absent' ? [idOf(people[entry.liar].said)]
        : item.kind === 'told' ? [idOf(people[entry.speaker].said)]
          : item.kind === 'amend' ? [idOf(people[entry.liar].said), idOf(entry.denial)]
          : item.kind === 'said' ? [figuresItem] : [];
  }
  // Which party each record is really about: for auditing a case, never for the player.
  const about = {};
  for (const item of items) {
    if (item.entry && item.entry.about >= 0) about[item.id] = item.entry.about;
    delete item.entry;
  }
  const victim = cast.extra.victim, variant = setting.variant;
  const scenePlace = station.place(scene);
  const theft = frame.id === 'theft';
  const goods = theft ? truth.goods : null;
  const made = {
    v: CASE_VERSION, seed, level: level.id, frame: frame.id, options: { frame: options.frame || null, reader: Boolean(options.reader) },
    station: station.name, ref: truth.ref, clock: setting.clock, horizon: HORIZON,
    scene, sceneKind: variant.id, span: [...setting.span], minutes: setting.minutes, parties: people.length,
    bodies, passes, names, cards, items,
    subject: theft ? { item: goods[0], class: goods[1], claimant: cast.extra.claimant, keeper: scenePlace.staffed ? station.keeperOf(scene) : null } : { victim: victim.name, victimPass: victim.pass },
    // A killing's victim is gone from the crowd: the game hides this figure while the case is open.
    hide: victim ? victim.figure : null,
    staff: [...new Set(items.filter(item => item.src === 'keeper').map(item => item.who))].sort(),
    truth: {
      finding: { body: `b${truth.body}`, pass: `p${truth.pass}`, name: `n${truth.name}`, how: `how:${truth.how}`, tie: `tie:${truth.tie}` },
      culprit: plan.culprit, liar: plan.liar, start: setting.start,
      who: people.map(person => ({ body: person.b, pass: person.p, name: person.n })),
      stays: people.map(person => person.stays.map(stay => ({ x: stay.x, from: stay.from, to: stay.to, tag: stay.tag }))),
      lies: drawn.lies.map(lie => ({ body: lie.who, x: lie.x, t1: lie.t1, t2: lie.t2 })),
      routes: people.map(person => [...person.routes]),
      // A copied pass: whose it is, and the post where the copy was read on the way in.
      fraud: plan.fraud ? { mark: plan.fraud.mark, reader: plan.fraud.reader } : null,
      about,
    },
    meta: { attempt, solves: revealed.solves, trimmed: revealed.trimmed, blurred: revealed.blurred, padded: revealed.padded, pool: pool.length },
  };
  // The shape of the deduction, for telling cases apart: how each innocent's name, pass and body fall.
  const shape = people.filter(person => !person.guilty).map(person => `${revealed.why.n[person.n]}/${revealed.why.p[person.p]}/${revealed.why.b[person.b]}`).sort().join(' ');
  made.meta.shape = `${frame.id}|${variant.id}|${scenePlace.sector}|${plan.liar >= 0 ? 'liar' : 'none'}|${plan.fraud ? 'copy' : 'own'}|${shape}`;
  return made;
}

function attemptCase(seed, attempt, level, station, options) {
  const key = `${seed}:${level.id}:${options.frame || '*'}:${options.reader ? 'r' : '-'}:${attempt}`;
  const stage = name => stream(key, name);
  const setting = drawSetting(stage('setting'), station, level, options);
  if (!setting) return { fail: 'setting' };
  const stops = drawStops(stage('stops'), station, setting, level);
  if (!stops) return { fail: 'stops' };
  const cast = drawCast(stage('cast'), station, level, setting);
  if (!cast) return { fail: 'cast' };
  const plan = drawPlan(stage('plan'), station, level, setting, stops, cast);
  if (!plan) return { fail: 'plan' };
  if (!drawTime(stage('time'), station, setting, stops, cast, plan)) return { fail: 'time' };
  const drawn = drawPool(stage('pool'), station, level, setting, stops, cast, plan, options);
  const guilty = cast.people[plan.culprit], details = stage('details');
  const truth = { body: guilty.b, pass: guilty.p, name: guilty.n, how: setting.how.id, tie: (guilty.custody || guilty.dealing).value, ref: `${details.range(100, 999)}-${'ABCDEFGH'[details.int(8)]}`, goods: setting.frame.goods ? details.pick(setting.frame.goods) : null };
  const revealed = reveal(stage('reveal'), station, level, setting, cast, plan, drawn, truth, options);
  if (revealed.fail) return revealed;
  const made = assemble(seed, level, attempt, station, setting, stops, cast, plan, drawn, revealed, truth, options);
  compose(made, station, stage('words'));
  if (options.check !== false) {
    const verdict = check(playerView(made), station.manifest);
    if (!verdict.ok) return { fail: `checker: ${verdict.reasons[0]}` };
  }
  return { made };
}

/**
 * Generate the case for a seed. `options` may give { level, frame, reader, attempts, check, trace }:
 * `level` is easy, standard or hard; `frame` forces theft or killing; `reader: false` leaves
 * out what can only be watched at a reader today; `check: false` skips the
 * checker (for measuring it); `trace` is an array that receives the reason for every attempt
 * that was thrown away.
 */
export function generateCase(seed, manifest, options = {}) {
  const level = LEVELS[options.level || 'standard'];
  if (!level) throw new Error(`Unknown level: ${options.level}`);
  if (options.frame && !FRAMES[options.frame]) throw new Error(`Unknown frame: ${options.frame}`);
  const settled = { ...options, reader: options.reader ?? JOINS.reader.on };
  const station = stationOf(manifest), attempts = options.attempts || 12;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = attemptCase(seed, attempt, level, station, settled);
    if (result.made) return result.made;
    if (options.trace) options.trace.push(result.fail);
  }
  throw new Error(`No fair case for seed ${seed} at ${level.id} within ${attempts} attempts.`);
}
