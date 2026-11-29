/**
 * The claim out in the station: which figure the Examiner is looking at, what is in reach,
 * where records wait, and the bearing to a place they asked to be guided to. It reads the
 * station through the `world` record and adds one provider to the station's interactions.
 */
import { describeLook, tracesAt, liveAt } from '../case/index.js';
import { placeLeads, peopleLeads } from './leads.js';
import { READER_REACH, READER_REACH_BAKED, READER_FLOOR } from '../places.js';
import { sectorAt } from '../navigation.js';
import { CONCOURSE_LEVELS } from '../concourse-levels.js';

const REACH_PLACE = 3.7, REACH_AIMED = 4.6, REACH_NEAR = 2.3, AIM_RANGE = 18, FILE_REACH = 6;
// A marker is looked at from beside it. A reader is watched from anywhere on its floor within sight of it.
const REACH_MARKER = 1.25, WATCH_RANGE = 18, WAIT_LIMIT = 900;
// Where the office sets its markers about the point a visitor stands at: metres to the right, metres ahead.
const MARKER_SPOTS = [[-1.05, .7], [1.05, .7], [0, 1.25], [-1.5, -.2], [1.5, -.2], [-.8, -1.1], [.8, -1.1], [0, -1.4]];
const SECTOR_WORDS = { concourse: 'the concourse', observation: 'the observation gallery', market: 'the Exchange', docks: 'the transit docks' };
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const stripTags = text => String(text).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
const deckOf = y => CONCOURSE_LEVELS.reduce((best, level) => Math.abs(level.height - y) < Math.abs(best.height - y) ? level : best).number;

