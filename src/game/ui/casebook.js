/**
 * The casebook: the Examiner's one working surface. Five leaves: the claim as lodged, the
 * records in hand, the parties (where body, pass and name are joined), the Finding, and
 * the leads still to follow. It reads and changes the session and nothing else.
 */
import { FRAMES, TRUST_RULES, SLOTS, FILINGS_ALLOWED, cardsHeld } from '../../case/index.js';
import { assembled, unlinked, mentions, layersOf, timeOf, placeLeads, peopleLeads } from '../leads.js';
import { LEVEL_NAMES } from '../session.js';
import { h, clear, chip, recordCard, cardText, bodyShort, clockOf, fitting } from './dom.js';
import { describeLook } from '../../case/index.js';

const TABS = [['claim', 'Claim'], ['records', 'Records'], ['parties', 'Parties'], ['finding', 'Finding'], ['leads', 'Leads']];
const LETTERS = 'ABCDEFGHJK';
const LAYER_FILTERS = [['all', 'All'], ['body', 'Body'], ['pass', 'Pass'], ['name', 'Name'], ['scene', 'Scene'], ['starred', '★ Key']];
const SLOT_WORDS = { body: 'Body', pass: 'Pass', name: 'Name' };
const JOINS = [
  'A register or passage list that sets a name beside a pass joins that name to that pass.',
  'A till line joins a pass to a body when the keeper remembers who was served at that minute.',
  'The two registers of a claim are each kept twice, by name on paper and by pass at a reader. Rows that share a tag or file number are one person.',
  'A reader watched today joins a pass to a body: the pass it prints is in the hand of whoever is within its reach.',
  'Nobody is in two places at once. Two records too far apart to walk between in the time are two different people.',
];

/**
 * `session` is the game's session, `station` the indexed manifest. `field` answers questions
 * about the present: `whereabouts(figureId)` (the sector a party was last seen in),
 * `canFile()` and `distanceTo(placeId)`. `actions` are what the casebook asks of the game:
 * `guide(placeId)`, `filed(events)`, `desk()`, `share()`, `leave()`.
 */
