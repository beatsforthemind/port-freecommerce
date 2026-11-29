/**
 * The station's named places, located. One function serves the bake, which writes the
 * manifest the case generator reads, and the running app, which has to know where each
 * place is. The naming rule therefore exists once, and coordinates are never stored: they
 * are read off the same builders that draw the station.
 *
 * Nothing here draws. Axes are metres: x east, z south, y up; a place's y is its floor.
 */
import { sectorAt } from './navigation.js';
import { CONCOURSE_LEVELS } from './concourse-levels.js';
import { ESCALATORS } from './escalator-layout.js';
import { DECK_SHOPS } from './data/deck-shops.js';
import { PROMENADE_SHOPS } from './data/promenade-shops.js';

// The four public terminals. The Exchange and the docks publish theirs; the other two are
// placed by main.js at these points.
export const TERMINALS = Object.freeze([
  { id: 'terminal-concourse', name: 'Arrivals terminal', x: -10, z: 18, floor: 0 },
  { id: 'terminal-observation', name: 'Observation terminal', x: 89, z: -20, floor: 2.8 },
  { id: 'terminal-market', name: 'Exchange terminal', layout: 'market', floor: 0 },
  { id: 'terminal-docks', name: 'Docks terminal', layout: 'docks', floor: 0 },
]);
// What each Exchange stall trades in. The stalls themselves, their signs and their keepers
// come from the market's own layout; only the trade is not published there.
export const STALL_TRADES = Object.freeze({ 'stall-salt-static': 'produce', 'stall-hot-noodles': 'food', 'stall-second-orbit': 'salvage', 'stall-after-hours': 'salvage' });

/** The kinds of place with a pass reader that reads whoever walks within reach of it. */
export const READER_KINDS = Object.freeze(['terminal', 'gate', 'escalator']);
/**
 * How near a reader's standing point a figure must come to be read, in metres, and how far
 * apart in height counts as the same floor. The bake promises a pass at a tighter reach than
 * the game uses, so a figure the manifest says is read always is.
 */
export const READER_REACH = 3.6, READER_REACH_BAKED = 2.8, READER_FLOOR = 1.6;

// '06–22' is minutes after midnight, open and close; a close before the open runs past midnight.
export function parseHours(text) {
  if (text == null) return null;
  if (/^always$/i.test(text)) return 'always';
  const match = /^(\d{2})\D(\d{2})$/.exec(text);
  if (!match) throw new Error(`Unreadable opening hours: ${text}`);
  return [Number(match[1]) * 60, Number(match[2]) * 60];
}
const titleCase = text => text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_all, gap, letter) => gap + letter.toUpperCase());
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Every named place: `{id, name, kind, trade, hours, staffed, sector, deck, x, y, z}`.
 * `w` is the built station: `{navigation, station, districts}`, where `station` publishes
 * `landmarks` and `keepers` and each district layout publishes `landmarks`, and the market
 * its `stallkeepers` and `terminal`.
 */
