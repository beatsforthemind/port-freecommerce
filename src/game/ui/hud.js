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
  const root = h('div.xr-hud', { hidden: true }, claim, aim, way, touchBook);
  host.append(root);
  // The station's own controls guide gains one line once the game has been opened.
  const guide = document.querySelector('#help-dialog .controls-list');
  const guideRow = guide ? h('p', {}, h('span', {}, 'Casebook, with a claim open'), h('b', {}, 'C')) : null;
  if (guideRow) guide.append(guideRow);
  let lastAim = '', lastWay = '', lastTurn = null, lastRef = '', lastCount = -1;

  return {
    /** Shows or hides the whole layer: it is there only while a claim is open. */
    show(on) { root.hidden = !on; touchBook.hidden = !(on && isTouch); document.body.classList.toggle('examining', Boolean(on)); },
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
    dispose() { root.remove(); guideRow?.remove(); document.body.classList.remove('examining'); },
  };
}
