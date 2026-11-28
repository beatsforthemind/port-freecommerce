/**
 * One Examiner's work: the claim in hand, the notes kept beside it, and the licence record
 * of claims closed. It owns no page and no clock of its own: storage and the date are handed
 * in, so the whole of it runs in Node.
 *
 * Stored under two keys. `pfc-claim` is the open claim: the case generator's own save (a
 * seed and ids, never the case), the player's notes, and a mark of which station it was
 * drawn on. `pfc-licence` is the record of closed claims. A stored claim that no longer
 * fits the station or the generator is dropped, never repaired.
 */
import { generateCase, initialState, reduce, save, load, CASE_VERSION, FILINGS_ALLOWED } from '../case/index.js';

export const SAVE_KEY = 'pfc-claim';
export const LICENCE_KEY = 'pfc-licence';
export const SESSION_VERSION = 1;
export const LEVEL_NAMES = Object.freeze({ easy: 'Plain', standard: 'Contested', hard: 'Tangled' });

const NOTE_LISTS = ['starred', 'struck', 'met', 'read'];
const emptyNotes = () => ({ starred: [], struck: [], met: [], read: [], guide: null, draft: {} });
const DRAFT_SLOTS = ['body', 'pass', 'name', 'how', 'tie'];

/** A short mark of the station a claim was drawn on. A claim cannot be resumed on another. */
export function stationMark(manifest) {
  const text = JSON.stringify([manifest.version, manifest.places, manifest.figures.length, manifest.seconds.map(row => row.reduce((sum, value) => sum + value, 0))]);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(36);
}

/** The seed of the day's claim: the same for everyone on one calendar day (UTC). */
export function dailySeed(date) {
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}
const dayOf = date => date.toISOString().slice(0, 10);

/** The grade a licence record has earned, from the claims on it that held. */
export function gradeOf(licence) {
  const held = licence.closed.filter(entry => entry.held).length;
  const grade = held >= 20 ? 'Senior Examiner' : held >= 10 ? 'Examiner, First Class' : held >= 4 ? 'Examiner, Second Class' : held >= 1 ? 'Examiner, Third Class' : 'Provisional Examiner';
  return { grade, held, closed: licence.closed.length };
}

const parse = text => { try { return text ? JSON.parse(text) : null; } catch { return null; } };

/**
 * `storage` is `{read(key), write(key, value), remove(key)}` over strings (src/app/storage.js);
 * `clock()` returns the present Date.
 */
