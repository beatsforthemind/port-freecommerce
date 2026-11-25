/**
 * Guarded browser storage. A browser may refuse storage outright (private modes, embedded
 * frames, a full quota); every call here then answers as if nothing were stored, and the
 * caller keeps its setting in memory.
 */
export const STORAGE_KEYS = Object.freeze({
  audioVolume: 'pfc-audio-volume',
  footsteps: 'pfc-audio-footsteps',
});

export const storage = Object.freeze({
  /** The stored string, or null when there is none or storage is unavailable. */
  read(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  /** Stores `value` as a string. Returns whether the browser kept it. */
  write(key, value) {
    try { localStorage.setItem(key, String(value)); return true; } catch { return false; }
  },
  /** Forgets `key`. Returns whether the browser allowed it. */
  remove(key) {
    try { localStorage.removeItem(key); return true; } catch { return false; }
  },
});