export function createField({ session, station, manifest, world, interactions, hud, layer, open }) {
  const places = new Map(world.places.map(place => [place.id, place]));
  const figures = manifest.figures.map(figure => ({ id: figure.id, keeper: figure.place, words: describeLook(figure.wardrobe) }));
  const filePlaces = [station.claimsOffice, ...world.places.filter(place => place.kind === 'terminal').map(place => place.id)];
  const spot = { x: 0, y: 0, z: 0, yaw: 0, height: 0 };
  const entries = new Map();
  // What the claim makes of each place, worked out again whenever the claim changes.
  let active = new Map(), parties = [], rings = [], aimed = null, sinceAim = 1, stale = true;
  const partySpots = [];
  // What lies at the scene, one marker each, and the parties still to be watched for at a reader.
  let markers = [], watches = [], markersFor = null;

  /** Open deck about the scene for the office's markers: the same points for the same claim. */
  function markerPoints(scene, count) {
    const { x, y, z, yaw } = scene.stand, nav = world.navigation, points = [];
    for (const [right, ahead] of MARKER_SPOTS) {
      if (points.length === count) break;
      const px = x + Math.cos(yaw) * right - Math.sin(yaw) * ahead, pz = z - Math.sin(yaw) * right - Math.cos(yaw) * ahead;
      const floor = nav?.heightAt(px, pz, y);
      if (nav && (!Number.isFinite(floor) || Math.abs(floor - y) > .3 || !nav.canWalk(px, pz, floor))) continue;
      points.push({ x: px, y: Number.isFinite(floor) ? floor : y, z: pz });
    }
    // A scene hemmed in on every side still gets its markers, in a row at the visitor's feet.
    for (let i = points.length; i < count; i++) points.push({ x: x + Math.cos(yaw) * (i - (count - 1) / 2) * .45, y, z: z - Math.sin(yaw) * (i - (count - 1) / 2) * .45 });
    return points;
  }

  function refresh() {
    stale = false;
    active = new Map(); parties = []; rings = [];
    if (!session.open) return;
    const made = session.made, state = session.state;
    const row = id => { if (!active.has(id)) active.set(id, { id, ready: 0, ask: 0, look: 0, live: 0, keeper: null, files: false, records: 0 }); return active.get(id); };
    for (const lead of placeLeads(made, state)) { const entry = row(lead.place); entry.ready = lead.ready; entry.look = lead.look; entry.live = lead.live; entry.records = lead.total; }
    for (const person of peopleLeads(made, state)) {
      if (person.role === 'party') parties.push({ figure: person.figure, open: person.open });
      else { const entry = row(person.place); entry.keeper = person.figure; entry.ask = person.open; }
    }
    for (const id of filePlaces) row(id).files = true;
    for (const entry of active.values()) {
      const place = places.get(entry.id);
      if (place && (entry.ready || entry.ask || entry.look || entry.live)) rings.push(place.stand);
    }
    layer.setRings(rings);
    const scene = places.get(made.scene), traces = scene ? tracesAt(made, state, made.scene) : [];
    if (markersFor !== made) { markersFor = made; markers = scene ? markerPoints(scene, traces.length).map((point, i) => ({ ...point, id: traces[i].id, number: i + 1, found: false })) : []; }
    markers.forEach((marker, i) => { marker.found = traces[i].found; });
    layer.setMarkers(markers);
    watches = [];
    for (const entry of active.values()) if (entry.live) for (const watch of liveAt(made, state, entry.id)) if (!watch.found) watches.push({ id: watch.id, figure: watch.figure, place: entry.id, party: made.bodies.indexOf(watch.figure) });
  }

  function entryFor(key, hint, use) {
    let entry = entries.get(key);
    if (!entry) { entry = { key, hint, use }; entries.set(key, entry); }
    entry.hint = hint; entry.use = use;
    return entry;
  }

  function placeHint(entry, name) {
    if (entry.id === station.claimsOffice) return entry.ready ? `Contracts & Claims: ${entry.ready} to read` : 'Contracts & Claims';
    if (entry.ready && entry.ask) return `Read the records and ask the keeper at ${name}`;
    if (entry.ready) return `Read the records at ${name} · ${entry.ready}`;
    if (entry.ask) return `Ask the keeper at ${name}`;
    if (entry.look) return `The scene at ${name}: ${entry.look} marker${entry.look > 1 ? 's' : ''} to look at`;
    if (entry.live) return `Watch the reader at ${name}`;
    if (entry.files && session.state.status === 'open') return `File a Finding at the ${name}`;
    return `Look again at ${name}`;
  }

  /** The station asks this each frame: what of the claim is in reach of the eye at `position`. */
  function find(position) {
    if (!session.open) return null;
    if (stale) refresh();
    const feet = position.y - 1.75;
    // What the Examiner is looking at comes first: a party in view, then the place they stand
    // at, then a party who is merely close by.
    let party = null, nearParty = null, nearest = REACH_NEAR;
    for (let i = 0; i < parties.length; i++) {
      const at = partySpots[i];
      if (!at || !at.ok || Math.abs(at.y - feet) > 1.6) continue;
      const distance = Math.hypot(at.x - position.x, at.z - position.z);
      if (aimed === parties[i].figure && distance < REACH_AIMED) party = parties[i];
      else if (distance < nearest) { nearParty = parties[i]; nearest = distance; }
    }
    const speak = who => entryFor(who.figure, 'Speak with this party', () => open.person(who.figure));
    if (party) return speak(party);
    // Then what lies at the Examiner's feet: a marker not yet looked at.
    let marker = null;
    nearest = REACH_MARKER;
    for (const other of markers) {
      if (other.found || Math.abs(other.y - feet) > 1.6) continue;
      const distance = Math.hypot(other.x - position.x, other.z - position.z);
      if (distance < nearest) { marker = other; nearest = distance; }
    }
    if (marker) return entryFor(`marker-${marker.number}`, `Marker ${marker.number}: look at what lies here`, () => open.trace(marker.id, session.made.scene));
    let best = null;
    nearest = REACH_PLACE;
    for (const entry of active.values()) {
      const place = places.get(entry.id);
      if (!place || Math.abs(place.stand.y - feet) > 1.6) continue;
      const distance = Math.hypot(place.stand.x - position.x, place.stand.z - position.z);
      if (distance < nearest) { best = entry; nearest = distance; }
    }
    if (!best) return nearParty ? speak(nearParty) : null;
    const place = places.get(best.id);
    return entryFor(best.id, placeHint(best, place.name), () => open.place(best.id, (interactions.get(best.id)?.text || []).map(stripTags)));
  }
  const removeProvider = interactions.addProvider(find, .5);

  /** Once a frame while a claim is open. */
  function tick(dt) {
    if (!session.open) return;
    if (stale) refresh();
    const camera = world.camera, eye = camera.position, feet = eye.y - 1.75;
    const made = session.made;
    // Where the parties are now: asked every frame, since they walk.
    for (let i = 0; i < parties.length; i++) {
      const at = partySpots[i] || (partySpots[i] = { x: 0, y: 0, z: 0, height: 0, ok: false });
      at.ok = parties[i].figure !== made.hide && world.locate(parties[i].figure, spot);
      if (at.ok) { at.x = spot.x; at.y = spot.y; at.z = spot.z; at.height = spot.height; }
    }
    // A mark over each party already spoken with.
    layer.beginMarks(dt, world.reducedMotion);
    for (let i = 0; i < parties.length; i++) if (partySpots[i].ok && session.notes.met.includes(parties[i].figure)) layer.mark(partySpots[i].x, partySpots[i].y + partySpots[i].height + .3, partySpots[i].z);
    layer.endMarks();

    // What the figure straight ahead is wearing. Twelve times a second is plenty.
    sinceAim += dt;
    if (sinceAim >= .08) {
      sinceAim = 0;
      // A figure is in view when the line of sight passes their standing height: within
      // arm's width of their axis, and between their feet and just over their crown.
      const yaw = camera.rotation.y, pitch = camera.rotation.x, slope = Math.tan(Math.max(-1.3, Math.min(1.3, pitch)));
      const hx = -Math.sin(yaw), hz = -Math.cos(yaw);
      let best = null, bestDistance = AIM_RANGE;
      for (const figure of figures) {
        if (figure.id === made.hide || !world.locate(figure.id, spot)) continue;
        if (Math.abs(spot.y - feet) > 2.6) continue;
        const dx = spot.x - eye.x, dz = spot.z - eye.z, ahead = dx * hx + dz * hz;
        if (ahead < .25 || ahead > bestDistance) continue;
        if (Math.abs(dx * hz - dz * hx) > .4 + ahead * .012) continue;
        const sight = eye.y + slope * ahead;
        if (sight < spot.y - .1 || sight > spot.y + spot.height + .35) continue;
        best = figure; bestDistance = ahead;
      }
      aimed = best?.id || null;
      if (!best) hud.setAim(null);
      else hud.setAim(capital(best.words), made.bodies.includes(best.id) ? 'ON THE ATTENDANCE LIST' : best.keeper ? `KEEPER · ${station.place(best.keeper).name.toUpperCase()}` : '');
    }

    // A reader reads whoever walks within reach of it. The Examiner has only to be there to see who.
    let watching = '';
    for (const watch of watches) {
      const place = places.get(watch.place), at = partySpots[watch.party];
      if (!place || Math.abs(place.stand.y - feet) > 1.6 || Math.hypot(place.stand.x - eye.x, place.stand.z - eye.z) > WATCH_RANGE) continue;
      watching = place.name;
      if (at && at.ok && Math.abs(at.y - place.stand.y) < READER_FLOOR && Math.hypot(at.x - place.stand.x, at.z - place.stand.z) < READER_REACH) { open.watched(watch.id); break; }
    }
    hud.setWatch(watching ? `WATCHING THE READER · ${watching.toUpperCase()}` : null);

    // The bearing to the place asked for, until the Examiner is standing at it.
    const guide = session.notes.guide && places.get(session.notes.guide);
    if (!guide) { hud.setWay(null); layer.setBeam(null); return; }
    const dx = guide.stand.x - eye.x, dz = guide.stand.z - eye.z, metres = Math.hypot(dx, dz), sameFloor = Math.abs(guide.stand.y - feet) < 1.6;
    if (metres < 2.6 && sameFloor) { session.guide(null); return; }
    const yaw = camera.rotation.y;
    const ahead = -dx * Math.sin(yaw) - dz * Math.cos(yaw), right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const floorWords = sameFloor ? '' : guide.sector === 'concourse' ? ` · Deck ${String(guide.deck).padStart(2, '0')}` : ` · ${capital(SECTOR_WORDS[guide.sector] || guide.sector)}`;
    hud.setWay(`${guide.name} · ${Math.round(metres)} m${floorWords}`, Math.atan2(right, ahead));
    layer.setBeam(guide.stand);
  }

  const offSession = session.on(() => { stale = true; });

  return {
    tick,
    /** The located place, or null if the station does not have it. */
    place: id => places.get(id) || null,
    sectorName: sector => capital(SECTOR_WORDS[sector] || sector),
    sectorOf: (x, z) => sectorAt(x, z),
    /** The number of the concourse deck nearest a height. */
    deckAt: y => deckOf(y),
    /** Where a party was last seen: a sector, and a deck in the concourse. Never nearer than that. */
    whereabouts(figure, short = false) {
      if (!session.open || figure === session.made.hide || !world.locate(figure, spot)) return '';
      const sector = sectorAt(spot.x, spot.z);
      const where = sector === 'concourse' ? `on Deck ${String(deckOf(spot.y)).padStart(2, '0')} of the concourse` : `in ${SECTOR_WORDS[sector]}`;
      return short ? `today: ${where}` : `The service units last noted them ${where}.`;
    },
    /** Whether a Finding can be filed from where the Examiner stands, and the nearest place it can. */
    canFile() {
      const eye = world.camera.position, feet = eye.y - 1.75;
      let nearest = null, best = Infinity, ok = false;
      for (const id of filePlaces) {
        const place = places.get(id);
        if (!place) continue;
        const flat = Math.hypot(place.stand.x - eye.x, place.stand.z - eye.z), distance = flat + Math.abs(place.stand.y - feet) * 3;
        if (flat < FILE_REACH && Math.abs(place.stand.y - feet) < 1.6) ok = true;
        if (distance < best) { best = distance; nearest = id; }
      }
      return { ok, nearest };
    },
    /** Metres from the Examiner to where a place is read, with a penalty for another deck; null if unknown. */
    distanceTo(id) {
      const place = places.get(id);
      if (!place) return null;
      const eye = world.camera.position;
      return Math.hypot(place.stand.x - eye.x, place.stand.z - eye.z) + Math.abs(place.stand.y - (eye.y - 1.75)) * 3;
    },
    /**
     * How long until a party still to be watched for next walks within reach of a reader, in
     * seconds, if nobody delays them: `{seconds}`, or null when none is due in a quarter of an hour.
     */
    nextAt(placeId) {
      if (stale) refresh();
      const place = places.get(placeId), due = watches.filter(watch => watch.place === placeId);
      if (!place || !due.length) return null;
      for (let seconds = 0; seconds <= WAIT_LIMIT; seconds++) for (const watch of due) {
        if (!world.locateAhead(watch.figure, seconds, spot)) continue;
        if (Math.abs(spot.y - place.stand.y) < READER_FLOOR && Math.hypot(spot.x - place.stand.x, spot.z - place.stand.z) < READER_REACH_BAKED) return { seconds };
      }
      return null;
    },
    /** True where motion is reduced and the crowd stands still. */
    get still() { return Boolean(world.reducedMotion); },
    /** The office's markers at the scene: `[{id, number, x, y, z, found}]`. */
    get markers() { if (stale) refresh(); return markers; },
    /** The party the Examiner is looking at, if any. */
    get aimed() { return aimed; },
    get rings() { return rings.length; },
    invalidate() { stale = true; },
    clear() { hud.setAim(null); hud.setWay(null); hud.setWatch(null); layer.clear(); aimed = null; markersFor = null; markers = []; watches = []; stale = true; },
    dispose() { offSession(); removeProvider(); entries.clear(); },
  };
}
