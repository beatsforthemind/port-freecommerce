/**
 * The things a visitor can use with E or the touch button, and which one is in reach.
 *
 * An entry is a plain object: `{id, x, y, z, radius, hint, use}`. `y` is the floor it stands
 * on (0 if absent), `radius` its reach in metres (3.8 if absent), `hint` the words shown
 * beside the key, and `use(entry)` what happens. Entries are kept by reference, so a
 * caller may move one or change its hint afterwards.
 *
 * A provider is asked for an entry each time instead of being listed: `find(position)`
 * returns one or null. Providers with a priority above zero are asked first, highest
 * first, and the first answer wins over every listed entry; the rest are asked only when
 * nothing listed is in reach. The lantern lifts are a provider.
 */
export function createInteractions({canInteract = () => true, fallbackHint = 'Read terminal'} = {}) {
  const $ = (selector) => document.querySelector(selector);
  const hintElement = $('#interaction-hint');
  const touchButton = $('#touch-interact');
  const labelElement = $('#interaction-label');
  // Listed order decides between two entries at exactly the same distance: the earlier wins.
  const entries = [];
  const providers = [];
  let current = null;
  let currentProvider = null;
  let lastLabel = '';

  function present(next, provider) {
    const hint = next?.hint || fallbackHint;
    currentProvider = provider;
    if (current === next && lastLabel === hint) return;
    current = next;
    lastLabel = hint;
    hintElement.hidden = !next;
    touchButton.hidden = !next;
    labelElement.textContent = hint;
    touchButton.setAttribute('aria-label', hint);
  }

  /**
   * Chooses what is in reach of `position` (the eye, 1.75 m above the floor) and shows its
   * hint. Pass null while nothing may be used: on the title view, in a dialog, in a lift.
   */
  function update(position) {
    let next = null, provider = null;
    if (position) {
      for (let i = 0; i < providers.length && providers[i].priority > 0 && !next; i++) {
        next = providers[i].find(position) || null;
        if (next) provider = providers[i];
      }
      if (!next) {
        let nearest = Infinity;
        for (const entry of entries) {
          const distance = (entry.x - position.x) ** 2 + (entry.z - position.z) ** 2 + ((entry.y || 0) - (position.y - 1.75)) ** 2;
          if (distance < (entry.radius ?? 3.8) ** 2 && distance < nearest) { next = entry; nearest = distance; }
        }
      }
      for (let i = 0; i < providers.length && !next; i++) {
        if (providers[i].priority > 0) continue;
        next = providers[i].find(position) || null;
        if (next) provider = providers[i];
      }
    }
    present(next, provider);
  }

  /** Uses whatever is in reach, if the visitor is free to. */
  function interact() {
    if (!canInteract() || !current) return;
    const use = current.use || currentProvider?.use;
    use?.(current);
  }

  touchButton.addEventListener('click', interact);

  return {
    /** Lists an entry. Returns a function that removes it again. */
    add(entry) {
      entries.push(entry);
      return () => {
        const index = entries.indexOf(entry);
        if (index >= 0) entries.splice(index, 1);
        if (current === entry) present(null, null);
      };
    },
    /**
     * Adds a provider; see the note at the head of this file for `priority`. `use(entry)`
     * serves any entry of this provider that has no `use` of its own. Returns a function
     * that removes it again.
     */
    addProvider(find, priority = 0, use = null) {
      const provider = {find, priority, use};
      providers.push(provider);
      // The sort is stable: equal priorities stay in the order they were added.
      providers.sort((a, b) => b.priority - a.priority);
      return () => {
        const index = providers.indexOf(provider);
        if (index >= 0) providers.splice(index, 1);
        if (currentProvider === provider) present(null, null);
      };
    },
    update,
    interact,
    /** The entry in reach, or null. */
    get current() { return current; },
    /** Forgets what was in reach without touching the page; the next update shows it afresh. */
    clear() { current = null; currentProvider = null; },
    /** The listed entries, in order. Providers' entries are not included. */
    list() { return entries.slice(); },
    get(id) { return entries.find(entry => entry.id === id) || null; },
  };
}
