/**
 * What the Examiner meets in the station: a place that holds records (and perhaps a keeper),
 * a party to the claim, and the claims desk itself. Each is one dialog, filled when it opens.
 */
import { availableAt, availableTopics, tracesAt, liveAt, plain } from '../../case/index.js';
import { topicSubject, standing, placeLeads } from '../leads.js';
import { gradeOf, LEVEL_NAMES } from '../session.js';
import { h, clear, recordCard, cardText, bodyShort } from './dom.js';

const PRIMER = [
  ['The port has no police.', 'A wrong done here exists only as a claim lodged at this office. A claim is settled when an Examiner files a Finding that holds.'],
  ['Everyone is three things.', 'A body that is seen, a pass that machines read, and a name that papers hold. No record shows more than one of the three. Tills never see a face; witnesses never see a pass; names exist only on paper.'],
  ['The crime is last shift\'s.', 'The parties to a claim are still on the port and walk it today. Look at a figure and you will learn what they wear, and nothing else.'],
  ['Some things are not on paper.', 'The scene is marked where something was left: walk up to each marker and look. And a reader reads whoever walks within reach of it, so stand by one a party passes today and you will see which pass is in which hand.'],
  ['A Finding has five points.', 'The body, the pass and the name of the one who did it, how it was done, and one point that depends on the kind of claim. The clerk says how many points fail, never which. Three filings are allowed and nothing is timed.'],
];

