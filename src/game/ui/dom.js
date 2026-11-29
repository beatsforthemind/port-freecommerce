/** Small helpers for building the game's interface, and for drawing a record's words. */
import { plain, describeLook } from '../../case/index.js';
import { wears } from '../../case/station.js';
import { kindLabel, layersOf, trustOf } from '../leads.js';

/**
 * `h('button.xr-chip', {type: 'button', onclick}, 'text', node, ...)`. A key starting `on`
 * is a listener, `dataset` an object of data attributes, and false or null children are skipped.
 */
export function h(spec, attrs = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'class') node.className += ` ${value}`;
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const clear = node => { node.replaceChildren(); return node; };

/** The clock time of a minute of the shift. */
export function clockOf(made, minute) {
  const m = ((made.clock + minute) % 1440 + 1440) % 1440;
  return `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** A card's words, as one string. */
export const cardText = (ctx, cardId) => plain(ctx.made, ctx.station, ctx.made.cards.find(card => card.id === cardId).label);

const shortForms = new WeakMap();
/**
 * A short form of a body card: "mauve long coat". Where two parties share a colour and cut,
 * each gains whatever tells them apart ("slate green coverall, a pack"). The full
 * description is the chip's title.
 */
export function bodyShort(ctx, cardId) {
  let forms = shortForms.get(ctx.made);
  if (!forms) {
    const bodies = ctx.made.bodies.map((figure, i) => ({ id: `b${i}`, wardrobe: ctx.station.figure(figure).wardrobe }));
    const extras = [w => w.head, w => w.pack ? 'a pack' : 'no pack', w => w.armband === 'none' ? 'no armband' : `${w.armband} armbands`];
    const words = bodies.map(body => [`${body.wardrobe.colour} ${body.wardrobe.cut}`]);
    for (const extra of extras) {
      const labels = words.map(parts => parts.join(', '));
      bodies.forEach((body, i) => {
        const same = bodies.filter((_other, j) => j !== i && labels[j] === labels[i]);
        if (same.some(other => extra(other.wardrobe) !== extra(body.wardrobe))) words[i].push(extra(body.wardrobe));
      });
    }
    forms = new Map(bodies.map((body, i) => [body.id, words[i].join(', ')]));
    shortForms.set(ctx.made, forms);
  }
  return forms.get(cardId) || cardId;
}

/** The body cards of the parties a partial description fits: every attribute it names is one they wear. */
export function fitting(ctx, look) {
  return ctx.made.bodies.map((figure, i) => wears(ctx.station.figure(figure).wardrobe, look) ? `b${i}` : null).filter(Boolean);
}

/**
 * One identity, method or tie card as a button. `ctx.badgeOf(cardId)` gives the letter of
 * the person the player has assembled it into, `ctx.struck` the cards ruled out, and
 * `ctx.onCard(cardId, button)` is told when it is used.
 */
export function chip(ctx, cardId, { short = false, words = null } = {}) {
  const card = ctx.made.cards.find(other => other.id === cardId);
  if (!card) return document.createTextNode(words || cardId);
  const full = cardText(ctx, cardId);
  const text = words || (short && card.kind === 'body' ? bodyShort(ctx, cardId) : full);
  const badge = ctx.badgeOf?.(cardId);
  const node = h(`button.xr-chip.xr-${card.kind}`, {
    type: 'button', dataset: { card: cardId }, title: full,
    'aria-label': `${card.kind} card: ${full}${badge ? `, person ${badge}` : ''}${ctx.struck?.has(cardId) ? ', ruled out' : ''}`,
    onclick: event => { event.stopPropagation(); ctx.onCard?.(cardId, node); },
  }, text, badge ? h('sup.xr-badge', {}, badge) : null);
  if (ctx.struck?.has(cardId)) node.classList.add('xr-struck');
  if (ctx.selected === cardId) node.classList.add('xr-selected');
  return node;
}

/** A record's words as nodes: places, passes, names and parties become things to press. */
export function segments(ctx, parts) {
  const out = document.createDocumentFragment();
  for (const part of parts) {
    if (typeof part === 'string') out.append(part);
    else if (part.place !== undefined) out.append(h('button.xr-place', { type: 'button', dataset: { place: part.place }, onclick: event => { event.stopPropagation(); ctx.onPlace?.(part.place); } }, ctx.station.place(part.place).name));
    else if (part.time !== undefined) out.append(h('time.xr-time', {}, clockOf(ctx.made, part.time)));
    else if (part.pass !== undefined) out.append(chip(ctx, `p${part.pass}`));
    else if (part.name !== undefined) out.append(chip(ctx, `n${part.name}`));
    else if (part.body !== undefined) out.append(chip(ctx, `b${part.body}`, { words: `${part.cap ? 'Party' : 'the party'} in ${describeLook(ctx.station.figure(ctx.made.bodies[part.body]).wardrobe)}` }));
    else if (part.look !== undefined) {
      // A description is pressed to see which of the listed parties it fits; the small number says how many.
      const words = describeLook(part.look), fits = fitting(ctx, part.look).length;
      out.append(h('button.xr-look', { type: 'button', 'aria-label': `${words}: fits ${fits} of the parties`, onclick: event => { event.stopPropagation(); ctx.onLook?.(part.look); } },
        part.cap ? words.charAt(0).toUpperCase() + words.slice(1) : words, h('sup.xr-fits', {}, String(fits))));
    }
    else if (part.card !== undefined) out.append(chip(ctx, part.card));
  }
  return out;
}

const LAYER_WORDS = { body: 'Body', pass: 'Pass', name: 'Name', scene: 'Scene', docket: 'Docket' };

/** One record as a card: what kind it is, where it came from, its words, and how far to trust it. */
export function recordCard(ctx, item, { fresh = false } = {}) {
  const layers = layersOf(item), trust = trustOf(item, ctx.made);
  const where = item.who && item.src === 'party' ? 'Asked of a party' : item.at ? ctx.station.place(item.at).name : '';
  const starred = ctx.starred?.has(item.id);
  return h(`article.xr-record.xr-layer-${layers[0]}`, { dataset: { item: item.id } },
    h('header.xr-record-head', {},
      h('span.xr-kind', {}, kindLabel(item)),
      layers.map(layer => h(`span.xr-tag.xr-tag-${layer}`, {}, LAYER_WORDS[layer])),
      fresh ? h('span.xr-new', {}, 'New') : null,
      ctx.onStar && !item.brief ? h('button.xr-star', { type: 'button', 'aria-pressed': String(Boolean(starred)), 'aria-label': starred ? 'Unmark this record' : 'Mark this record as key', title: 'Mark as key', onclick: () => ctx.onStar(item.id, !starred) }, starred ? '★' : '☆') : null),
    where ? h('p.xr-where', {}, where) : null,
    h('p.xr-text', {}, segments(ctx, item.text)),
    h(`p.xr-trust.xr-trust-${trust.level}`, {}, trust.words));
}
