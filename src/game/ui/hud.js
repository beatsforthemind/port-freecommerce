/**
 * What the Examiner sees while walking: the claim in hand with a way into the casebook,
 * what the figure in front of them is wearing, and a bearing to the place they asked to be
 * guided to. Text is only written when it changes.
 */
import { h } from './dom.js';

export function createHud({ isTouch, onCasebook, onStopGuide }) {
  const host = document.querySelector('#exploration');
  const claimWords = h('span.xr-hud-ref', {}), count = h('small.xr-hud-count', { hidden: true });
  const claim = h('button.xr-hud-claim', { type: 'button', 'aria-label': 'Open the casebook', onclick: onCasebook },
    h('span.keycap', {}, 'C'), h('span.xr-hud-words', {}, h('span.xr-hud-label', {}, 'CASEBOOK'), claimWords), count);
  const aimWords = h('span.xr-aim-words', {}), aimTag = h('span.xr-aim-tag', {});
  const aim = h('div.xr-aim', { hidden: true, 'aria-live': 'off' }, aimTag, aimWords);
  const arrow = h('i.xr-way-arrow', { 'aria-hidden': 'true' }), wayWords = h('span.xr-way-words', {});
  const way = h('button.xr-way', { type: 'button', hidden: true, title: 'Stop guiding', 'aria-label': 'Stop guiding', onclick: onStopGuide }, arrow, wayWords);
  const touchBook = h('button.xr-touch-book', { type: 'button', hidden: true, 'aria-label': 'Open the casebook', onclick: onCasebook }, 'C');
  // Shown while the Examiner stands where a reader can be watched.
  const watch = h('div.xr-watch', { hidden: true, role: 'status' });
  // What a watched reader has just printed, or failed to. It stays up long enough to be read.
  const printHead = h('b', {}), printWords = h('span', {});
  const print = h('div.xr-print', { hidden: true, role: 'status' }, printHead, printWords);
  const root = h('div.xr-hud', { hidden: true }, claim, aim, way, watch, print, touchBook);
  host.append(root);
  // The station goes dark for a moment while the Examiner waits.
  const veilWords = h('p', {}), veil = h('div.xr-veil', { 'aria-live': 'polite' }, veilWords);
  document.body.append(veil);
  // The station's own controls guide gains one line once the game has been opened.
  const guide = document.querySelector('#help-dialog .controls-list');
  const guideRow = guide ? h('p', {}, h('span', {}, 'Casebook, with a claim open'), h('b', {}, 'C')) : null;
  if (guideRow) guide.append(guideRow);
  let lastAim = '', lastWay = '', lastTurn = null, lastRef = '', lastCount = -1, lastWatch = '', printTimer = 0;

  return {
    /** Shows or hides the whole layer: it is there only while a claim is open. */
    show(on) { root.hidden = !on; if (!on) { print.hidden = true; root.classList.remove('xr-printing'); } touchBook.hidden = !(on && isTouch); document.body.classList.toggle('examining', Boolean(on)); },
    setClaim(ref, unseen) {
      if (ref !== lastRef) { claimWords.textContent = ref; lastRef = ref; }
      if (unseen !== lastCount) { count.hidden = !unseen; count.textContent = unseen ? `+${unseen}` : ''; lastCount = unseen; }
    },
    /** `words` is what the figure in view wears, `tag` a line above it; null clears. */
    setAim(words, tag = '') {
      const key = words ? `${tag}|${words}` : '';
      if (key === lastAim) return;
      lastAim = key;
      aim.hidden = !words;
      aimWords.textContent = words || '';
      aimTag.textContent = tag;
      aimTag.hidden = !tag;
    },
    /** `words` names the place and how far; `turn` is the bearing in radians, clockwise from straight ahead. */
    setWay(words, turn = 0) {
      if (words !== lastWay) { lastWay = words; way.hidden = !words; wayWords.textContent = words || ''; }
      if (words) {
        const degrees = Math.round(turn * 180 / Math.PI / 5) * 5;
        if (degrees !== lastTurn) { lastTurn = degrees; arrow.style.transform = `rotate(${degrees}deg)`; }
      }
    },
    /** A line while a reader is being watched, or null. */
    setWatch(words) {
      if ((words || '') === lastWatch) return;
      lastWatch = words || '';
      watch.hidden = !words;
      watch.textContent = lastWatch;
    },
    /** Shows what the reader printed for ten seconds: a heading and the record's words. */
    showPrint(head, words) {
      printHead.textContent = head;
      printWords.textContent = words;
      print.hidden = false;
      root.classList.add('xr-printing');
      clearTimeout(printTimer);
      printTimer = setTimeout(() => { print.hidden = true; root.classList.remove('xr-printing'); }, 10000);
    },
    /**
     * Darkens the station, runs `during` while nothing can be seen, and lightens it again.
     * Resolves when the station is back in view.
     */
    async veil(words, during) {
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      veilWords.textContent = words;
      veil.classList.add('xr-veil-on');
      await pause(420);
      try { during(); } finally {
        await pause(520);
        veil.classList.remove('xr-veil-on');
      }
    },
    dispose() { clearTimeout(printTimer); root.remove(); veil.remove(); guideRow?.remove(); document.body.classList.remove('examining'); },
  };
}
