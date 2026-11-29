/**
 * The claim on the station map: a diamond where records wait, a ring round the place the
 * Examiner asked to be guided to, a cross at the scene, and a dot for each party already
 * spoken with. The map belongs to the station; these marks are drawn into it each time it
 * opens and follow its deck filter. The plan's own units are metres: x east, z south.
 */
import { placeLeads } from '../leads.js';

const NS = 'http://www.w3.org/2000/svg';
const DECKS = ['concourse', 'promenade', 'galleries', 'express'];

export function createMapMarks({ session, shell, field, world }) {
  const dialog = document.querySelector('#map-dialog'), svg = dialog?.querySelector('.station-map svg');
  if (!svg) return { dispose() {} };
  const group = document.createElementNS(NS, 'g');
  group.setAttribute('class', 'xr-map');
  const legend = document.createElementNS(NS, 'text');
  const marks = [];
  const spot = {};

  const add = (name, attributes, deck) => {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    group.append(node);
    marks.push({ node, deck });
    return node;
  };
  const diamond = (x, z, r) => `M${x} ${z - r}L${x + r} ${z}L${x} ${z + r}L${x - r} ${z}Z`;

  /** Marks on a deck of the concourse show with that deck; marks in the side districts always show. */
  function filter() {
    const pressed = dialog.querySelector('[data-map-deck][aria-pressed="true"]')?.dataset.mapDeck || 'all';
    for (const mark of marks) mark.node.style.display = !mark.deck || pressed === 'all' || mark.deck === pressed ? '' : 'none';
  }

  function draw() {
    group.replaceChildren(); marks.length = 0;
    if (!session.open) { group.remove(); return; }
    const made = session.made, state = session.state;
    const deckOf = place => place.sector === 'concourse' ? DECKS[place.deck - 1] : null;
    for (const lead of placeLeads(made, state)) {
      const place = field.place(lead.place);
      if (!place) continue;
      const waiting = lead.ready + lead.look + lead.live, open = waiting > 0;
      add('path', { d: diamond(place.x, place.z, open ? 3.4 : 2.2), fill: open ? '#f0b57c' : 'none', stroke: open ? '#16242a' : '#f0b57c', 'stroke-width': open ? .7 : .8, opacity: open ? 1 : .7 }, deckOf(place))
        .append(Object.assign(document.createElementNS(NS, 'title'), { textContent: `${place.name}: ${open ? `${waiting} waiting` : 'read'}` }));
    }
    const scene = field.place(made.scene);
    if (scene) add('path', { d: `M${scene.x - 3.6} ${scene.z - 3.6}L${scene.x + 3.6} ${scene.z + 3.6}M${scene.x + 3.6} ${scene.z - 3.6}L${scene.x - 3.6} ${scene.z + 3.6}`, stroke: '#f6e2c4', 'stroke-width': 1.1, fill: 'none' }, deckOf(scene));
    const guide = session.notes.guide && field.place(session.notes.guide);
    if (guide) add('circle', { cx: guide.x, cy: guide.z, r: 6, fill: 'none', stroke: '#f6cf96', 'stroke-width': 1.2, 'stroke-dasharray': '2.5 2' }, deckOf(guide));
    for (const figure of session.notes.met) {
      if (figure === made.hide || !world.locate(figure, spot)) continue;
      const sector = field.sectorOf(spot.x, spot.z);
      add('circle', { cx: spot.x, cy: spot.z, r: 2, fill: '#a9c79a', stroke: '#16242a', 'stroke-width': .6 }, sector === 'concourse' ? DECKS[field.deckAt(spot.y) - 1] : null);
    }
    legend.textContent = 'DIAMONDS / RECORDS TO READ    CROSS / THE SCENE    GREEN / PARTIES MET';
    for (const [key, value] of Object.entries({ x: -104, y: 106, fill: '#e9c9a0', 'font-size': 3.6, 'font-family': 'sans-serif', class: 'plan-legend' })) legend.setAttribute(key, value);
    group.append(legend);
    svg.append(group);
    filter();
  }

  const offOpen = shell.onDialogOpen(dialog, draw);
  // The station's own handler runs first and sets which deck is pressed; then these follow it.
  const onFilter = event => { if (event.target instanceof Element && event.target.closest('[data-map-deck]')) filter(); };
  dialog.addEventListener('click', onFilter);
  const offSession = session.on(events => { if (events.some(event => event.type === 'closed')) group.remove(); });

  return { dispose() { offOpen(); offSession(); dialog.removeEventListener('click', onFilter); group.remove(); } };
}
