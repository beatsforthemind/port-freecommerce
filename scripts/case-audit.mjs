// Audits a generated case against its own truth and against the station manifest. The checker
// (src/case/check.js) decides whether a case can be solved from the player's side; this asks
// the other question: is everything the case says actually true, and true of this station?
// Used by scripts/verify-cases.mjs and by the tests.
import { stationOf, plain } from '../src/case/index.js';

const dressed = (wardrobe, look) => Object.keys(look).every(key => wardrobe[key] === look[key]);

/** Every way a case contradicts its truth or the station. An empty list is a clean case. */
export function audit(made, manifest) {
  const station = stationOf(manifest), problems = [], T = made.truth, N = made.parties;
  const say = (item, what) => problems.push(`${item ? `${item.id} ${item.kind}: ` : ''}${what}`);
  const places = new Set(manifest.places.map(place => place.id));
  const who = { body: [], pass: [], name: [] };
  T.who.forEach((person, k) => { who.body[person.body] = k; who.pass[person.pass] = k; who.name[person.name] = k; });
  const wardrobe = k => station.figure(made.bodies[T.who[k].body]).wardrobe;
  const present = (k, x, m) => T.stays[k].some(stay => stay.x === x && stay.from <= m && stay.to >= m);
  const sometime = (k, x, from, to) => { for (let m = from; m <= to; m++) if (present(k, x, m)) return true; return false; };
  const throughout = (k, x, from, to) => { for (let m = from; m <= to; m++) if (!present(k, x, m)) return false; return true; };
  const parties = Array.from({ length: N }, (_unused, k) => k);

  // The cast: figures who walk the station today, each used once.
  if (new Set(made.bodies).size !== N || new Set(made.passes).size !== N || new Set(made.names).size !== N) say(null, 'the docket lists repeat');
  for (const id of made.bodies) if (!['resident', 'commuter'].includes(station.figure(id).group)) say(null, `${id} is not a figure who walks the station`);
  if (made.frame === 'killing' ? !made.hide || made.bodies.includes(made.hide) || !manifest.figures.some(figure => figure.id === made.hide) : made.hide !== null) say(null, 'the figure to hide is wrong for the frame');
  if (!places.has(made.scene)) say(null, 'the scene is not a place');

  // The truth obeys the station: every move takes at least the baked walking time.
  T.stays.forEach((stays, k) => stays.forEach((stay, i) => {
    if (!places.has(stay.x) || stay.from > stay.to || stay.from < 0 || stay.to >= made.horizon) say(null, `party ${k} has an impossible stay`);
    if (i && stay.from - stays[i - 1].to < station.walk(stays[i - 1].x, stay.x)) say(null, `party ${k} walks from ${stays[i - 1].x} to ${stay.x} faster than the station allows`);
    if ((stay.tag === 'act') !== (k === T.culprit && stay.x === made.scene)) say(null, `party ${k} is at the scene, or the act is misplaced`);
    if (stay.tag === 'approach' && (k !== T.culprit || !T.fraud || stay.x !== T.fraud.reader || !stays[i + 1] || stays[i + 1].tag !== 'act')) say(null, `party ${k} approaches the scene with a copy nobody made`);
    if (stay.tag === 'act' && (stay.from !== T.start || stay.to !== T.start + made.minutes - 1 || stay.from < made.span[0] || stay.to > made.span[1])) say(null, 'the act falls outside the claim');
  }));

  const finding = T.finding, culprit = T.who[T.culprit];
  if (finding.body !== `b${culprit.body}` || finding.pass !== `p${culprit.pass}` || finding.name !== `n${culprit.name}`) say(null, 'the Finding does not name the culprit');
  for (const id of Object.values(finding)) if (!made.cards.some(card => card.id === id)) say(null, `the Finding needs a card the case does not have: ${id}`);

  // A copied pass belongs to an innocent party, and its copy went where the culprit went.
  if (T.fraud && (T.fraud.mark === T.culprit || !T.routes[T.fraud.mark].includes('copied'))) say(null, 'the copied pass is the culprit\'s own, or its holder is not planned out by it');
  if (T.routes.some((routes, k) => routes.includes('copied') && (!T.fraud || T.fraud.mark !== k))) say(null, 'a party is planned out by a copy that was not made of their pass');
  const holder = f => f.copy ? T.culprit : who.pass[f.p];
  const readers = k => station.figure(made.bodies[T.who[k].body]).readers || [];
  const sales = made.items.filter(item => item.kind === 'sale');
  const saidBy = new Map(made.items.filter(item => item.kind === 'said').map(item => [item.f.s, item]));
  for (const item of made.items) {
    const f = item.f, about = T.about[item.id];
    if (item.at && !places.has(item.at)) say(item, 'found at an unknown place');
    if (item.src === 'trace' && item.at !== made.scene) say(item, 'a trace away from the scene');
    if (f.copy && (!T.fraud || who.pass[f.p] !== T.fraud.mark)) say(item, 'a second issue of a pass that was not copied');
    if (item.src === 'keeper') {
      if (!station.place(f.x).staffed) say(item, 'testimony from a place with nobody to give it');
      if (item.who !== station.keeperOf(f.x)) say(item, 'the keeper is not the figure who stands there');
    }
    if (item.src === 'party' && item.who !== made.bodies[f.s]) say(item, 'the speaker is not the figure it names');
    switch (item.kind) {
      case 'claim':
        if (f.scene !== made.scene || f.t1 !== made.span[0] || f.t2 !== made.span[1] || f.minutes !== made.minutes) say(item, 'the claim disagrees with the case');
        if (made.frame === 'theft' && Array.isArray(station.place(made.scene).hours)) for (let m = f.t1; m <= f.t2; m++) if (station.openAt(made.scene, made.clock + m)) { say(item, 'the premises were open while they are said to have stood unattended'); break; }
        break;
      case 'ping': case 'sale': {
        if (!present(holder(f), f.x, f.t)) say(item, f.copy ? 'the one who did it was not there with the copy' : 'the pass holder was not there');
        if (item.kind === 'sale' && (!['shop', 'stall'].includes(station.place(f.x).kind) || !station.openAt(f.x, made.clock + f.t))) say(item, 'a sale where or when nothing is sold');
        break;
      }
      case 'served': {
        const covered = sales.filter(sale => sale.f.x === f.x && sale.f.t >= f.t1 && sale.f.t <= f.t2);
        if (!covered.length) say(item, 'no sale in the span the keeper speaks of');
        for (const sale of covered) if (!dressed(wardrobe(holder(sale.f)), f.look)) say(item, 'the description is not true of the customer');
        if (!covered.some(sale => sale.id === item.needs[0])) say(item, 'asked about a sale it does not cover');
        break;
      }
      case 'seen': case 'unit': case 'told': {
        const from = f.t ?? f.t1, to = f.t ?? f.t2;
        if (about === undefined || !dressed(wardrobe(about), f.look) || !sometime(about, f.x, from, to)) say(item, 'the sighting is not true of anyone');
        if (item.kind === 'told' && (who.body[f.s] === about || !sometime(who.body[f.s], f.x, from, to))) say(item, 'the speaker could not have seen it');
        if (item.kind === 'unit' && !manifest.units[f.unit]) say(item, 'an unknown service unit');
        break;
      }
      case 'glimpse':
        if (f.x !== made.scene || f.t < T.start || f.t > T.start + made.minutes - 1 || !dressed(wardrobe(T.culprit), f.look)) say(item, 'the glimpse is not of the act');
        break;
      case 'duty': if (!throughout(who.name[f.n], f.x, f.t1, f.t2)) say(item, 'the post was not held'); break;
      case 'booking': if (who.name[f.n] !== who.pass[f.p]) say(item, 'the booking joins two people'); break;
      case 'watch': case 'shy': {
        const k = who.body[f.b], hides = k === T.culprit || k === T.liar;
        if (item.kind === 'watch' && who.pass[f.p] !== k) say(item, 'the reader join names two people');
        if (hides !== (item.kind === 'shy')) say(item, 'a party with something to hide is read, or one with nothing to hide is not');
        if (!readers(k).some(([place]) => place === f.x) || item.at !== f.x || item.src !== 'live') say(item, 'a party watched at a reader their walk does not pass');
        break;
      }
      case 'trace':
        if (f.form === 'card' ? !T.fraud || who.pass[f.p] !== T.fraud.mark : !dressed(wardrobe(T.culprit), f.look)) say(item, 'what was left at the scene is not the culprit\'s');
        if (f.form === 'look') for (const k of parties) if (k !== T.culprit && dressed(wardrobe(k), f.look) === T.routes[k].includes('trace')) say(item, 'the trace disagrees with the plan');
        break;
      case 'absent':
        for (const k of parties) if (dressed(wardrobe(k), f.look) && sometime(k, f.x, f.t1, f.t2)) say(item, 'the keeper denies someone who was there');
        break;
      case 'said': {
        const k = who.body[f.s];
        for (const stay of f.stays) {
          const lie = T.lies.some(other => other.body === f.s && other.x === stay.x && other.t1 === stay.t1 && other.t2 === stay.t2);
          if (!lie && !throughout(k, stay.x, stay.t1, stay.t2)) say(item, 'an account that is false and not recorded as a lie');
          if (lie && sometime(k, stay.x, stay.t1, stay.t2)) say(item, 'a recorded lie that is partly true');
        }
        if ((k !== T.culprit && k !== T.liar) && T.lies.some(lie => lie.body === f.s)) say(item, 'an honest party is recorded as lying');
        break;
      }
      case 'amend': {
        // A second account: true of an innocent with an errand to hide, false of the one who did it.
        const k = who.body[f.s], denial = made.items.find(other => other.id === item.needs[1]);
        if (k !== T.culprit && k !== T.liar) say(item, 'an honest party gives a second account');
        if (!denial || denial.kind !== 'absent' || !T.lies.some(lie => lie.body === f.s && lie.x === denial.f.x)) say(item, 'a second account with no denial behind it');
        if (k === T.liar && !throughout(k, f.x, f.t1, f.t2)) say(item, 'the innocent liar\'s second account is false too');
        if (k === T.culprit && (sometime(k, f.x, f.t1, f.t2) || station.place(f.x).staffed || f.x === made.scene)) say(item, 'the culprit\'s second account is true, or names a place with a keeper, or the scene');
        break;
      }
      case 'mark':
        if (`how:${f.how}` !== finding.how) say(item, 'the scene record names another means');
        if ((f.form === 'sight') !== (item.src === 'trace')) say(item, 'what the fixture shows is filed as paper, or paper as something to be looked at');
        break;
      case 'access': {
        const members = f.ids.map(id => who[f.layer === 'n' ? 'name' : 'pass'][id]);
        if (`how:${f.how}` === finding.how) {
          if (!members.includes(T.culprit)) say(item, 'the culprit is not on the register');
          for (const k of parties) if (members.includes(k) === T.routes[k].includes('access')) say(item, 'the register disagrees with the plan');
        }
        break;
      }
      case 'tie': {
        const layer = f.layer === 'n' ? 'name' : 'pass';
        const mine = f.rows.filter(row => who[layer][row.id] === T.culprit);
        if (mine.length !== 1 || `tie:${mine[0].v}` !== finding.tie) say(item, 'the culprit\'s row is missing, repeated or wrong');
        for (const row of f.rows) if (row.x && (!present(who[layer][row.id], row.x, row.t) || !places.has(row.x))) say(item, 'a custody row for someone who was not there');
        for (const other of made.items) if (other.kind === 'tie' && other !== item) for (const row of f.rows) {
          const twin = other.f.rows.find(candidate => candidate.ref === row.ref);
          if (!twin || who[other.f.layer === 'n' ? 'name' : 'pass'][twin.id] !== who[layer][row.id]) say(item, 'the two registers disagree');
        }
        break;
      }
      default: break;
    }
  }
  for (const lie of T.lies) {
    const statement = saidBy.get(lie.body);
    if (!statement || !statement.f.stays.some(stay => stay.x === lie.x && stay.t1 === lie.t1 && stay.t2 === lie.t2)) say(null, 'a recorded lie that nobody tells');
    if (!made.items.some(item => item.kind === 'absent' && item.f.x === lie.x && item.f.t1 <= lie.t2 && item.f.t2 >= lie.t1 && dressed(wardrobe(who.body[lie.body]), item.f.look))) say(null, 'a lie with no record that exposes it');
  }
  if (T.liar >= 0 && !T.lies.some(lie => who.body[lie.body] === T.liar)) say(null, 'the innocent liar tells no lie');
  if (!T.lies.some(lie => who.body[lie.body] === T.culprit)) say(null, 'the culprit gives a true account');
  for (const lie of T.lies) if (!made.items.some(item => item.kind === 'amend' && item.f.s === lie.body)) say(null, 'a party caught in a lie cannot be pressed');
  // Whoever carried the copy does not say they were where it was read.
  for (const item of made.items) if (item.f.copy) {
    const account = saidBy.get(T.who[T.culprit].body);
    if (account && account.f.stays.some(stay => stay.x === item.f.x && stay.t1 <= item.f.t && stay.t2 >= item.f.t)) say(item, 'the culprit admits to being where the copy was read');
  }
  // Every party whose walk passes a reader can be watched there, unless the case was asked to leave that out.
  if (made.options.reader) for (const k of parties) if (readers(k).length && !made.items.some(item => item.src === 'live' && who.body[item.f.b] === k)) say(null, `party ${k} passes a reader and cannot be watched`);
  return problems;
}