export function createSession({ manifest, storage, clock = () => new Date() }) {
  const mark = stationMark(manifest), listeners = new Set();
  let made = null, state = null, notes = emptyNotes(), daily = null;

  function readLicence() {
    const stored = parse(storage.read(LICENCE_KEY));
    return stored && stored.v === SESSION_VERSION && Array.isArray(stored.closed) ? stored : { v: SESSION_VERSION, closed: [] };
  }
  let licence = readLicence();

  function persist() {
    if (!made) { storage.remove(SAVE_KEY); return; }
    storage.write(SAVE_KEY, JSON.stringify({ v: SESSION_VERSION, station: mark, title: made.title, daily, notes, save: save(made, state) }));
  }
  const emit = events => { for (const listener of listeners) listener(events); };

  /** What is stored of an open claim, without generating it: `{title, level, seed, daily}` or null. */
  function peek() {
    const stored = parse(storage.read(SAVE_KEY));
    if (!stored || stored.v !== SESSION_VERSION || stored.station !== mark || !stored.save || stored.save.v !== CASE_VERSION) return null;
    return { title: stored.title, level: stored.save.level, seed: stored.save.seed, daily: stored.daily || null };
  }

  /** Drops a stored claim that no longer fits this station or generator. True if there was one. */
  function dropStale() {
    if (storage.read(SAVE_KEY) === null || peek()) return false;
    storage.remove(SAVE_KEY);
    return true;
  }

  /** Takes up the stored claim again. False, and nothing stored, if there is none that still fits. */
  function resume() {
    const stored = parse(storage.read(SAVE_KEY));
    if (!stored) return false;
    try {
      if (stored.v !== SESSION_VERSION || stored.station !== mark) throw new Error('The stored claim was drawn on another station.');
      const loaded = load(stored.save, manifest);
      made = loaded.made; state = loaded.state; daily = stored.daily || null;
      notes = emptyNotes();
      const ids = new Set([...made.items.map(item => item.id), ...made.cards.map(card => card.id), ...made.bodies, ...made.staff]);
      for (const list of NOTE_LISTS) if (Array.isArray(stored.notes?.[list])) notes[list] = stored.notes[list].filter(id => ids.has(id));
      notes.guide = typeof stored.notes?.guide === 'string' ? stored.notes.guide : null;
      for (const slot of DRAFT_SLOTS) if (ids.has(stored.notes?.draft?.[slot])) notes.draft[slot] = stored.notes.draft[slot];
    } catch {
      made = state = null; notes = emptyNotes(); daily = null;
      storage.remove(SAVE_KEY);
      return false;
    }
    // A claim whose last filing was stored but never entered on the licence is entered now.
    if (state.status !== 'open') record();
    emit([{ type: 'opened', resumed: true }]);
    return true;
  }

  /** Opens a new claim, setting aside any that is open. `daily: true` takes the day's seed at the contested level. */
  function start({ seed, level = 'standard', frame = null, daily: today = false } = {}) {
    const date = clock();
    const options = { level: today ? 'standard' : level };
    if (frame) options.frame = frame;
    const chosen = today ? dailySeed(date) : seed;
    if (!Number.isSafeInteger(chosen) || chosen < 0) throw new Error('A claim needs a whole number for a seed.');
    made = generateCase(chosen, manifest, options);
    state = initialState(made);
    notes = emptyNotes();
    daily = today ? dayOf(date) : null;
    // The docket is read when it is handed over.
    notes.read = made.items.filter(item => item.brief).map(item => item.id);
    persist();
    emit([{ type: 'opened', resumed: false }]);
    return made;
  }

  /** Enters a closed claim on the licence, once. */
  function record() {
    if (!made || state.status === 'open') return;
    if (licence.closed.some(entry => entry.seed === made.seed && entry.level === made.level && entry.frame === (made.options.frame || null) && entry.ref === made.ref)) return;
    licence = { v: SESSION_VERSION, closed: [...licence.closed, {
      ref: made.ref, title: made.title, seed: made.seed, level: made.level, frame: made.options.frame || null, kind: made.frame,
      held: state.status === 'held', filings: state.filings.length, records: state.found.length, of: made.items.length, daily, at: dayOf(clock()),
    }] };
    storage.write(LICENCE_KEY, JSON.stringify(licence));
  }

  /** One action of the case's own reducer. Returns its events; a rejected action changes nothing. */
  function dispatch(action) {
    if (!made) return [{ type: 'rejected', reason: 'No claim is open.' }];
    const result = reduce(made, state, action);
    if (result.state !== state) {
      state = result.state;
      // What the player was just shown is read.
      for (const event of result.events) if (event.type === 'found' && !notes.read.includes(event.item)) notes.read.push(event.item);
      if (state.status !== 'open') record();
      persist();
    }
    emit(result.events);
    return result.events;
  }

  /** Adds an id to one of the note lists, or takes it out: 'starred', 'struck', 'met' or 'read'. */
  function note(list, id, on = true) {
    if (!made || !NOTE_LISTS.includes(list)) return false;
    const has = notes[list].includes(id);
    if (has === Boolean(on)) return false;
    notes = { ...notes, [list]: on ? [...notes[list], id] : notes[list].filter(other => other !== id) };
    persist();
    emit([{ type: 'noted', list, id, on: Boolean(on) }]);
    return true;
  }

  /** The place the player has asked to be guided to, or null. */
  function guide(placeId) {
    if (!made) return;
    notes = { ...notes, guide: placeId || null };
    persist();
    emit([{ type: 'guide', place: notes.guide }]);
  }

  /** Sets one slot of the Finding being drafted (a card id, or null to empty it). Nothing is filed. */
  function draft(slot, cardId) {
    if (!made || !DRAFT_SLOTS.includes(slot)) return;
    const next = { ...notes.draft };
    if (cardId) next[slot] = cardId; else delete next[slot];
    notes = { ...notes, draft: next };
    persist();
    emit([{ type: 'drafted', slot, card: cardId || null }]);
  }

  /** Puts the open claim away. It stays stored unless `discard` is true, or it is already closed. */
  function setAside({ discard = false } = {}) {
    if (!made) return;
    if (discard || state.status !== 'open') storage.remove(SAVE_KEY);
    made = state = null; notes = emptyNotes(); daily = null;
    emit([{ type: 'closed' }]);
  }

  return {
    get made() { return made; },
    get state() { return state; },
    get notes() { return notes; },
    get daily() { return daily; },
    get open() { return Boolean(made); },
    get filingsLeft() { return made ? FILINGS_ALLOWED - state.filings.length : 0; },
    get licence() { return licence; },
    /** Whether the day's claim is already on the licence, held or not. */
    dailyDone() { const day = dayOf(clock()); return licence.closed.some(entry => entry.daily === day); },
    peek, dropStale, resume, start, dispatch, note, guide, draft, setAside,
    /** `listener(events)` hears everything that happens. Returns a function that removes it. */
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}
