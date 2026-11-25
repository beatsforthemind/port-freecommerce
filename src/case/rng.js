/**
 * The case generator's only source of chance: seeded, repeatable, and whole numbers throughout.
 * Each stage of generation draws from its own named stream, so a change to one stage (the
 * wording, say) cannot move the draws of another (who did it).
 */

// A string hashed to a run of 32-bit seeds.
function seeds(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = h << 13 | h >>> 19;
  }
  return () => {
    h = Math.imul(h ^ h >>> 16, 2246822507);
    h = Math.imul(h ^ h >>> 13, 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

const SPAN = 4294967296;

/** A stream of draws for one stage of one case. `seed` is a number or a string. */
export function stream(seed, name) {
  const next = seeds(`${seed}/${name}`);
  let a = next(), b = next(), c = next(), d = next();
  function u32() {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ b >>> 9;
    b = c + (c << 3) | 0;
    c = c << 21 | c >>> 11;
    c = c + t | 0;
    return t >>> 0;
  }
  for (let i = 0; i < 12; i++) u32();
  /** A whole number from 0 to n - 1, each equally likely. Draws again where a remainder would favour the low values. */
  function int(n) {
    if (!(n >= 1)) throw new Error(`Cannot draw from ${n} choices.`);
    const limit = SPAN - SPAN % n;
    let value = u32();
    while (value >= limit) value = u32();
    return value % n;
  }
  const range = (low, high) => high <= low ? low : low + int(high - low + 1);
  const pick = list => list[int(list.length)];
  /** True `part` times in `whole`. */
  const chance = (part, whole) => int(whole) < part;
  function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  const sample = (list, count) => shuffle(list).slice(0, count);
  return { int, range, pick, chance, shuffle, sample };
}
