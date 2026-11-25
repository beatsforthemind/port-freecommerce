/**
 * The baked station manifest, read once and indexed. Everything the case code knows about the
 * station comes through here: places, walking minutes, opening hours and what figures wear.
 */

/** The wardrobe attributes a description may mention, in the order they are spoken. */
export const LOOK_KEYS = Object.freeze(['cut', 'colour', 'head', 'pack', 'armband']);

/** True where a wardrobe has every attribute a description names. */
export function wears(wardrobe, look) {
  for (const key in look) if (wardrobe[key] !== look[key]) return false;
  return true;
}

const cache = new WeakMap();

export function stationOf(manifest) {
  let station = cache.get(manifest);
  if (station) return station;
  const index = new Map(manifest.places.map((place, i) => [place.id, i]));
  // Whole minutes, rounded up: nobody arrives early.
  const minutes = manifest.seconds.map(row => row.map(seconds => (seconds + 59 - (seconds + 59) % 60) / 60));
  const figures = new Map(manifest.figures.map(figure => [figure.id, figure]));
  const keepers = new Map(manifest.figures.filter(figure => figure.place).map(figure => [figure.place, figure.id]));
  station = Object.freeze({
    manifest,
    name: manifest.station.name,
    claimsOffice: manifest.station.claimsOffice,
    places: manifest.places,
    units: manifest.units,
    place(id) {
      const i = index.get(id);
      if (i === undefined) throw new Error(`Unknown place: ${id}`);
      return manifest.places[i];
    },
    /** Whole minutes to walk from one place to another at the residents' pace. */
    walk(from, to) { return from === to ? 0 : minutes[index.get(from)][index.get(to)]; },
    figure(id) {
      const figure = figures.get(id);
      if (!figure) throw new Error(`Unknown figure: ${id}`);
      return figure;
    },
    /** The figure who keeps a staffed place, or null. */
    keeperOf(placeId) { return keepers.get(placeId) || null; },
    /** Whether a place trades at a minute of the day. A place with no posted hours never closes. */
    openAt(placeId, minuteOfDay) {
      const hours = manifest.places[index.get(placeId)].hours;
      if (hours === null || hours === 'always') return true;
      const m = (minuteOfDay % 1440 + 1440) % 1440, [open, close] = hours;
      return open < close ? m >= open && m < close : m >= open || m < close;
    },
  });
  cache.set(manifest, station);
  return station;
}
