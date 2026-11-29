/**
 * The Examiner's game, assembled. This file and everything it imports load only when a
 * visitor opens the door (src/app/examiner-door.js): the case generator, the station
 * manifest, the interface and its styles.
 */
import './game.css';
import manifest from '../data/station-manifest.json';
import { stationOf, plain } from '../case/index.js';
import { createSession } from './session.js';
import { placeLeads, peopleLeads } from './leads.js';
import { createCasebook } from './ui/casebook.js';
import { createSheets } from './ui/sheets.js';
import { createHud } from './ui/hud.js';
import { createMapMarks } from './ui/map.js';
import { createLayer } from './layer.js';
import { createField } from './field.js';
import { createCues } from './cues.js';

export async function createGame({ shell, interactions, storage, world, visit }) {
  const station = stationOf(manifest);
  // The manifest was baked from this station. If the two have drifted, walking times and
  // wardrobes are wrong as well, and no claim should be opened on them.
  const live = new Map(world.places.map(place => [place.id, place]));
  const drift = manifest.places.filter(place => !live.has(place.id) || live.get(place.id).staffed !== place.staffed || live.get(place.id).deck !== place.deck);
  if (drift.length || live.size !== manifest.places.length) throw new Error(`The station manifest is stale (${drift.length} places differ). Run node scripts/bake-station.mjs.`);

  const isTouch = document.body.classList.contains('touch-device');
  const session = createSession({ manifest, storage });
  // A claim left open on an older register cannot be taken up again. The clerk says so once.
  let lapsed = session.dropStale();
  const cues = createCues({ audio: () => world.audio });
  const layer = createLayer({ scene: world.scene });
  let casebook, sheets, field;
  const hud = createHud({ isTouch, onCasebook: () => casebook.open(), onStopGuide: () => session.guide(null) });

  const address = () => {
    try {
      const url = new URL(location.href);
      if (session.open) { url.searchParams.set('claim', session.daily ? 'today' : String(session.made.seed)); if (session.daily) url.searchParams.delete('level'); else url.searchParams.set('level', session.made.level); }
      else { url.searchParams.delete('claim'); url.searchParams.delete('level'); }
      history.replaceState(null, '', url);
    } catch { /* An embedded page may not own its address. */ }
  };

  // Figures taken out of today's crowd while a claim is open: the deceased.
  const hidden = new Set();
  /** Shows or hides everything that belongs to an open claim. */
  function sync() {
    const open = session.open;
    hud.show(open);
    for (const figure of hidden) if (!open || session.made.hide !== figure || session.state.status !== 'open') { world.setHidden(figure, false); hidden.delete(figure); }
    if (open && session.made.hide && session.state.status === 'open' && !hidden.has(session.made.hide)) { world.setHidden(session.made.hide, true); hidden.add(session.made.hide); }
    if (open) hud.setClaim(session.made.title.split(':')[0].toUpperCase(), casebook?.unseen || 0);
    else field?.clear();
    address();
  }

  const actions = {
    guide: placeId => session.guide(placeId),
    casebook: tab => casebook.open(tab),
    showCard: cardId => casebook.showCard(cardId),
    showPlace: placeId => casebook.showPlace(placeId),
    showLook: look => casebook.showLook(look),
    desk: () => sheets.openDesk(),
    /** Something was just read or heard. */
    heard(events) {
      const found = events.filter(event => event.type === 'found').length, cards = events.filter(event => event.type === 'card');
      if (!found) return;
      cues.play('paper');
      const ctx = casebook.context();
      const news = cards.filter(event => /^(how|tie):/.test(event.card)).map(event => plain(session.made, station, ctx.made.cards.find(card => card.id === event.card).label));
      shell.toast(`IN YOUR CASEBOOK / ${found} record${found > 1 ? 's' : ''}${news.length ? ` · new card: ${news.join(', ')}` : ''}`);
    },
    filed(verdict) {
      cues.play(verdict.holds ? 'holds' : 'fails');
      shell.toast(verdict.holds ? 'CONTRACTS & CLAIMS / The Finding holds.' : `CONTRACTS & CLAIMS / The Finding fails on ${verdict.failed} point${verdict.failed > 1 ? 's' : ''}.`);
    },
    async share() {
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('claim', session.daily ? 'today' : String(session.made.seed));
      if (!session.daily) url.searchParams.set('level', session.made.level);
      try { await navigator.clipboard.writeText(url.href); shell.toast('LINK COPIED / Anyone who opens it is offered this same claim.'); }
      catch { shell.toast(`CLAIM LINK / ${url.href}`); }
    },
    leave() {
      const title = session.made.title.split(':')[0];
      const open = session.state.status === 'open';
      session.setAside();
      shell.closeAllDialogs();
      shell.toast(open ? `${title.toUpperCase()} SET ASIDE / It waits for you at Contracts & Claims.` : 'CONTRACTS & CLAIMS / The claim is closed.');
    },
    /** Stands by a reader until the next party due there is nearly in reach. The crowd's day moves on; nothing else does. */
    async wait(placeId) {
      const due = field.nextAt(placeId);
      shell.closeAllDialogs();
      if (!due) return;
      // The party is left a few paces short, to be seen walking up. Where motion is reduced
      // nobody walks, and the wait ends with them standing in reach.
      const seconds = world.reducedMotion ? due.seconds + .5 : due.seconds - 4;
      if (seconds <= 0) return;
      await hud.veil('You wait by the reader.', () => world.wait(seconds));
      // A touch screen has no pointer to capture, and asking for one swallows its taps.
      if (!isTouch) world.controls?.requestLock();
    },
    take(options) {
      if (options.resume) { if (!session.resume()) { sheets.openDesk({ message: 'The clerk cannot find that claim. It was drawn on an older register and has been closed.' }); return; } }
      else session.start(options);
      sheets.clearLinked();
      casebook.reset();
      cues.play('stamp');
      casebook.open('claim');
    },
  };

  field = createField({ session, station, manifest, world, interactions, hud, layer, open: {
    place: (id, about) => sheets.openPlace(id, about),
    person: figure => sheets.openPerson(figure),
    // A marker looked at: the scene's sheet opens with what lay there.
    trace: (itemId, placeId) => sheets.openPlace(placeId, (interactions.get(placeId)?.text || []).map(text => String(text).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')), itemId),
    // A party walked within reach of a reader while the Examiner watched.
    watched(itemId) {
      const events = session.dispatch({ type: 'discover', item: itemId });
      if (!events.some(event => event.type === 'found')) return;
      const item = session.made.items.find(other => other.id === itemId);
      cues.play('paper');
      hud.showPrint(item.kind === 'shy' ? 'THE READER STAYS SILENT' : 'THE READER PRINTS', plain(session.made, station, item.text));
    },
  } });
  casebook = createCasebook({ session, station, shell, field, actions });
  sheets = createSheets({ session, station, manifest, shell, field, actions, context: () => casebook.context() });
  const mapMarks = createMapMarks({ session, shell, field, world });

  const offSession = session.on(events => {
    if (events.some(event => ['opened', 'closed', 'verdict', 'found'].includes(event.type))) sync();
  });
  // What the game's own work costs each frame, as a running mean in milliseconds.
  let frameCost = 0;
  const offFrame = world.onFrame(dt => {
    if (!session.open || shell.mode === 'arrival') return;
    const started = performance.now();
    field.tick(dt);
    frameCost += (performance.now() - started - frameCost) * .02;
  });
  const offKey = shell.onKey(event => {
    if (event.code !== 'KeyC' || !session.open || event.target?.tagName === 'SELECT') return;
    event.preventDefault();
    if (casebook.dialog.open) { shell.closeAllDialogs(); world.controls?.requestLock(); } else casebook.open();
  });
  // The count of records not yet looked at in the casebook is settled when it closes.
  casebook.dialog.addEventListener('close', () => { if (session.open) hud.setClaim(session.made.title.split(':')[0].toUpperCase(), casebook.unseen); });
  // Leaving for the title view puts the claim down; it stays stored.
  const offMode = shell.onModeChange(next => { if (next === 'arrival' && session.open) { session.setAside(); } });

  // A small bridge for scripted play, beside the station's own.
  if (window.stationExperience) window.stationExperience.examiner = {
    /** The session itself, for scripts/play-claim.mjs. */
    session,
    /** What is still to read and to ask: place ids, keepers' place ids, and parties' figure ids. */
    get pending() {
      if (!session.open) return { places: [], keepers: [], parties: [], markers: [], readers: [] };
      const people = peopleLeads(session.made, session.state).filter(row => row.open);
      return {
        // Markers at the scene not yet looked at, with where each stands, and readers with a party still to watch for.
        markers: field.markers.filter(marker => !marker.found).map(marker => ({ id: marker.id, number: marker.number, x: marker.x, y: marker.y, z: marker.z })),
        readers: placeLeads(session.made, session.state).filter(row => row.live).map(row => row.place),
        places: placeLeads(session.made, session.state).filter(row => row.ready).map(row => row.place),
        keepers: people.filter(row => row.role === 'keeper').map(row => row.place),
        parties: people.filter(row => row.role === 'party').map(row => row.figure),
      };
    },
    get state() {
      if (!session.open) return { open: false, licence: session.licence.closed.length };
      const made = session.made, state = session.state;
      return { open: true, title: made.title, seed: made.seed, level: made.level, frame: made.frame, status: state.status, found: state.found.length, total: made.items.length, filings: state.filings.length, links: state.links.length, guide: session.notes.guide, hide: made.hide, scene: made.scene, licence: session.licence.closed.length, aimed: field.aimed, rings: field.rings, layer: layer.stats, frameMs: frameCost };
    },
  };

  sync();
  return {
    session,
    /** Opens the claims desk. `linked` is a claim carried by the page address; `arriving` is true when the visitor came straight from the title view. */
    openDesk({ linked = null, arriving = false } = {}) {
      const about = interactions.get(station.claimsOffice)?.text || [];
      // A visitor who left a claim open and walks back in by the claim button picks it up at once.
      if (arriving && !linked && !session.open && session.peek() && session.resume()) { casebook.reset(); casebook.open('claim'); return; }
      sheets.openDesk({ linked, about, message: lapsed ? 'The clerk cannot find the claim you left open. It was drawn on an older register and has been closed.' : '' });
      lapsed = false;
    },
    dispose() {
      offSession(); offFrame(); offKey(); offMode();
      for (const figure of hidden) world.setHidden(figure, false);
      field.dispose(); casebook.dispose(); sheets.dispose(); hud.dispose(); layer.dispose(); cues.dispose(); mapMarks.dispose();
    },
  };
}

