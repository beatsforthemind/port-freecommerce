/**
 * The one door into the Examiner's game. The game is opt-in: a visitor who never opens this
 * door downloads none of it and sees the station as it always was. The door is the second
 * button on the title view, the Contracts & Claims office on Deck 01, or a shared link
 * carrying `?claim=<seed>`.
 */
const SAVE_KEY = 'pfc-claim';
const OFFICE = 'Contracts & Claims';

export function createExaminerDoor({ shell, interactions, storage, world, visit, built }) {
  const button = document.querySelector('#claim-button');
  const label = document.querySelector('#claim-label');
  let loading = null;

  // A link may carry a claim: ?claim=<seed>&level=<easy|standard|hard>, or ?claim=today.
  const params = new URLSearchParams(location.search);
  const linked = params.has('claim') ? { claim: params.get('claim'), level: params.get('level') || 'standard' } : null;

  /** The game, loaded on first use. */
  function load() {
    loading ??= import('../game/index.js')
      .then(module => module.createGame({ shell, interactions, storage, world, visit }))
      .catch(error => { loading = null; console.error(error); shell.toast('CONTRACTS & CLAIMS / The register could not be opened. Try again.'); return null; });
    return loading;
  }

  function storedTitle() {
    try { return JSON.parse(storage.read(SAVE_KEY) || 'null')?.title || null; } catch { return null; }
  }

  function refreshLabel() {
    if (!label) return;
    const title = storedTitle();
    label.textContent = linked ? 'OPEN THE LINKED CLAIM' : title ? `RESUME ${title.split(':')[0].toUpperCase()}` : 'TAKE A CLAIM';
  }
  refreshLabel();

  button?.addEventListener('click', async () => {
    if (!shell.ready) return;
    const office = world.places.find(place => place.name === OFFICE);
    // Arrive standing at the office counter; the desk opens as soon as the register is in.
    visit.begin(office ? { position: [office.stand.x, office.stand.y + 1.75, office.stand.z], yaw: office.stand.yaw } : null);
    const game = await load();
    game?.openDesk({ linked, arriving: true });
  });

  built.then(ready => {
    if (!ready) return;
    const office = world.places.find(place => place.name === OFFICE);
    const entry = office && interactions.get(office.id);
    if (!entry) return;
    // The office keeps its place in the directory; using it now opens the claims desk.
    entry.hint = 'Contracts & Claims: ask about claims';
    entry.use = async () => { const game = await load(); game?.openDesk({ linked: null }); };
  });

  return { load, refreshLabel };
}