export function listPlaces(w) {
  const nav = w.navigation, places = [];
  const market = w.districts.layouts.find(layout => layout.id === 'market');
  const deckOf = y => CONCOURSE_LEVELS.reduce((best, level) => Math.abs(level.height - y) < Math.abs(best.height - y) ? level : best).number;
  const add = (place, x, z, y) => {
    if (places.some(other => other.id === place.id)) throw new Error(`Two places share the id ${place.id}`);
    const sector = sectorAt(x, z);
    places.push({ ...place, sector, deck: sector === 'concourse' ? deckOf(y) : 1, x, z, y });
  };
  const deckShops = new Map(DECK_SHOPS.map(shop => [shop.name, shop]));
  const promenadeShops = new Map(PROMENADE_SHOPS.map(shop => [shop.name, shop]));
  const staffed = new Set(w.station.keepers.map(keeper => keeper.id));
  // A stall's sign is its name; "/ 24" on a sign means it never closes.
  const stalls = market.stallkeepers.map(keeper => {
    const [sign, suffix] = keeper.stall.split(' / ');
    if (!STALL_TRADES[keeper.id]) throw new Error(`The Exchange has a stall whose trade is not declared: ${keeper.id}`);
    return { id: keeper.id, name: titleCase(sign), trade: STALL_TRADES[keeper.id], hours: suffix === '24' ? 'always' : null, x: keeper.x, z: keeper.z };
  });
  const landmarks = [...w.station.landmarks, ...w.districts.layouts.flatMap(layout => layout.landmarks || [])];
  const notices = [];
  for (const mark of landmarks) {
    const y = mark.y ?? nav.heightAt(mark.x, mark.z), title = mark.title, code = mark.code || '';
    if (promenadeShops.has(title)) {
      const shop = promenadeShops.get(title);
      add({ id: shop.id, name: title, kind: 'shop', trade: shop.type, hours: null, staffed: staffed.has(shop.id) }, mark.x, mark.z, y);
    } else if (deckShops.has(title)) {
      const shop = deckShops.get(title);
      add({ id: shop.id, name: title, kind: 'shop', trade: shop.kind, hours: parseHours(shop.hours), staffed: staffed.has(shop.id) }, mark.x, mark.z, y);
    } else if (stalls.some(stall => stall.name === title)) {
      // The stall is placed below, where its keeper stands; its notice would be a second place of the same name.
    } else if (/ESCALATOR/.test(code)) {
      const name = title.replace(/\.$/, '');
      add({ id: slug(name), name, kind: 'escalator', trade: null, hours: null, staffed: false }, mark.x, mark.z, y);
    } else if (/^GATE \d+/.test(code)) {
      const [gate, service] = code.split(' / ');
      add({ id: slug(gate), name: `${titleCase(gate)}, ${service.toLowerCase()}`, kind: 'gate', trade: null, hours: null, staffed: false }, mark.x, mark.z, y);
    } else notices.push({ mark, y, name: code ? titleCase(code.split(' / ').pop()) : title });
  }
  // A notice is named for where it hangs. Where the same notice hangs on both walls, each says which.
  for (const { mark, y, name } of notices) {
    const twin = notices.filter(other => other.name === name).length > 1;
    const full = twin ? `${name}, ${mark.x < 0 ? 'west' : 'east'}` : name;
    add({ id: slug(full), name: full, kind: 'public', trade: null, hours: null, staffed: false }, mark.x, mark.z, y);
  }
  // A stall is reached at its counter: the nearest public floor to where its keeper stands.
  for (const stall of stalls) add({ id: stall.id, name: stall.name, kind: 'stall', trade: stall.trade, hours: stall.hours, staffed: true }, stall.x, stall.z, 0);
  for (const terminal of TERMINALS) {
    const published = terminal.layout && w.districts.layouts.find(layout => layout.id === terminal.layout).terminal;
    if (terminal.layout && !published) throw new Error(`The ${terminal.layout} layout no longer publishes its terminal.`);
    const x = published ? published.x : terminal.x, z = published ? published.z : terminal.z;
    add({ id: terminal.id, name: terminal.name, kind: 'terminal', trade: null, hours: null, staffed: false }, x, z, nav.heightAt(x, z, terminal.floor));
  }
  for (const keeper of w.station.keepers) if (!places.some(place => place.id === keeper.id)) throw new Error(`A keeper stands at a shop with no place: ${keeper.id}`);
  return places;
}

// Two public places stand on a solid; a visitor reads them from beside it.
const STAND_BESIDE = Object.freeze({ 'optical-array': [92.3, -32, -Math.PI / 2], 'the-common-table': [-87.2, 30.6, Math.PI / 2] });
const PUBLIC_YAW = Object.freeze({ 'quiet-deck': .7086, 'arrivals-sunwalk-west': 0, 'arrivals-sunwalk-east': 0, 'public-promenade': Math.PI / 2 });
const GATE_YAW = Object.freeze({ 'gate-06': Math.PI / 2, 'gate-07': 0, 'gate-08': -Math.PI / 2 });

