/**
 * The words of a case. Every record's text is a list of segments: plain strings, and small
 * references the game can draw as it likes (a place to walk to, a time, a pass, a name, a
 * figure, a description). `plain` flattens segments to a string. There is no markup here.
 *
 * Segments: 'text' | {place} | {time} | {pass} | {name} | {body, cap?} | {look, cap?} | {card}
 */
import { FRAMES } from './data/frames.js';
import { PHRASES, LOOK_WORDS } from './data/phrases.js';

const capital = value => typeof value === 'string' ? value.charAt(0).toUpperCase() + value.slice(1) : value && (value.look || value.body !== undefined) ? { ...value, cap: true } : value;
const shout = value => typeof value === 'string' ? value.toUpperCase() : value;
const article = word => /^[aeiou]/i.test(word) ? 'an' : 'a';

/** Fill a template's {slots}. {Slot} capitalises its value and {SLOT} sets it in capitals. */
export function fill(template, slots) {
  const out = [];
  let from = 0;
  const push = part => { if (typeof part === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += part; else if (part !== '') out.push(part); };
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    push(template.slice(from, match.index));
    const key = match[1], loud = key.length > 1 && key === key.toUpperCase();
    const name = loud ? key.toLowerCase() : key.charAt(0).toLowerCase() + key.slice(1);
    if (slots[name] === undefined || slots[name] === null) throw new Error(`Nothing to put in {${key}}: ${template}`);
    const value = loud ? shout(slots[name]) : name !== key ? capital(slots[name]) : slots[name];
    for (const part of Array.isArray(value) ? value : [value]) push(part);
    from = match.index + match[0].length;
  }
  push(template.slice(from));
  return out;
}

/** A partial description in a witness's words: "a rust long coat, silver hair, no pack". */
export function describeLook(look) {
  const parts = [];
  if (look.cut && look.colour) parts.push(`${article(look.colour)} ${look.colour} ${look.cut}`);
  else if (look.cut) parts.push(`${article(look.cut)} ${look.cut}`);
  else if (look.colour) parts.push(`${look.colour} clothing`);
  if (look.head) parts.push(LOOK_WORDS.head(look.head));
  if (look.pack !== undefined) parts.push(LOOK_WORDS.pack[look.pack]);
  if (look.armband) parts.push(LOOK_WORDS.armband(look.armband));
  return parts.join(', ');
}