export function createSheets({ session, station, manifest, shell, field, actions, context }) {
  const made = () => session.made, state = () => session.state;

  function sheet(className, labelId) {
    const eyebrow = h('span.eyebrow', {}), title = h('h2.xr-title', { id: labelId }), body = h('div.xr-leaf', { tabindex: '-1', autofocus: true });
    const dialog = h(`dialog.station-dialog.xr-dialog.${className}`, { 'aria-labelledby': labelId },
      h('div.dialog-top', {}, eyebrow, h('button.close-button', { type: 'button', 'aria-label': 'Close', 'data-close': true }, '×')), title, body);
    document.body.append(dialog);
    shell.registerDialog(dialog);
    return { dialog, eyebrow, title, body };
  }
  const place = sheet('xr-place-sheet', 'xr-place-title'), person = sheet('xr-person-sheet', 'xr-person-title'), desk = sheet('xr-desk', 'xr-desk-title');
  let current = null, fresh = new Set(), pointer = '', pending = null, deskOptions = {};

  const sheetContext = () => ({ ...context(), onCard: cardId => actions.showCard(cardId), onPlace: placeId => actions.showPlace(placeId), onLook: look => actions.showLook(look) });

  function topicWords(ctx, topic) {
    const subject = topicSubject(ctx.made, topic);
    if (topic.kind === 'account') return 'Ask where they were last shift';
    if (topic.kind === 'others') return 'Ask who else they saw';
    if (topic.kind === 'press') return `Put the keeper's denial to them: nobody like them came to ${station.place(subject.f.x).name}`;
    if (topic.kind === 'visitors') return 'Ask which of the parties came by';
    if (topic.kind === 'sale') return `Ask who was served: ${plain(ctx.made, station, subject.text)}`;
    return `Put an account to the keeper: ${bodyShort(ctx, `b${subject.f.s}`)} says they were here`;
  }

  function askedWords(ctx, topic) {
    const subject = topicSubject(ctx.made, topic);
    if (topic.kind === 'account') return 'Asked: where they were last shift';
    if (topic.kind === 'others') return 'Asked: who else they saw';
    if (topic.kind === 'press') return `Pressed: the keeper at ${station.place(subject.f.x).name} denies their account`;
    if (topic.kind === 'visitors') return 'Asked: which of the parties came by';
    if (topic.kind === 'sale') return `Asked about the sale: ${plain(ctx.made, station, subject.text)}`;
    return `Asked about the account of the party in ${bodyShort(ctx, `b${subject.f.s}`)}`;
  }

  /** The topics a figure can be asked, each with its answers once asked. */
  function topicsBlock(ctx, figure) {
    const topics = availableTopics(ctx.made, state(), figure);
    if (!topics.length) return [h('p.xr-empty', {}, 'Nothing to ask yet. Some questions need a record in hand first: a keeper is asked about a sale once you hold its till line.')];
    return topics.map(topic => h('div.xr-topic', {},
      topic.asked
        ? h('p.xr-topic-asked', {}, askedWords(ctx, topic))
        : h('button.xr-ask', { type: 'button', onclick: () => {
          const events = session.dispatch({ type: 'ask', person: figure, topic: topic.id });
          for (const event of events) if (event.type === 'found') fresh.add(event.item);
          actions.heard(events);
          renderCurrent();
        } }, topicWords(ctx, topic), h('span', {}, '↗')),
      topic.asked ? h('div.xr-records', {}, topic.items.map(id => recordCard(ctx, ctx.made.items.find(item => item.id === id), { fresh: fresh.has(id) }))) : null));
  }

  function renderPlace() {
    const ctx = sheetContext(), id = current.place, info = station.place(id);
    const here = ctx.made.items.filter(item => item.at === id && !item.who && !item.brief && state().found.includes(item.id));
    const newly = here.filter(item => fresh.has(item.id)), before = here.filter(item => !fresh.has(item.id));
    const keeper = info.staffed ? station.keeperOf(id) : null, speaks = keeper && ctx.made.staff.includes(keeper);
    const office = id === station.claimsOffice, files = office || info.kind === 'terminal';
    const traces = tracesAt(ctx.made, state(), id), toLook = traces.filter(trace => !trace.found).length;
    const watches = liveAt(ctx.made, state(), id), toWatch = watches.filter(watch => !watch.found).length;
    const due = toWatch ? field.nextAt(id) : null;
    // Where motion is reduced nobody walks, so waiting is the only way anyone arrives.
    const mustWait = Boolean(due) && (due.seconds >= 20 || field.still);
    place.eyebrow.textContent = `${info.kind === 'terminal' ? 'PUBLIC TERMINAL' : info.kind === 'gate' ? 'GATE APPROACH' : office ? 'CLAIMS OFFICE' : 'PORT RECORDS'} / DECK ${String(info.deck).padStart(2, '0')} / ${field.sectorName(info.sector).toUpperCase()}`;
    place.title.textContent = info.name;
    clear(place.body).append(...[
      id === ctx.made.scene ? h('p.xr-lede', {}, 'This is the scene of the claim.') : null,
      traces.length ? h('p.xr-scene-note', {}, toLook
        ? `The office has set out ${traces.length} marker${traces.length > 1 ? 's' : ''} where something was left. ${toLook === traces.length ? 'Walk up to each and look.' : `${toLook} still to look at.`}`
        : `You have looked at ${traces.length > 1 ? `all ${traces.length} markers` : 'the marker'} set out here.`) : null,
      toWatch ? h('section.xr-watch-block', {},
        h('h3.xr-pool-head', {}, 'The reader'),
        h('p', {}, `${toWatch === 1 ? 'One party to the claim walks' : `${toWatch} parties to the claim walk`} within reach of this reader today. It reads every pass that comes near it: be here when they pass and you will see which pass is in which hand.`),
        h('p.xr-watch-due', {}, due ? (!mustWait ? 'Someone on the attendance list is nearly here.' : due.seconds < 20 ? 'Someone on the attendance list is close by.' : `Nobody on the attendance list is near. The next is due in about ${due.seconds < 90 ? 'a minute' : `${Math.round(due.seconds / 60)} minutes`}.`) : 'Nobody on the attendance list is due here for a good while.'),
        h('div.xr-foot-actions', {},
          mustWait ? h('button.enter-button', { type: 'button', dataset: { wait: id }, onclick: () => actions.wait(id) }, 'WAIT AND WATCH', h('span', {}, '↗')) : null,
          h('button.xr-action', { type: 'button', 'data-close': true }, due && !mustWait ? 'Watch the reader' : 'Stand and watch without waiting'))) : null,
      newly.length ? h('h3.xr-pool-head', {}, `Read here just now · ${newly.length}`) : null,
      newly.length ? h('div.xr-records', {}, newly.map(item => recordCard(ctx, item, { fresh: true }))) : null,
      !here.length && !speaks && !toLook && !toWatch ? h('p.xr-empty', {}, 'The port holds nothing here that bears on this claim.') : null,
      before.length ? h('details.xr-rules', { open: !newly.length }, h('summary', {}, `Already in your casebook from here · ${before.length}`), h('div.xr-records', {}, before.map(item => recordCard(ctx, item)))) : null,
      speaks ? h('h3.xr-pool-head', {}, 'The keeper') : null,
      speaks ? topicsBlock(ctx, keeper) : null,
      keeper && !speaks ? h('p.xr-empty', {}, 'The keeper has nothing to say about this claim.') : null,
      h('div.xr-foot-actions', {},
        files && state().status === 'open' ? h('button.enter-button', { type: 'button', onclick: () => actions.casebook('finding') }, 'FILE A FINDING', h('span', {}, '↗')) : null,
        h('button.xr-action', { type: 'button', onclick: () => actions.casebook(newly.length || before.length ? 'records' : null) }, 'Open the casebook'),
        office ? h('button.xr-action', { type: 'button', onclick: () => openDesk() }, 'Claims desk') : null,
        h('button.xr-action.xr-quiet', { type: 'button', 'data-close': true }, 'Back to the station')),
      current.about?.length ? h('p.xr-flavour', {}, current.about.join(' ')) : null,
    ].flat().filter(Boolean));
  }

  function renderPerson() {
    const ctx = sheetContext(), figure = current.person, cardId = `b${ctx.made.bodies.indexOf(figure)}`;
    person.eyebrow.textContent = 'A PARTY TO THE CLAIM / ON THE ATTENDANCE LIST';
    person.title.textContent = cardText(ctx, cardId);
    clear(person.body).append(...[
      h('p.xr-lede', {}, 'They will account for themselves, and may speak of others. What a party says of themselves proves nothing; what they say of another holds, unless they are the one who did it.'),
      topicsBlock(ctx, figure),
      h('div.xr-foot-actions', {},
        h('button.xr-action', { type: 'button', onclick: () => actions.casebook('parties') }, 'Open the casebook'),
        h('button.xr-action.xr-quiet', { type: 'button', 'data-close': true }, 'Back to the station')),
    ].flat().filter(Boolean));
  }

  const renderCurrent = () => { if (current?.place) renderPlace(); else if (current?.person) renderPerson(); };

  /**
   * Reads whatever waits at a place, then shows it with anything the keeper can be asked.
   * `about` is the place's own notice, and `looked` a record just found there by looking.
   */
  function openPlace(placeId, about = [], looked = null) {
    if (!session.open) return false;
    fresh = new Set();
    const events = [];
    if (looked && !state().found.includes(looked)) events.push(...session.dispatch({ type: 'discover', item: looked }));
    for (const id of availableAt(made(), state(), placeId)) events.push(...session.dispatch({ type: 'discover', item: id }));
    for (const event of events) if (event.type === 'found') fresh.add(event.item);
    if (events.length) actions.heard(events);
    current = { place: placeId, about };
    renderPlace();
    const opened = shell.openDialog(place.dialog);
    place.body.scrollTop = 0;
    return opened;
  }

  function openPerson(figure) {
    if (!session.open || !made().bodies.includes(figure)) return false;
    fresh = new Set();
    session.note('met', figure);
    current = { person: figure };
    renderPerson();
    const opened = shell.openDialog(person.dialog);
    person.body.scrollTop = 0;
    return opened;
  }

  // ---------- the claims desk ----------
  function clerkPointer() {
    const view = standing(made(), state(), manifest), parts = [];
    if (view.unread || view.unasked) parts.push(`You have ${view.unread} record${view.unread === 1 ? '' : 's'} still to read and ${view.unasked} question${view.unasked === 1 ? '' : 's'} still to ask. Your leads list them.`);
    else parts.push('You have read everything the port holds on this claim and asked everything there is to ask.');
    if (view.unseen) parts.push(`${view.unseen === 1 ? 'One thing is' : `${view.unseen} things are`} not on paper: a marker at the scene to look at, or a party to watch for at a reader.`);
    if (view.solved) parts.push('On what you hold, the office believes the claim can be settled. The rest is yours to reason.');
    else {
      const left = [['body', 'bodies'], ['pass', 'passes'], ['name', 'names']].map(([key, words]) => `${view.open[key]} of ${view.parties} ${words}`);
      parts.push(`On what you hold, the office could still not exclude ${left.join(', ')}.`);
      const scene = placeLeads(made(), state()).find(row => row.place === made().scene);
      if (scene?.ready) parts.push('Begin at the scene: it says how the thing was done, and that says which register matters.');
    }
    return parts.join(' ');
  }

  function take(options) {
    pending = null; pointer = '';
    try { actions.take(options); }
    catch (error) { pointer = `The clerk could not draw that claim: ${error.message}`; renderDesk(); }
  }
  const randomSeed = () => Math.floor(Math.random() * 900000000) + 1000;

  function renderDesk() {
    const licence = gradeOf(session.licence), first = session.licence.closed.length === 0 && !session.open;
    const stored = session.open ? null : session.peek();
    const linked = deskOptions.linked;
    desk.eyebrow.textContent = 'DECK 01 / WEST FRONTAGE / WITNESSED WHILE YOU WAIT';
    desk.title.textContent = 'Contracts & Claims';
    const offer = (words, note, options, { primary = false } = {}) => h(`button.xr-offer${primary ? '.xr-offer-primary' : ''}`, { type: 'button', onclick: () => {
      if (session.open && state().status === 'open') { pending = { words, options }; renderDesk(); } else take(options);
    } }, h('strong', {}, words), h('small', {}, note), h('b', {}, '↗'));
    clear(desk.body).append(...[
      h('p.xr-licence', {}, h('b', {}, licence.grade), licence.closed ? ` · ${licence.held} held of ${licence.closed} closed` : ' · no claims closed yet'),
      first ? h('p.xr-lede', {}, 'A clerk looks up from the counter. "Examiner? Then you will want a claim. Take a plain one first."') : null,
      pending ? h('div.xr-confirm', { role: 'alertdialog', 'aria-label': 'Set the open claim aside?' },
        h('p', {}, `Taking "${pending.words}" sets ${made().title} aside unresolved. It will not be entered on your licence.`),
        h('div.xr-foot-actions', {},
          h('button.xr-action', { type: 'button', onclick: () => take(pending.options) }, 'Take the new claim'),
          h('button.xr-action', { type: 'button', onclick: () => { pending = null; renderDesk(); } }, 'Keep the open claim'))) : null,
      session.open ? h('section.xr-open-claim', {},
        h('h3.xr-pool-head', {}, state().status === 'open' ? 'Your open claim' : 'Your last claim'),
        h('p.xr-open-title', {}, made().title, h('small', {}, ` · ${LEVEL_NAMES[made().level]}${session.daily ? ' · claim of the day' : ''}`)),
        h('div.xr-foot-actions', {},
          h('button.enter-button', { type: 'button', onclick: () => actions.casebook(state().status === 'open' ? null : 'finding') }, 'OPEN THE CASEBOOK', h('span', {}, '↗')),
          state().status === 'open' ? h('button.xr-action', { type: 'button', onclick: () => { pointer = clerkPointer(); renderDesk(); } }, 'Ask the clerk for a pointer') : null,
          state().status === 'open' ? h('button.xr-action.xr-quiet', { type: 'button', onclick: () => actions.leave() }, 'Set it aside') : null),
        pointer ? h('p.xr-pointer', { role: 'status' }, pointer) : null) : null,
      !session.open && pointer ? h('p.xr-pointer', { role: 'status' }, pointer) : null,
      stored ? offer(`Resume ${stored.title}`, `${LEVEL_NAMES[stored.level]} · as you left it`, { resume: true }, { primary: true }) : null,
      linked ? offer(linked.claim === 'today' ? 'The claim of the day' : `The claim you were sent · seed ${linked.claim}`, `${LEVEL_NAMES[linked.level] || 'Contested'} · the same claim for everyone with the link`, linked.claim === 'today' ? { daily: true } : { seed: Number(linked.claim), level: LEVEL_NAMES[linked.level] ? linked.level : 'standard' }, { primary: !stored }) : null,
      h('h3.xr-pool-head', {}, 'Claims waiting'),
      offer('A plain claim', 'Four parties, nobody lying but the one who did it. Start here.', { seed: randomSeed(), level: 'easy' }, { primary: first && !linked && !stored }),
      offer('A contested claim', 'Five parties. One of the innocent has an errand to hide, and a pass may have been copied.', { seed: randomSeed(), level: 'standard' }),
      offer('A tangled claim', 'Six parties, vaguer witnesses, less on paper, and more often a copied pass.', { seed: randomSeed(), level: 'hard' }),
      offer(`The claim of the day${session.dailyDone() ? ' · closed' : ''}`, 'Contested. The same claim for every Examiner today.', { daily: true }),
      h('details.xr-rules', { open: first }, h('summary', {}, 'How an Examiner works'),
        PRIMER.map(([head, words]) => h('p', {}, h('b', {}, `${head} `), words)),
        h('p', {}, 'Your casebook opens with ', h('span.keycap', {}, 'C'), ' or the casebook button. Records are read where the port keeps them; people are asked where they stand.')),
      deskOptions.about?.length ? h('p.xr-flavour', {}, deskOptions.about.join(' ')) : null,
    ].flat().filter(Boolean));
  }

  /** Opens the claims desk. `linked` is a claim carried by the page's address; `about` the office's own notice. */
  function openDesk(options = null) {
    if (options) deskOptions = { ...deskOptions, ...options };
    pending = null; pointer = deskOptions.message || '';
    deskOptions.message = '';
    renderDesk();
    const opened = shell.openDialog(desk.dialog);
    desk.body.scrollTop = 0;
    return opened;
  }

  const off = session.on(() => { if (place.dialog.open || person.dialog.open) renderCurrent(); });

  return {
    openPlace, openPerson, openDesk,
    /** Forgets a linked claim once it has been taken, so the desk stops offering it. */
    clearLinked() { deskOptions.linked = null; },
    dispose() { off(); place.dialog.remove(); person.dialog.remove(); desk.dialog.remove(); },
  };
}