/**
 * Where a visitor stands to read a place, and which way they face: `{x, y, z, yaw}` with
 * yaw 0 looking north and +π/2 west. Several places' own points are inside a counter, a
 * terminal or a lift bay; these points are on open floor in front of them.
 */
export function standPoint(place, w) {
  const { x, y, z, id } = place, side = Math.sign(x) || 1;
  const facingWall = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  if (place.kind === 'shop') {
    const deckShop = DECK_SHOPS.find(shop => shop.id === id);
    // In front of the middle of the display window, clear of the door and the lift bays.
    if (deckShop) return { x: side * 29.3, y, z: deckShop.z - 2, yaw: facingWall };
    const shop = PROMENADE_SHOPS.find(other => other.id === id);
    return { x, y, z: z + .17 * (shop?.width ?? 0), yaw: facingWall };
  }
  if (place.kind === 'stall') {
    const keeper = w.districts.layouts.find(layout => layout.id === 'market').stallkeepers.find(other => other.id === id);
    const yaw = keeper?.yaw ?? 0;
    return { x: x + Math.sin(yaw) * 1.85, y, z: z + Math.cos(yaw) * 1.85, yaw };
  }
  if (place.kind === 'terminal') {
    const turn = x > 32 ? -Math.PI / 2 : x < -32 ? Math.PI / 2 : 0;
    return { x: x + Math.sin(turn) * 1.6, y, z: z + Math.cos(turn) * 1.6, yaw: turn };
  }
  if (place.kind === 'escalator') {
    const flight = ESCALATORS.reduce((best, other) => Math.hypot(other.x - x, other.bottomZ - z) < Math.hypot(best.x - x, best.bottomZ - z) ? other : best);
    return { x, y, z, yaw: Math.atan2(x - flight.x, z - flight.bottomZ) };
  }
  if (place.kind === 'gate') return { x, y, z, yaw: GATE_YAW[id] ?? 0 };
  if (STAND_BESIDE[id]) return { x: STAND_BESIDE[id][0], y, z: STAND_BESIDE[id][1], yaw: STAND_BESIDE[id][2] };
  // Galleries and overlooks face the hall's centre line.
  return { x, y, z, yaw: PUBLIC_YAW[id] ?? (x < 0 ? -Math.PI / 2 : Math.PI / 2) };
}

// Where the claims office sets its markers about the point a visitor stands at: metres to the right, metres ahead.
const MARKER_OFFSETS = Object.freeze([[-1.05, .7], [1.05, .7], [0, 1.25], [-1.5, -.2], [1.5, -.2], [-.8, -1.1], [.8, -1.1], [0, -1.4]]);

/**
 * Open deck about a standing point for `count` markers: `[{x, y, z}]`, the same points every
 * time. Each is somewhere a visitor can walk to. A point hemmed in on every side still gets
 * its markers, in a row at the visitor's feet.
 */
export function markerSpots(stand, navigation, count) {
  const { x, y, z, yaw } = stand, points = [];
  for (const [right, ahead] of MARKER_OFFSETS) {
    if (points.length === count) break;
    const px = x + Math.cos(yaw) * right - Math.sin(yaw) * ahead, pz = z - Math.sin(yaw) * right - Math.cos(yaw) * ahead;
    const floor = navigation?.heightAt(px, pz, y);
    if (navigation && (!Number.isFinite(floor) || Math.abs(floor - y) > .3 || !navigation.canWalk(px, pz, floor))) continue;
    points.push({ x: px, y: Number.isFinite(floor) ? floor : y, z: pz });
  }
  for (let i = points.length; i < count; i++) points.push({ x: x + Math.cos(yaw) * (i - (count - 1) / 2) * .45, y, z: z - Math.sin(yaw) * (i - (count - 1) / 2) * .45, crowded: true });
  return points;
}

/** `listPlaces` with a `stand` point on each place. */
export function locatePlaces(w) {
  return listPlaces(w).map(place => Object.freeze({ ...place, stand: Object.freeze(standPoint(place, w)) }));
}