export function createCasebook({ session, station, shell, field, actions }) {
  let tab = 'claim', layer = 'all', aboutCard = null, fromPlace = null, order = 'found', selected = null, tray = null, walkFrom = null, walkTo = null;
  let seenUpTo = 0, notice = '';
  // The leaf takes the focus when the dialog opens, so that no button is ringed before one is wanted.
  const body = h('div.xr-leaf', { role: 'tabpanel', tabindex: '-1', autofocus: true });
  const tabBar = h('div.xr-tabs', { role: 'tablist', 'aria-label': 'Casebook' });
  const trayBox = h('div.xr-tray', { hidden: true, 'aria-live': 'polite' });
  const title = h('h2.xr-title', { id: 'xr-casebook-title' });
  const eyebrow = h('span.eyebrow', {});
  const dialog = h('dialog.station-dialog.xr-dialog.xr-casebook', { 'aria-labelledby': 'xr-casebook-title' },
    h('div.dialog-top', {}, eyebrow, h('button.close-button', { type: 'button', 'aria-label': 'Close the casebook', 'data-close': true }, '×')),
    title, tabBar, body, trayBox);
  document.body.append(dialog);
  shell.registerDialog(dialog);

  const made = () => session.made, state = () => session.state;

  /** Everything a record or a card needs to draw itself. */
  function context() {
    const people = assembled(made(), state()), badges = new Map();
    people.forEach((person, i) => person.cards.forEach(id => badges.set(id, LETTERS[i] || '?')));
    return {
      made: made(), station, people,
      struck: new Set(session.notes.struck), starred: new Set(session.notes.starred), selected,
      badgeOf: id => badges.get(id) || null,
      onCard: cardId => openCardTray(cardId),
      onPlace: placeId => openPlaceTray(placeId),
      onLook: look => { tray = { look }; selected = null; render(); },
      onStar: (itemId, on) => session.note('starred', itemId, on),
    };
  }

  function setTab(next, { focus = false } = {}) {
    tab = next; tray = null; notice = '';
    render();
    body.scrollTop = 0;
    if (focus) tabBar.querySelector('[aria-selected="true"]')?.focus();
  }

  // ---------- the tray: one card or one place, with what can be done to it ----------
  function openCardTray(cardId) {
    const card = made().cards.find(other => other.id === cardId);
    if (!card) return;
    const identity = ['body', 'pass', 'name'].includes(card.kind);
    // On the parties leaf, pressing a card of another layer while one is selected joins them.
    if (tab === 'parties' && identity && selected && selected !== cardId) {
      const first = made().cards.find(other => other.id === selected);
      if (first.kind !== card.kind) {
        const events = session.dispatch({ type: 'link', a: selected, b: cardId });
        notice = events[0].type === 'linked' ? `Joined ${cardText(context(), selected)} and ${cardText(context(), cardId)}.` : events[0].reason;
        selected = null; tray = null;
        render();
        return;
      }
    }
    selected = identity ? cardId : null;
    tray = { card: cardId };
    notice = '';
    render();
  }
  function openPlaceTray(placeId) { tray = { place: placeId }; render(); }

  function renderTray(ctx) {
    clear(trayBox);
    trayBox.hidden = !tray;
    if (!tray) return;
    const close = h('button.xr-tray-close', { type: 'button', 'aria-label': 'Close', onclick: () => { tray = null; selected = null; render(); } }, '×');
    if (tray.look) {
      const fits = fitting(ctx, tray.look), words = describeLook(tray.look);
      trayBox.append(close,
        h('p.xr-tray-kind', {}, 'A description'),
        h('p.xr-tray-title', {}, words.charAt(0).toUpperCase() + words.slice(1)),
        h('p.xr-tray-note', {}, fits.length ? `Fits ${fits.length} of the ${ctx.made.parties} parties on the attendance list. A witness names only part of what someone wore.` : 'Fits none of the parties on the attendance list.'),
        h('div.xr-tray-actions.xr-tray-cards', {}, fits.map(id => chip(ctx, id, { short: true }))));
    } else if (tray.card) {
      const card = ctx.made.cards.find(other => other.id === tray.card), identity = ['body', 'pass', 'name'].includes(card.kind);
      const naming = ctx.made.items.filter(item => state().found.includes(item.id) && mentions(item).has(card.id)).length;
      const struck = ctx.struck.has(card.id), linked = state().links.some(link => link.includes(card.id));
      const figure = card.kind === 'body' ? card.value : null;
      trayBox.append(close,
        h('p.xr-tray-kind', {}, `${card.kind === 'how' ? FRAMES[ctx.made.frame].slots.how : card.kind === 'tie' ? FRAMES[ctx.made.frame].slots.tie : SLOT_WORDS[card.kind]} card`),
        h('p.xr-tray-title', {}, cardText(ctx, card.id)),
        figure ? h('p.xr-tray-note', {}, field.whereabouts(figure)) : null,
        identity && tab === 'parties' ? h('p.xr-tray-note', {}, 'Press a card from another layer to join the two as one person.') : null,
        h('div.xr-tray-actions', {},
          h('button.xr-action', { type: 'button', onclick: () => { aboutCard = card.id; fromPlace = null; layer = 'all'; setTab('records'); } }, `Records naming this (${naming})`),
          identity && tab !== 'parties' ? h('button.xr-action', { type: 'button', onclick: () => { selected = card.id; tab = 'parties'; tray = { card: card.id }; render(); } }, 'Join to another card') : null,
          identity ? h('button.xr-action', { type: 'button', 'aria-pressed': String(struck), onclick: () => { session.note('struck', card.id, !struck); } }, struck ? 'Restore: not ruled out' : 'Rule out') : null,
          identity && linked ? h('button.xr-action', { type: 'button', onclick: () => { for (const link of state().links.filter(other => other.includes(card.id))) session.dispatch({ type: 'unlink', a: link[0], b: link[1] }); selected = null; tray = null; render(); } }, 'Unjoin') : null,
          SLOTS.includes(card.kind) ? h('button.xr-action', { type: 'button', onclick: () => { session.draft(card.kind, card.id); notice = 'Set in your Finding.'; render(); } }, 'Use in the Finding') : null));
    } else {
      const place = station.place(tray.place), scene = ctx.made.scene;
      const located = field.place(tray.place);
      trayBox.append(close,
        h('p.xr-tray-kind', {}, `Deck ${String(place.deck).padStart(2, '0')} · ${field.sectorName(place.sector)}`),
        h('p.xr-tray-title', {}, place.name),
        tray.place !== scene ? h('p.xr-tray-note', {}, `A resident walks from here to the scene in ${station.walk(tray.place, scene)} min, and back in ${station.walk(scene, tray.place)} min.`) : h('p.xr-tray-note', {}, 'This is the scene.'),
        h('div.xr-tray-actions', {},
          located ? h('button.xr-action', { type: 'button', onclick: () => { actions.guide(session.notes.guide === tray.place ? null : tray.place); render(); } }, session.notes.guide === tray.place ? 'Stop guiding' : 'Guide me there') : null,
          h('button.xr-action', { type: 'button', onclick: () => { fromPlace = tray.place; aboutCard = null; layer = 'all'; setTab('records'); } }, 'Records from here'),
          h('button.xr-action', { type: 'button', onclick: () => { walkFrom = tray.place; walkTo ??= scene; setTab('leads'); } }, 'Walking times')));
    }
  }

  // ---------- the claim ----------
  function leafClaim(ctx) {
    const frame = FRAMES[ctx.made.frame];
    const first = session.licence.closed.length === 0;
    return [
      first ? h('ol.xr-coach', {},
        h('li', {}, h('b', {}, 'Read the docket.'), ' It lists the parties three times, as names, as passes and as figures, and does not say which belongs with which.'),
        h('li', {}, h('b', {}, 'Follow your leads.'), ' The port keeps records at counters, readers and offices. Walk there and read them. At the scene, walk up to each marker and look.'),
        h('li', {}, h('b', {}, 'Speak with people.'), ' Parties give an account of themselves. Keepers remember sales and faces.'),
        h('li', {}, h('b', {}, 'Join and file.'), ' Work out the body, pass and name of the one who did it, and file your Finding at Contracts & Claims or any public terminal.')) : null,
      h('div.xr-records', {}, ctx.made.items.filter(item => item.brief).map(item => recordCard(ctx, item))),
      h('details.xr-rules', { open: first }, h('summary', {}, 'The rules of evidence'),
        h('ol', {}, TRUST_RULES.map(rule => h('li', {}, rule))),
        h('p', {}, h('b', {}, `${frame.title}. `), frame.rule),
        h('p.xr-rules-head', {}, 'How the three layers join'),
        h('ul', {}, JOINS.map(join => h('li', {}, join))),
        h('p', {}, 'Nothing is timed. A Finding is judged whole: the clerk says how many of its five points fail and never which. A claim allows three filings.')),
      h('div.xr-foot-actions', {},
        h('button.xr-action', { type: 'button', onclick: () => actions.share() }, 'Copy a link to this claim'),
        h('button.xr-action', { type: 'button', onclick: () => actions.desk() }, 'Claims desk'),
        h('button.xr-action.xr-quiet', { type: 'button', onclick: () => actions.leave() }, 'Set this claim aside')),
    ];
  }

  // ---------- the records ----------
  function leafRecords(ctx) {
    const found = state().found, all = ctx.made.items.filter(item => !item.brief && found.includes(item.id));
    let list = all.filter(item => layer === 'all' ? true : layer === 'starred' ? ctx.starred.has(item.id) : layersOf(item).includes(layer));
    if (aboutCard) list = ctx.made.items.filter(item => found.includes(item.id) && mentions(item).has(aboutCard));
    if (fromPlace) list = list.filter(item => item.at === fromPlace);
    const foundAt = item => found.indexOf(item.id);
    if (order === 'time') list = [...list].sort((a, b) => (timeOf(a) ?? 1e9) - (timeOf(b) ?? 1e9) || foundAt(a) - foundAt(b));
    else if (order === 'place') list = [...list].sort((a, b) => (a.at || '~').localeCompare(b.at || '~') || foundAt(a) - foundAt(b));
    else list = [...list].sort((a, b) => foundAt(b) - foundAt(a));
    const count = key => key === 'all' ? all.length : key === 'starred' ? all.filter(item => ctx.starred.has(item.id)).length : all.filter(item => layersOf(item).includes(key)).length;
    const fresh = new Set(found.slice(seenUpTo));
    seenUpTo = found.length;
    const out = [
      h('div.xr-filters', { role: 'group', 'aria-label': 'Show records' }, LAYER_FILTERS.map(([key, words]) =>
        h(`button.xr-filter.xr-filter-${key}`, { type: 'button', 'aria-pressed': String(layer === key && !aboutCard), onclick: () => { layer = key; aboutCard = null; render(); } }, `${words} ${count(key)}`))),
      h('div.xr-sort', {}, h('label', { for: 'xr-order' }, 'Order'),
        h('select', { id: 'xr-order', onchange: event => { order = event.target.value; render(); } },
          [['found', 'Newest first'], ['time', 'By the clock'], ['place', 'By place']].map(([value, words]) => h('option', { value, selected: order === value }, words)))),
      aboutCard ? h('p.xr-about', {}, 'Naming ', chip(ctx, aboutCard), h('button.xr-clear', { type: 'button', onclick: () => { aboutCard = null; render(); } }, 'Show all')) : null,
      fromPlace ? h('p.xr-about', {}, `From ${station.place(fromPlace).name} `, h('button.xr-clear', { type: 'button', onclick: () => { fromPlace = null; render(); } }, 'Show all')) : null,
    ];
    if (!list.length) out.push(h('p.xr-empty', {}, all.length ? 'No record in hand fits that.' : 'Nothing yet beyond the docket. Your leads say where the port keeps its records.'));
    let heading = null;
    const cards = h('div.xr-records', {});
    for (const item of list) {
      if (order === 'place') {
        const next = item.at ? station.place(item.at).name : 'Asked of a party';
        if (next !== heading) { heading = next; cards.append(h('h3.xr-group', {}, next)); }
      }
      cards.append(recordCard(ctx, item, { fresh: fresh.has(item.id) }));
    }
    out.push(cards);
    return out;
  }

  // ---------- the parties ----------
  function leafParties(ctx) {
    const loose = unlinked(ctx.made, state());
    const partyChip = id => {
      const card = ctx.made.cards.find(other => other.id === id);
      return h('span.xr-card-cell', {}, chip(ctx, id, { short: true }), card.kind === 'body' ? h('small.xr-seen', {}, field.whereabouts(card.value, true)) : null);
    };
    const gap = kind => h(`span.xr-gap.xr-${kind}`, {}, `${SLOT_WORDS[kind].toLowerCase()} ?`);
    const out = [
      h('p.xr-lede', {}, `${ctx.made.parties} parties. Each has one body, one pass and one name. Press a card, then a card from another layer, to join them as one person.`),
      notice ? h('p.xr-notice', { role: 'status' }, notice) : null,
    ];
    if (ctx.people.length) out.push(h('div.xr-persons', {}, ctx.people.map((person, i) =>
      h(`div.xr-person${person.conflict ? '.xr-conflict' : ''}`, {},
        h('span.xr-person-letter', { 'aria-label': `Person ${LETTERS[i]}` }, LETTERS[i]),
        h('div.xr-person-cards', {},
          person.body.length ? person.body.map(partyChip) : gap('body'),
          person.pass.length ? person.pass.map(partyChip) : gap('pass'),
          person.name.length ? person.name.map(partyChip) : gap('name')),
        person.conflict ? h('p.xr-warning', {}, 'Two cards of one layer cannot be one person.') : null))));
    for (const kind of ['body', 'pass', 'name']) {
      out.push(h('section.xr-pool', {},
        h('h3.xr-pool-head', {}, kind === 'body' ? 'Bodies: what was seen' : kind === 'pass' ? 'Passes: what machines read' : 'Names: what papers hold', h('span', {}, ` ${loose[kind].length} unjoined`)),
        loose[kind].length ? h(`div.xr-pool-cards.xr-pool-${kind}`, {}, loose[kind].map(partyChip)) : h('p.xr-empty', {}, 'All joined.')));
    }
    return out;
  }

  // ---------- the Finding ----------
  function leafFinding(ctx) {
    const frame = FRAMES[ctx.made.frame], held = cardsHeld(ctx.made, state()), draft = session.notes.draft;
    const status = state().status, filings = state().filings;
    const out = [];
    if (status !== 'open') out.push(closing(ctx));
    else {
      out.push(h('p.xr-lede', {}, 'Five points, each a card you hold. The Finding is judged whole.'));
      if (notice) out.push(h('p.xr-notice', { role: 'status' }, notice));
      const complete = ctx.people.map((person, i) => ({ person, letter: LETTERS[i] })).filter(({ person }) => !person.conflict && person.body.length === 1 && person.pass.length === 1 && person.name.length === 1);
      if (complete.length) out.push(h('div.xr-take', {}, h('span', {}, 'Take the person from your joins:'), complete.map(({ person, letter }) =>
        h('button.xr-action', { type: 'button', onclick: () => { session.draft('body', person.body[0]); session.draft('pass', person.pass[0]); session.draft('name', person.name[0]); } }, `Person ${letter}`))));
      for (const slot of SLOTS) {
        const options = ctx.made.cards.filter(card => card.kind === slot && held.has(card.id));
        out.push(h('fieldset.xr-slot', {},
          h('legend', {}, SLOT_WORDS[slot] || frame.slots[slot]),
          options.length ? h('div.xr-slot-cards', { role: 'radiogroup', 'aria-label': SLOT_WORDS[slot] || frame.slots[slot] }, options.map(card => {
            const on = draft[slot] === card.id;
            const node = h(`button.xr-chip.xr-${card.kind}${on ? '.xr-chosen' : ''}${ctx.struck.has(card.id) ? '.xr-struck' : ''}`, { type: 'button', role: 'radio', 'aria-checked': String(on), dataset: { card: card.id }, title: cardText(ctx, card.id), onclick: () => session.draft(slot, on ? null : card.id) },
              card.kind === 'body' ? bodyShort(ctx, card.id) : cardText(ctx, card.id), ctx.badgeOf(card.id) ? h('sup.xr-badge', {}, ctx.badgeOf(card.id)) : null);
            return node;
          })) : h('p.xr-empty', {}, 'No card for this point is in hand yet. The scene and the registers supply them.')));
      }
      const ready = SLOTS.every(slot => draft[slot]), where = field.canFile();
      out.push(h('div.xr-file', {},
        h('p.xr-filings', { 'aria-label': `${FILINGS_ALLOWED - filings.length} of ${FILINGS_ALLOWED} filings left` }, 'Filings left ', Array.from({ length: FILINGS_ALLOWED }, (_pip, i) => h(`i.xr-pip${i < FILINGS_ALLOWED - filings.length ? '.xr-pip-on' : ''}`, {}))),
        h('button.enter-button.xr-file-button', { type: 'button', disabled: !(ready && where.ok), onclick: file }, 'FILE THIS FINDING', h('span', {}, '↗')),
        !ready ? h('p.xr-file-note', {}, 'Choose a card for each of the five points.') : !where.ok ? h('p.xr-file-note', {}, 'Findings are filed at Contracts & Claims or at any public terminal. ',
          where.nearest ? h('button.xr-clear', { type: 'button', onclick: () => { actions.guide(where.nearest); shell.closeAllDialogs(); } }, `Guide me to ${station.place(where.nearest).name}`) : null) : h('p.xr-file-note', {}, 'The clerk will say how many points fail, and not which.')));
    }
    if (filings.length) out.push(h('section.xr-history', {}, h('h3.xr-pool-head', {}, 'Filed'),
      filings.map((filing, i) => {
        const failed = SLOTS.reduce((sum, slot, k) => sum + (filing[k] !== ctx.made.truth.finding[slot] ? 1 : 0), 0);
        return h('div.xr-filing', {}, h('p.xr-filing-verdict', {}, `Filing ${i + 1}: ${failed ? `failed on ${failed} point${failed > 1 ? 's' : ''}` : 'held'}`),
          h('p.xr-filing-cards', {}, filing.map(cardId => chip(ctx, cardId, { short: true }))));
      })));
    return out;
  }

  function file() {
    const draft = session.notes.draft;
    const events = session.dispatch({ type: 'file', finding: Object.fromEntries(SLOTS.map(slot => [slot, draft[slot]])) });
    const verdict = events.find(event => event.type === 'verdict');
    if (!verdict) { notice = events[0]?.reason || 'The Finding could not be filed.'; render(); return; }
    notice = verdict.holds ? '' : `The clerk reads it twice. The Finding fails on ${verdict.failed} point${verdict.failed > 1 ? 's' : ''}. ${verdict.left} filing${verdict.left === 1 ? '' : 's'} left.`;
    actions.filed(verdict);
    render();
    body.scrollTop = 0;
  }

  /** The end of a claim: the verdict, then the file unsealed. */
  function closing(ctx) {
    const truth = ctx.made.truth, heldIt = state().status === 'held', frame = FRAMES[ctx.made.frame];
    const who = truth.who[truth.culprit], stays = truth.stays[truth.culprit] || [];
    const row = person => h('tr', {}, h('td', {}, chip(ctx, `b${person.body}`, { short: true })), h('td', {}, chip(ctx, `p${person.pass}`)), h('td', {}, chip(ctx, `n${person.name}`)));
    return h('section.xr-closing', {},
      h('p.xr-verdict', {}, heldIt ? 'The Finding holds.' : 'The claim is closed unresolved.'),
      h('p.xr-lede', {}, heldIt
        ? `${ctx.made.title} is settled on filing ${state().filings.length} of ${FILINGS_ALLOWED}, with ${state().found.length} of ${ctx.made.items.length} records read. The clerk stamps it and enters it on your licence.`
        : 'Three Findings were filed and none held. The office closes the claim and unseals its own file.'),
      h('h3.xr-pool-head', {}, 'The file, unsealed'),
      h('p.xr-text', {}, 'It was the party in ', chip(ctx, `b${who.body}`, { short: true }), ', on pass ', chip(ctx, `p${who.pass}`), ', named ', chip(ctx, `n${who.name}`), `. ${frame.slots.how}: `, chip(ctx, truth.finding.how), `. ${frame.slots.tie}: `, chip(ctx, truth.finding.tie), `. The act began at ${clockOf(ctx.made, truth.start)}.`),
      stays.length ? h('p.xr-text', {}, 'Their shift, as it really went: ', stays.map((stay, i) => [i ? '; ' : '', `${clockOf(ctx.made, stay.from)} to ${clockOf(ctx.made, stay.to)} `, station.place(stay.x).name])) : null,
      truth.fraud ? h('p.xr-text', {}, 'They carried a copy of pass ', chip(ctx, `p${truth.who[truth.fraud.mark].pass}`), `, which belongs to another party, and had it read at ${station.place(truth.fraud.reader).name} on the way in.`) : null,
      Number.isInteger(truth.liar) && truth.liar >= 0 ? h('p.xr-text', {}, 'One other party lied about an errand and had nothing to do with it: ', chip(ctx, `b${truth.who[truth.liar].body}`, { short: true }), '.') : null,
      h('table.xr-truth', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Body'), h('th', {}, 'Pass'), h('th', {}, 'Name'))), h('tbody', {}, truth.who.map(row))),
      h('div.xr-foot-actions', {},
        h('button.enter-button', { type: 'button', onclick: () => actions.desk() }, 'TAKE ANOTHER CLAIM', h('span', {}, '↗')),
        h('button.xr-action', { type: 'button', onclick: () => actions.share() }, 'Copy a link to this claim')));
  }

  // ---------- the leads ----------
  function leafLeads(ctx) {
    const places = placeLeads(ctx.made, state()).map(row => ({ ...row, info: station.place(row.place), metres: field.distanceTo(row.place) }));
    const waiting = row => row.ready + row.look + row.live;
    const waitingWords = row => [row.ready ? `${row.ready} to read` : '', row.look ? `${row.look} to look at` : '', row.live ? `${row.live} to watch for` : ''].filter(Boolean).join(' · ');
    places.sort((a, b) => (waiting(b) > 0) - (waiting(a) > 0) || (a.metres ?? 1e9) - (b.metres ?? 1e9));
    const people = peopleLeads(ctx.made, state());
    const guideButton = placeId => field.place(placeId) ? h('button.xr-action.xr-guide', { type: 'button', 'aria-pressed': String(session.notes.guide === placeId), onclick: () => { actions.guide(session.notes.guide === placeId ? null : placeId); render(); } }, session.notes.guide === placeId ? 'Guiding' : 'Guide') : null;
    const named = [...new Set([ctx.made.scene, ...places.map(row => row.place), ...ctx.made.items.filter(item => state().found.includes(item.id)).flatMap(item => item.text.filter(part => part && part.place !== undefined).map(part => part.place))])];
    walkFrom = named.includes(walkFrom) ? walkFrom : ctx.made.scene;
    walkTo = named.includes(walkTo) ? walkTo : named.find(id => id !== walkFrom) || walkFrom;
    const picker = (value, set) => h('select', { 'aria-label': 'Place', onchange: event => { set(event.target.value); render(); } }, named.map(id => h('option', { value: id, selected: id === value }, station.place(id).name)));
    return [
      h('p.xr-lede', {}, 'Where the port keeps records bearing on this claim, what lies at the scene, which readers a party walks past today, and who can be asked.'),
      h('h3.xr-pool-head', {}, 'Places'),
      h('ul.xr-leads', {}, places.map(row => h(`li.xr-lead${waiting(row) ? '.xr-lead-open' : ''}`, {},
        h('div.xr-lead-main', {}, h('button.xr-place', { type: 'button', onclick: () => openPlaceTray(row.place) }, row.info.name),
          h('small', {}, `Deck ${String(row.info.deck).padStart(2, '0')} · ${field.sectorName(row.info.sector)}${row.place === ctx.made.scene ? ' · the scene' : ''}${row.metres !== null ? ` · ${Math.round(row.metres)} m` : ''}`)),
        h('span.xr-lead-count', {}, waiting(row) ? waitingWords(row) : row.found === row.total ? 'Read' : 'Nothing more yet'),
        guideButton(row.place)))),
      h('h3.xr-pool-head', {}, 'People'),
      h('ul.xr-leads', {}, people.map(person => {
        const cardId = person.role === 'party' ? `b${ctx.made.bodies.indexOf(person.figure)}` : null;
        return h(`li.xr-lead${person.open ? '.xr-lead-open' : ''}`, {},
          h('div.xr-lead-main', {}, cardId ? chip(ctx, cardId, { short: true }) : h('button.xr-place', { type: 'button', onclick: () => openPlaceTray(person.place) }, `Keeper, ${station.place(person.place).name}`),
            h('small', {}, cardId ? field.whereabouts(person.figure) : `Deck ${String(station.place(person.place).deck).padStart(2, '0')} · ${field.sectorName(station.place(person.place).sector)}`)),
          h('span.xr-lead-count', {}, person.open ? `${person.open} to ask` : person.topics.length ? 'Asked' : 'Nothing to ask yet'),
          person.place ? guideButton(person.place) : null);
      })),
      h('h3.xr-pool-head', {}, 'Walking times'),
      h('div.xr-walk', {}, 'From ', picker(walkFrom, value => { walkFrom = value; }), ' to ', picker(walkTo, value => { walkTo = value; }),
        h('p.xr-walk-result', {}, walkFrom === walkTo ? 'The same place.' : `${station.walk(walkFrom, walkTo)} min at a resident's pace.`)),
    ];
  }

  function render() {
    if (!session.open) return;
    const ctx = context();
    eyebrow.textContent = `CONTRACTS & CLAIMS / ${LEVEL_NAMES[ctx.made.level].toUpperCase()} CLAIM${session.daily ? ' / CLAIM OF THE DAY' : ''}`;
    title.textContent = ctx.made.title;
    const unread = placeLeads(ctx.made, state()).reduce((sum, row) => sum + row.ready + row.look + row.live, 0) + peopleLeads(ctx.made, state()).reduce((sum, row) => sum + row.open, 0);
    clear(tabBar).append(...TABS.map(([key, words]) => h('button.xr-tab', { type: 'button', role: 'tab', 'aria-selected': String(tab === key), tabindex: tab === key ? '0' : '-1', dataset: { tab: key }, onclick: () => setTab(key) },
      words, key === 'records' ? h('small', {}, String(state().found.length - ctx.made.items.filter(item => item.brief).length)) : key === 'leads' && unread ? h('small', {}, String(unread)) : null)));
    const leaf = tab === 'claim' ? leafClaim(ctx) : tab === 'records' ? leafRecords(ctx) : tab === 'parties' ? leafParties(ctx) : tab === 'finding' ? leafFinding(ctx) : leafLeads(ctx);
    const scroll = body.scrollTop;
    clear(body).append(...leaf.flat().filter(Boolean));
    body.dataset.tab = tab;
    body.scrollTop = scroll;
    renderTray(ctx);
  }

  // Arrow keys move between leaves, as on any tab list.
  tabBar.addEventListener('keydown', event => {
    const index = TABS.findIndex(([key]) => key === tab);
    const next = event.key === 'ArrowRight' ? TABS[(index + 1) % TABS.length] : event.key === 'ArrowLeft' ? TABS[(index + TABS.length - 1) % TABS.length] : null;
    if (next) { event.preventDefault(); setTab(next[0], { focus: true }); }
  });
  const off = session.on(() => { if (dialog.open && session.open) render(); });

  return {
    dialog,
    /** Opens the casebook, at a leaf if one is named. */
    open(at = null) {
      if (!session.open) return false;
      if (at) tab = at;
      tray = null; selected = null; notice = '';
      render();
      const opened = shell.openDialog(dialog);
      if (opened) body.scrollTop = 0;
      return opened;
    },
    /** Opens at the records that name one card. */
    showCard(cardId) {
      if (!session.open) return false;
      aboutCard = cardId; fromPlace = null; layer = 'all'; tab = 'records'; tray = null; selected = null; notice = '';
      render();
      return shell.openDialog(dialog);
    },
    /** Opens at the parties with one description set out against them. */
    showLook(look) {
      if (!session.open) return false;
      tab = 'parties'; tray = { look }; selected = null; notice = '';
      render();
      return shell.openDialog(dialog);
    },
    /** Opens at the leads with one place set out. */
    showPlace(placeId) {
      if (!session.open) return false;
      tab = 'leads'; tray = { place: placeId }; selected = null; notice = '';
      render();
      return shell.openDialog(dialog);
    },
    /** What a record or card needs to draw itself; shared with the sheets. */
    context,
    /** Records found since the records leaf was last shown. */
    get unseen() { return session.open ? Math.max(0, state().found.length - Math.max(seenUpTo, made().items.filter(item => item.brief).length)) : 0; },
    reset() { tab = 'claim'; layer = 'all'; aboutCard = fromPlace = selected = tray = null; order = 'found'; seenUpTo = 0; notice = ''; },
    dispose() { off(); dialog.remove(); },
  };
}

