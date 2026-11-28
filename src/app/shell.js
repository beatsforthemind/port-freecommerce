/**
 * The application shell: which mode the visit is in, the modal dialogs, the toast line and
 * the keyboard shortcuts. It knows the page, not the station; `main.js` hands it the
 * first-person controls once they exist.
 *
 * Modes: `arrival` (the title view), `exploring`, `paused` (a dialog is open) and
 * `transit` (the short fade between sectors).
 */
export function createShell({isTouch = false} = {}) {
  const $ = (selector) => document.querySelector(selector);
  let mode = 'arrival';
  let ready = false;
  let controls = null;
  let toastTimer;
  // An unlock the shell asked for must not be mistaken for the visitor pressing Escape.
  let intentionalUnlock = false;
  const modeListeners = new Set();
  const keyHandlers = new Set();
  const wired = new WeakSet();
  const beforeOpen = new WeakMap();
  const openListeners = new WeakMap();

  const element = (target) => typeof target === 'string' ? $(target) : target;

  function setMode(next) {
    if (next === mode) return;
    const previous = mode;
    mode = next;
    for (const listener of modeListeners) listener(next, previous);
  }

  function toast(message) {
    $('#toast').textContent = message;
    $('#toast').classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4000);
  }

  function releaseMouse() {
    intentionalUnlock = true;
    controls.setActive(false);
    setTimeout(() => { intentionalUnlock = false; }, 150);
  }

  function closeAllDialogs(resumeAfter = true) {
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    if (resumeAfter && mode !== 'arrival') {
      setMode('exploring');
      controls.setActive(true);
    }
  }

  /** Opens a dialog (a selector or the element) as the one modal. Returns whether it opened. */
  function openDialog(target) {
    if (mode === 'arrival' || mode === 'transit' || !ready) return false;
    const dialog = element(target);
    setMode('paused');
    releaseMouse();
    closeAllDialogs(false);
    beforeOpen.get(dialog)?.();
    for (const listener of openListeners.get(dialog) || []) listener(dialog);
    dialog.showModal();
    return true;
  }

  function toggleDialog(target) {
    if (element(target).open) closeAllDialogs();
    else openDialog(target);
  }

  function resume() {
    if (mode === 'arrival') return;
    closeAllDialogs(false);
    setMode('exploring');
    controls.requestLock();
  }

  /**
   * Gives a dialog the standard ways out: any `[data-close]` control inside it (now or
   * added later), Escape, and a click on the backdrop. The dialogs in the page are wired at
   * load; call this for one created afterwards. `beforeOpen` runs just before it is shown.
   */
  function registerDialog(target, {beforeOpen: prepare} = {}) {
    const dialog = element(target);
    if (prepare) beforeOpen.set(dialog, prepare);
    if (wired.has(dialog)) return dialog;
    wired.add(dialog);
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeAllDialogs(); });
    dialog.addEventListener('click', event => {
      const close = event.target instanceof Element ? event.target.closest('[data-close]') : null;
      if (close && dialog.contains(close)) {
        closeAllDialogs();
        if (!isTouch) controls.requestLock();
      }
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeAllDialogs();
      }
    });
    return dialog;
  }

  $('#resume-button').addEventListener('click', resume);
  $('#map-button').addEventListener('click', () => openDialog('#map-dialog'));
  $('#help-button').addEventListener('click', () => openDialog('#help-dialog'));
  $('#pause-button').addEventListener('click', () => openDialog('#pause-dialog'));
  document.querySelectorAll('dialog').forEach(dialog => registerDialog(dialog));

  document.addEventListener('keydown', (event) => {
    if (!ready || mode === 'arrival' || mode === 'transit' || event.repeat || event.metaKey || event.ctrlKey || /INPUT|TEXTAREA/.test(event.target.tagName)) return;
    if (event.code === 'KeyM') {
      event.preventDefault();
      toggleDialog('#map-dialog');
    }
    if (event.key === '?' || event.code === 'KeyH') {
      event.preventDefault();
      toggleDialog('#help-dialog');
    }
    if (event.code === 'Escape' && mode === 'exploring' && !controls.locked) {
      event.preventDefault();
      openDialog('#pause-dialog');
    }
    for (const handler of keyHandlers) handler(event);
  });

  return {
    get mode() { return mode; },
    setMode,
    /** `listener(next, previous)` runs on every change of mode. Returns a function that removes it. */
    onModeChange(listener) { modeListeners.add(listener); return () => modeListeners.delete(listener); },
    /** True once the station has drawn its first frames and can be entered. */
    get ready() { return ready; },
    markReady() { ready = true; },
    attachControls(next) { controls = next; },
    toast,
    openDialog,
    closeAllDialogs,
    toggleDialog,
    registerDialog,
    /**
     * `listener(dialog)` runs each time the dialog is about to be shown, after its own
     * `beforeOpen`. For a layer that adds to a dialog it does not own. Returns a function
     * that removes it.
     */
    onDialogOpen(target, listener) {
      const dialog = element(target);
      if (!openListeners.has(dialog)) openListeners.set(dialog, new Set());
      openListeners.get(dialog).add(listener);
      return () => openListeners.get(dialog)?.delete(listener);
    },
    releaseMouse,
    resume,
    /** For the controls' `onLockChange`: losing the pointer while exploring pauses the visit. */
    handleLockChange(locked) {
      if (!locked && !intentionalUnlock && mode === 'exploring') openDialog('#pause-dialog');
    },
    /**
     * `handler(event)` sees each keydown the shell itself would act on: the station is ready,
     * the visitor is neither on the title view nor in transit, and is not typing or holding
     * a command key. It runs after the shell's own shortcuts. Returns a function that removes it.
     */
    onKey(handler) { keyHandlers.add(handler); return () => keyHandlers.delete(handler); },
    dispose() { clearTimeout(toastTimer); },
  };
}