/** Faults in the wording: an unfilled slot, a missing value, markup, or stray spacing. */
export function lint(made, manifest) {
  const station = stationOf(manifest), faults = [];
  const texts = [...made.items.map(item => [item.id, item.text]), ...made.cards.map(card => [card.id, card.label]), ['title', [made.title]]];
  for (const [id, segments] of texts) {
    if (!Array.isArray(segments) || !segments.length) { faults.push(`${id}: no text`); continue; }
    const text = plain(made, station, segments);
    if (!text.trim()) faults.push(`${id}: empty`);
    if (/[{}<>]/.test(text) || /undefined|null|NaN|\[object/.test(text)) faults.push(`${id}: unfilled or broken: ${text}`);
    if (/ {3,}|\s[,.;]| $|^ /.test(text) || /,,|\.\.|;;/.test(text)) faults.push(`${id}: stray spacing or punctuation: ${text}`);
  }
  return faults;
}

/** How many records concern each party, by layer and in all. For testing that paperwork does not follow guilt. */
export function paperwork(made) {
  const T = made.truth, counts = T.who.map(() => 0);
  const who = { pass: [], name: [], body: [] };
  T.who.forEach((person, k) => { who.pass[person.pass] = k; who.name[person.name] = k; who.body[person.body] = k; });
  for (const item of made.items) {
    const f = item.f;
    // A second account and a silent reader follow from having something to hide; they are not counted.
    if (item.brief || item.kind === 'amend' || item.kind === 'shy') continue;
    if (T.about[item.id] !== undefined) counts[T.about[item.id]]++;
    else if (item.kind === 'access') for (const id of f.ids) counts[who[f.layer === 'n' ? 'name' : 'pass'][id]]++;
    else if (item.kind === 'tie') for (const row of f.rows) counts[who[f.layer === 'n' ? 'name' : 'pass'][row.id]]++;
  }
  return counts;
}