const clock = (made, minute) => {
  const m = ((made.clock + minute) % 1440 + 1440) % 1440;
  return `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/**
 * Flatten segments to one string, naming places and figures from the station. A place whose
 * name ends in a full stop does not get a second one at the end of a sentence.
 */
export function plain(made, station, segments) {
  return segments.map(part => {
    if (typeof part === 'string') return part;
    if (part.place !== undefined) return station.place(part.place).name;
    if (part.time !== undefined) return clock(made, part.time);
    if (part.pass !== undefined) return made.passes[part.pass];
    if (part.name !== undefined) return made.names[part.name];
    if (part.body !== undefined) return `${part.cap ? 'Party' : 'the party'} in ${describeLook(station.figure(made.bodies[part.body]).wardrobe)}`;
    if (part.look !== undefined) { const words = describeLook(part.look); return part.cap ? words.charAt(0).toUpperCase() + words.slice(1) : words; }
    if (part.card !== undefined) return plain(made, station, made.cards.find(card => card.id === part.card).label);
    throw new Error(`Unknown text segment: ${JSON.stringify(part)}`);
  }).join('').replace(/\.\.(?!\.)/g, '.');
}

const listed = (parts, between = ', ') => parts.flatMap((part, i) => i ? [between, ...(Array.isArray(part) ? part : [part])] : Array.isArray(part) ? part : [part]);

/** Write the text of every record and the label of every card. Wording draws only from `r`. */
export function compose(made, station, r) {
  const frame = FRAMES[made.frame], scene = frame.scenes.find(variant => variant.id === made.sceneKind);
  const hows = new Map(frame.hows.map(how => [how.id, how]));
  const time = minute => ({ time: minute }), place = id => ({ place: id });
  const unit = index => station.units[index] ? station.units[index].role : 'service unit';
  for (const card of made.cards) {
    card.label = card.kind === 'body' ? [{ body: Number(card.id.slice(1)), cap: true }]
      : card.kind === 'pass' ? [{ pass: Number(card.id.slice(1)) }]
        : card.kind === 'name' ? [{ name: Number(card.id.slice(1)) }]
          : card.kind === 'how' ? [hows.get(card.value).label]
            : frame.tie.kinds ? [frame.tie.kinds.find(kind => kind[0] === card.value)[1]] : fill(frame.tie.card, { place: place(card.value) });
  }
  const dealing = value => frame.tie.kinds.find(kind => kind[0] === value);
  for (const item of made.items) {
    const f = item.f, say = bank => r.pick(bank);
    switch (item.kind) {
      case 'claim': {
        const words = fill(say(PHRASES.claim[made.frame]), {
          ref: made.ref, station: made.station, office: place(station.claimsOffice), place: place(f.scene), from: time(f.t1), to: time(f.t2), minutes: String(f.minutes), fixture: scene.fixture, state: scene.state,
          claimant: made.subject.claimant, item: made.subject.item, victim: made.subject.victim, victimPass: made.subject.victimPass,
        });
        item.text = [...words, ' ', ...fill(say(PHRASES.alleged), { how: { card: `how:${f.alleged}` } })];
        break;
      }
      case 'names': item.text = fill(say(PHRASES.names), { list: listed(made.names.map((_name, i) => ({ name: i }))) }); break;
      case 'passes': item.text = fill(say(PHRASES.passes), { list: listed(made.passes.map((_code, i) => ({ pass: i }))) }); break;
      case 'figures': item.text = fill(say(PHRASES.figures), { list: listed(made.bodies.map((_figure, i) => ({ body: i, cap: true })), '; ') }); break;
      case 'ping': item.text = fill(say(f.copy ? PHRASES.pingCopy : PHRASES.ping), { time: time(f.t), pass: { pass: f.p }, place: place(f.x) }); break;
      case 'sale': item.text = fill(say(f.copy ? PHRASES.saleCopy : PHRASES.sale), { time: time(f.t), pass: { pass: f.p }, place: place(f.x), goods: f.goods.toUpperCase() }); break;
      case 'served': case 'seen': case 'absent':
        item.text = fill(say(PHRASES[item.kind]), { place: place(f.x), from: time(f.t1), to: time(f.t2), look: { look: f.look } });
        break;
      case 'unit': item.text = fill(say(PHRASES.unit), { time: time(f.t), place: place(f.x), unit: unit(f.unit), look: { look: f.look } }); break;
      case 'glimpse': item.text = fill(say(PHRASES.glimpse), { time: time(f.t), place: place(f.x), unit: unit(f.unit), look: { look: f.look }, fixture: scene.fixture }); break;
      case 'duty': item.text = fill(say(PHRASES.duty), { place: place(f.x), name: { name: f.n }, from: time(f.t1), to: time(f.t2) }); break;
      case 'booking': item.text = fill(say(PHRASES.booking), { name: { name: f.n }, pass: { pass: f.p } }); break;
      case 'watch': item.text = fill(say(PHRASES.watch), { place: place(f.x), pass: { pass: f.p }, body: { body: f.b } }); break;
      case 'shy': item.text = fill(say(PHRASES.shy), { place: place(f.x), body: { body: f.b } }); break;
      case 'trace':
        item.text = f.form === 'card' ? fill(say(PHRASES.card), { fixture: scene.fixture, pass: { pass: f.p } })
          : fill(say(PHRASES.trace[Object.keys(f.look)[0]]), { fixture: scene.fixture, look: { look: f.look } });
        break;
      case 'told': item.text = fill(say(PHRASES.told), { body: { body: f.s }, place: place(f.x), from: time(f.t1), to: time(f.t2), look: { look: f.look } }); break;
      case 'said': {
        const stays = f.stays.map(stay => fill(say(PHRASES.stay), { place: place(stay.x), from: time(stay.t1), to: time(stay.t2) }));
        item.text = fill(say(PHRASES.said), { body: { body: f.s }, stays: listed(stays, '; ') });
        break;
      }
      case 'amend': item.text = fill(say(PHRASES.amend), { body: { body: f.s }, place: place(f.x), from: time(f.t1), to: time(f.t2) }); break;
      case 'mark': item.text = fill(hows.get(f.how)[f.form], { place: place(made.scene), fixture: scene.fixture }); break;
      case 'access': {
        const ids = f.ids.map(id => f.layer === 'n' ? { name: id } : { pass: id });
        item.text = [hows.get(f.how).registers[f.layer], ' ', ...listed(ids), '.'];
        break;
      }
      case 'tie': {
        const head = fill(frame.tie.registers[f.layer], { class: made.subject.class, from: time(made.span[0]), victim: made.subject.victim });
        const rows = f.rows.map(row => {
          if (row.x) return f.layer === 'n' ? ['tag ', row.ref, ': ', { name: row.id }, ', ', place(row.x), ', ', time(row.t)] : [time(row.t), ' ', place(row.x), ', pass ', { pass: row.id }, ', tag ', row.ref];
          return f.layer === 'n' ? [{ name: row.id }, ': ', dealing(row.v)[1].charAt(0).toLowerCase() + dealing(row.v)[1].slice(1), ' (file ', row.ref, ')'] : ['file ', row.ref, ': ', dealing(row.v)[2], ', counterparty pass ', { pass: row.id }];
        });
        item.text = fill('{head} {rows}.', { head, rows: listed(rows, '; ') });
        break;
      }
      default: throw new Error(`No wording for a record of kind ${item.kind}`);
    }
  }
  made.title = `Claim ${made.ref}: ${frame.title}`;
  return made;
}
