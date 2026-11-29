import './style.css';
import * as THREE from 'three';
import { createStation } from './world.js';
import { createDistricts } from './districts.js';
import { createFirstPersonControls } from './controls.js';
import { createAmbientAudio } from './audio.js';
import { createAtmosphere } from './atmosphere.js';
import { createFurnishings } from './furnishings.js';
import { createPopulation } from './population.js';
import { createCommerce } from './commerce.js';
import { createStationLife } from './station-life.js';
import { createImportedModels, prefetchImportedModels } from './imported-models.js';
import { createLighting } from './lighting.js';
import { createGlow } from './glow.js';
import { createRenderGovernor } from './render-governor.js';
import { createNavigation, sectorAt } from './navigation.js';
import { createStationPlan } from './station-plan.js';
import { createPublicLifts } from './public-lifts.js';
import {createEscalators} from './escalators.js';
import { CONCOURSE_LEVELS, PUBLIC_LIFT_SHAFTS, concourseLevelAt } from './concourse-levels.js';
import { createSignage } from './signage.js';
import { createSectorVisibility } from './visibility.js';
import { createShell } from './app/shell.js';
import { createInteractions } from './app/interactions.js';
import { createTerminals } from './app/terminals.js';
import { storage, STORAGE_KEYS } from './app/storage.js';
import { locatePlaces } from './places.js';
import { createExaminerDoor } from './app/examiner-door.js';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#station');
const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isTouch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch-device', isTouch);
$('#motion-setting').checked = prefersReducedMotion.matches;

const sectors = {
  concourse: { name: 'The concourse', description: 'Street-level transfers. A city above.', position: [0, 1.75, 48], yaw: 0 },
  observation: { name: 'Observation gallery', description: 'Take the long ramp toward infinity.', position: [75, 1.75, -20], yaw: -Math.PI / 2 },
  market: { name: 'The exchange', description: 'Follow the cloth roofs. Find something strange.', position: [-62, 1.75, 30], yaw: Math.PI / 2 },
  docks: { name: 'Transit docks', description: 'Clear customs. Find your next world.', position: [0, 1.75, -154], yaw: 0 },
  promenade: {name:'Public promenade',description:'Concourse / Deck 02 trade walks',position:[-24,9.375,48],yaw:.2},
  galleries: {name:'Lantern galleries',description:'Concourse / Deck 03',position:[-24,19.375,-52],yaw:-Math.PI/2},
  express: {name:'Express overlook',description:'Concourse / Deck 04',position:[-27,25.11,-58],yaw:-Math.PI/2},
};
const conversations = [
  {sector: 'concourse', x: 0, z: 36, radius: 29, speaker: 'PASSING TRAVELERS', lines: ['The departure time is local. The delay is universal.', 'I booked the quiet compartment. Apparently that was a suggestion.', 'Same station next orbit? If the contract lets us.']},
  {sector: 'concourse', x: -17.5, z: 42, radius: 18, speaker: 'TEA CARAVAN / TRANSLATED', lines: ['If it remembers rain, it is real tea.', 'One cup for the journey. Another for the person you were before it.']},
  {sector: 'concourse', x: 17.5, z: -76, radius: 19, speaker: 'SPECIMEN BROKER', lines: ['It only glows when it is homesick.', 'The permit says ornamental. Please do not ask what it eats.']},
  {sector: 'market', x: -61, z: 30, radius: 32, speaker: 'A STALLHOLDER', lines: ['Warm food. Clean air. Two things still worth paying for.', 'The blue spice is mild. The label is a separate problem.', 'A fair price in three currencies. An unfair price in all the others.']},
  {sector: 'market', x: -79, z: 35, radius: 14, speaker: 'SALVAGE TECHNICIAN', lines: ['That is a diagnostic chirp. If it starts singing, step back.', 'Rebuilt twice. Loved at least once. Still has the original opinions.']},
  {sector: 'observation', x: 75, z: -20, radius: 32, speaker: 'BY THE GLASS', lines: ['Third ring. There. That is where the dust catches the light.', 'We have crossed six systems. This is the first time they have put their bag down.', 'Keep looking. Nothing this large is ever really still.']},
  {sector: 'docks', x: 0, z: -155, radius: 28, speaker: 'DOCK CREW / LOCAL CHANNEL', lines: ['The little crate is heavier. The large crate is angry.', 'Boarding group seven: please stop rejoining boarding group six.', 'The next ship is somebody’s way home. Treat it accordingly.']},
];

// The shell owns the mode, dialogs, toast and keys; interactions own what E reaches.
const shell = createShell({isTouch});
const {toast, openDialog, closeAllDialogs} = shell;
const interactions = createInteractions({canInteract: () => shell.mode === 'exploring'});
const terminals = createTerminals({openDialog});
for (const terminal of terminals.data) interactions.add(terminal);
// A lantern lift in reach takes priority over anything listed.
interactions.addProvider(position => publicLifts?.getInteraction(position) || null, 1, useLift);

let scene, camera, renderer, lighting, governor, glowLayer, signage, visibility, station, districts, controls, audio, atmosphere, furnishings, population, commerce, stationLife, importedModels, navigation, journeyNavigation, stationPlan, publicLifts, escalators;
let activeSector = '';
let elapsed = 0;
let animationFrame;
let transitTimer;
let reducedMotion = prefersReducedMotion.matches;
const visited = new Set();
// Layers built on the station run once a frame, after the station has moved and before it is drawn.
const frameListeners = new Set();
let locatedPlaces = null;
const colliders = [];
const effectContext = {reducedMotion};
const roomAtmospheres = {
  concourse:{color:new THREE.Color('#1a2a2e'),density:.004},
  observation:{color:new THREE.Color('#14272e'),density:.0028},
  market:{color:new THREE.Color('#302a24'),density:.0065},
  docks:{color:new THREE.Color('#15232d'),density:.0036},
};
let lastDeckLabel='';
let disposed=false;
let lastSceneRender=-Infinity;
let pixelRatioQuery=null;
const compassHeading = $('#compass-heading');
let lastHeading = '';
let chatterEnabled = true;
let nextChatterAt = 0;
let chatterUntil = 0;
let chatterTick = 0;
let chatterSector = '';
let shownConversations = 0;
let audioToggleRequest = 0;
let audioVolume = .55;
let footstepsEnabled = true;
let selectedLift = null;
let lastLiftRide = false;
// Settings remain available when browser storage is unavailable.
const storedVolume = storage.read(STORAGE_KEYS.audioVolume);
if (storedVolume !== null && Number.isFinite(Number(storedVolume))) audioVolume = Math.max(0,Math.min(1,Number(storedVolume)));
footstepsEnabled = storage.read(STORAGE_KEYS.footsteps) !== 'false';
const chatter = $('#station-chatter');
const chatterSpeaker = $('#chatter-speaker');
const chatterLine = $('#chatter-line');

function syncAudioControls() {
  const enabled = audio?.enabled ?? false;
  document.body.classList.toggle('sound-enabled',enabled);
  $('#sound-button').setAttribute('aria-label',enabled ? 'Mute station sound' : 'Enable station sound');
  $('#sound-button').setAttribute('aria-pressed',String(enabled));
  $('#audio-enabled-setting').checked = enabled;
  $('#audio-volume').value = String(Math.round(audioVolume*100));
  $('#audio-volume-value').textContent = `${Math.round(audioVolume*100)}%`;
  $('#footsteps-setting').checked = footstepsEnabled;
}

async function toggleAudio(enabled) {
  if (!audio) return;
  const request = ++audioToggleRequest;
  const started = await audio.setEnabled(enabled);
  if (request !== audioToggleRequest || disposed) return;
  syncAudioControls();
  toast(enabled && !started && !audio.enabled ? 'Sound could not start. Tap the sound control to try again.' : audio.enabled ? 'STATION SOUNDS / On' : 'STATION SOUNDS / Off');
}

function updateConversations(dt) {
  chatterTick += dt;
  if (chatterTick < .25) return;
  chatterTick = 0;
  const now = performance.now() / 1000;
  if (shell.mode !== 'exploring' || !chatterEnabled || interactions.current || $('#toast').classList.contains('visible')) {
    chatter.classList.remove('visible');
    return;
  }
  if (activeSector !== chatterSector) {
    chatterSector = activeSector;
    chatterUntil = 0;
    nextChatterAt = now + 5;
    chatter.classList.remove('visible');
  }
  if (now < chatterUntil) return;
  chatter.classList.remove('visible');
  if (now < nextChatterAt) return;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const spot of conversations) {
    if (spot.sector !== activeSector) continue;
    const distance = (spot.x - camera.position.x) ** 2 + (spot.z - camera.position.z) ** 2;
    if (distance < spot.radius ** 2 && distance < nearestDistance) { nearest = spot; nearestDistance = distance; }
  }
  if (!nearest) return;
  nearest.turn = (nearest.turn ?? -1) + 1;
  chatterSpeaker.textContent = nearest.speaker;
  const line = nearest.lines[nearest.turn % nearest.lines.length];
  chatterLine.textContent = nearest.notice ? line : `“${line}”`;
  chatter.classList.add('visible');
  chatterUntil = now + 6.5;
  nextChatterAt = now + 23;
  shownConversations++;
}

function showError(error) {
  console.error(error);
  $('#loading').hidden = true;
  $('#error').hidden = false;
  $('#enter-button').disabled = true;
}

function canWalk(x, z, feet) {
  if(!navigation?.canWalk(x,z,feet))return false;
  // People are solid to a visitor on foot, though never a trap: a step that
  // moves away from someone is always allowed.
  if(shell.mode==='exploring'&&camera) {
    const fromX=camera.position.x,fromZ=camera.position.z;
    if(population?.obstructs(x,z,feet,fromX,fromZ)||districts?.obstructs(x,z,feet,fromX,fromZ))return false;
  }
  return true;
}

function updateNearbyInteractable() {
  // Nothing is in reach on the title view, in a dialog, in transit, or while a lift is moving.
  interactions.update(shell.mode==='exploring'&&!publicLifts?.riding?camera.position:null);
}

function liftStateChanged() {
  if(!publicLifts||!camera||disposed)return;
  const riding=publicLifts.riding;
  if(lastLiftRide&&!riding&&shell.mode==='exploring')toast(`LANTERN LIFT / ${concourseLevelAt(camera.position.y-1.75).label.toUpperCase()}`);
  lastLiftRide=riding;
  interactions.clear();
  if(shell.ready)updateNearbyInteractable();
}

function cancelPublicRide() {
  selectedLift=null;lastLiftRide=false;
  publicLifts?.cancelRide(controls);
}

function useLift(interaction) {
  if(interaction.action==='call') {
    const result=publicLifts.call(interaction.shaftId,interaction.levelId,{reducedMotion});
    toast(result.message);
    return;
  }
  selectedLift={shaftId:interaction.shaftId,levelId:interaction.levelId};
  $('#lift-title').textContent=PUBLIC_LIFT_SHAFTS.find(shaft=>shaft.id===interaction.shaftId)?.name||'Lantern lift';
  $('#lift-current').textContent=`YOU ARE ON DECK ${String(CONCOURSE_LEVELS.find(level=>level.id===interaction.levelId)?.number||1).padStart(2,'0')}`;
  for(const button of document.querySelectorAll('[data-lift-level]')){
    const current=button.dataset.liftLevel===interaction.levelId;
    button.disabled=current;
    if(current)button.setAttribute('aria-current','location');else button.removeAttribute('aria-current');
  }
  openDialog('#lift-dialog');
}

function resizeViewport() {
  if(disposed||!renderer||!camera)return;
  const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight);
  // The device sets the ceiling; the governor may hold a lower ratio beneath it.
  const ratio=governor.setLimit(Math.min(devicePixelRatio||1,isTouch?1.25:1.6));
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  renderer.setSize(width,height);
  camera.aspect=width/height;
  camera.updateProjectionMatrix();
  governor.reset();
  lastSceneRender=-Infinity;
}

/** The sign typeface must be in before any sign is drawn: a canvas silently falls back. */
async function signTypeReady() {
  if(!document.fonts?.load)return;
  try {
    await Promise.race([
      document.fonts.load('600 48px "Space Grotesk"'),
      new Promise(resolve=>setTimeout(resolve,1500)),
    ]);
  } catch { /* The local fallback face still gives readable signs. */ }
}

/** Last resort once the lowest resolution still misses the frame budget. */
function relieveLighting() {
  if(disposed||!lighting)return;
  lighting.setDetail(false);
  effectContext.shadows=lighting.detail;
}

function watchPixelRatio() {
  pixelRatioQuery?.removeEventListener('change',handlePixelRatioChange);
  if(disposed)return;
  pixelRatioQuery=matchMedia(`(resolution: ${devicePixelRatio||1}dppx)`);
  pixelRatioQuery.addEventListener('change',handlePixelRatioChange);
}

function handlePixelRatioChange() {resizeViewport();watchPixelRatio();}

function updateSector(announce = true) {
  const {x, z} = camera.position;
  const id = sectorAt(x,z);
  if (id === activeSector) return;
  activeSector = id;
  effectContext.sector = id;
  const sector = sectors[id];
  $('#zone-name').textContent = sector.name;
  $('#zone-description').textContent = sector.description;
  $('#map-current').textContent = `YOU ARE IN ${sector.name.toUpperCase()}`;
  if (!visited.has(id)) {
    visited.add(id);
    $('#discovered-count').textContent = String(visited.size).padStart(2, '0');
    $(`[data-sector="${id}"]`).classList.add('visited');
    if (announce && visited.size > 1) toast(`SECTOR DISCOVERED / ${sector.name.toUpperCase()}`);
    if (visited.size === 4) setTimeout(() => toast('ALL FOUR SECTORS EXPLORED / Take the long way back.'), 4500);
  }
}

/** Enters the station from the title view: at the concourse, or at `at` = `{position: [x, eyeY, z], yaw}`. */
function beginExploring(at = null) {
  if (!shell.ready) return;
  clearTimeout(transitTimer);
  $('#transition').classList.remove('active');
  closeAllDialogs(false);
  shell.setMode('exploring');
  cancelPublicRide();
  document.body.classList.add('exploring');
  $('#arrival').hidden = true;
  $('#exploration').hidden = false;
  if (at?.position) controls.teleport(at.position, at.yaw || 0);
  else controls.teleport(sectors.concourse.position, 0);
  controls.requestLock();
  updateSector(false);
  updateNearbyInteractable();
  if (!isTouch) toast('WASD to move · Shift to move faster · E to inspect and read');
}

function returnToArrival() {
  clearTimeout(transitTimer);
  $('#transition').classList.remove('active');
  shell.setMode('arrival');
  cancelPublicRide();
  effectContext.sector='concourse';
  closeAllDialogs(false);
  shell.releaseMouse();
  $('#exploration').hidden = true;
  $('#arrival').hidden = false;
  document.body.classList.remove('exploring');
  updateNearbyInteractable();
  chatter.classList.remove('visible');
}

async function init() {
  // Reversed depth: where the browser stores depth as floats (Apple GPUs), layers millimetres apart stop
  // flickering at the far end of the hall. Without EXT_clip_control, or with fixed-point depth, nothing changes.
  renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance', reversedDepthBuffer: true});
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#17272d');
  scene.fog = new THREE.FogExp2('#1a2a2e', .004);
  camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, .1, 2000);
  governor = createRenderGovernor({limit:Math.min(devicePixelRatio||1,isTouch?1.25:1.6),onRatio:resizeViewport,onRelief:relieveLighting});
  window.addEventListener('resize',resizeViewport);
  resizeViewport();
  watchPixelRatio();
  effectContext.camera = camera;
  // Touch hardware starts without the shadow map and probes; contact shadows stand in.
  lighting = createLighting({scene, renderer, detail:!isTouch});
  effectContext.shadows = lighting.detail;
  // Model downloads and the sign typeface overlap the wait, then the build.
  const modelFiles = prefetchImportedModels();
  await signTypeReady();
  if(disposed)return;

  const glow = createGlow();
  // One sheet letters every sign: the builders add to it, then it is drawn once.
  signage = createSignage({maxSize: renderer.capabilities.maxTextureSize});
  station = createStation({glow, signage});
  districts = createDistricts({glow, signage});
  publicLifts=createPublicLifts({onStateChange:liftStateChanged});
  escalators=createEscalators();
  colliders.push(...publicLifts.colliders,...escalators.colliders);
  const districtSurfaces=districts.layouts.flatMap(layout=>layout.surfaces.map(surface=>({...surface,sector:layout.id})));
  navigation = createNavigation({surfaces:[...station.surfaces,...publicLifts.surfaces,...escalators.surfaces,...districtSurfaces],colliders});
  journeyNavigation=createNavigation({surfaces:[...(station.journeySurfaces||station.surfaces),...districtSurfaces],colliders});
  for (const layout of districts.layouts) {
    if(layout.spawn)Object.assign(sectors[layout.id],layout.spawn);
    if(layout.terminal)Object.assign(terminals.data[layout.id==='market'?2:layout.id==='docks'?3:1],layout.terminal);
  }
  importedModels = await createImportedModels({renderer, camera, floorHeight:navigation.heightAt, prefetched:modelFiles});
  if(disposed){importedModels.dispose();return;}
  furnishings = createFurnishings({importedTrees: importedModels.loaded.tree, glow});
  atmosphere = createAtmosphere({renderer, camera, reducedMotion});
  commerce = createCommerce({importedTree: importedModels.loaded.tree, importedPot: importedModels.loaded.pot, glow});
  stationLife = createStationLife();
  glowLayer = glow.build();
  for (const event of stationLife.events) {
    const divider = event.caption.indexOf(' / ');
    conversations.push({
      x: event.x, z: event.z, radius: event.radius, notice: true,
      sector: sectorAt(event.x,event.z),
      speaker: event.caption.slice(0, divider), lines: [event.caption.slice(divider + 3)],
    });
  }
  scene.add(station.group, districts.group, furnishings.group, atmosphere.group, commerce.group, stationLife.group, importedModels.group, publicLifts.group, escalators.group, glowLayer.group);
  colliders.push(...station.colliders, ...districts.colliders, ...furnishings.colliders, ...commerce.colliders, ...stationLife.colliders, ...importedModels.colliders);
  const tradeNotices = {
    'Night Market Tea': 'Six mismatched cups wait beside a pressure-sealed kettle. The handwritten price is crossed out in three different scripts. The seller appears to accept stories as a fourth currency.',
    'Quiet Spore': 'The luminous tips lean toward passing footsteps. A careful line of tiny airlocks separates the cultures. The handwritten notice reads: responsibility transfers with the lid.',
    'Borrowed Parts': 'A service unit waits patiently beside its own spare arm. Someone has polished its casing around a much older scratch. The technician has left that scratch alone.',
    'Orbital Orchard': 'Each suspended pod contains a different season. The caretaker turns the whole garden a few degrees every station morning, following a sun that is not here.',
  };
  // Traders and landmarks are read in the terminal dialog, like the terminals themselves.
  for (const entry of commerce.vignettes) interactions.add({
    id: `trader-${entry.name.toLowerCase().replaceAll(' ','-')}`,
    x: entry.x, z: entry.z, y:navigation.heightAt(entry.x,entry.z), radius: 4.8,
    code: 'PSF / INDEPENDENT TRADE', title: entry.name, hint: `Inspect ${entry.name}`,
    text: [entry.text, tradeNotices[entry.name]].filter(Boolean),
    use: terminals.read,
  });
  for(const landmark of [...station.landmarks,...districts.layouts.flatMap(layout=>layout.landmarks||[])])interactions.add({
    ...landmark,y:landmark.y??navigation.heightAt(landmark.x,landmark.z),radius:landmark.radius||4,
    code:landmark.code||'PSF / LOCAL DIRECTORY',hint:landmark.hint||`Explore ${landmark.title}`,
    text:Array.isArray(landmark.text)?landmark.text:[landmark.text],
    use:terminals.read,
  });
  terminals.build({scene, navigation, signage, colliders, importedComputer: importedModels.loaded.computer});
  signage.build();
  scene.add(signage.group);
  population = createPopulation({districtLayouts:districts.layouts,promenadeRoutes:station.routes,navigation:journeyNavigation});
  scene.add(population.group);
  stationPlan=createStationPlan(navigation,{shops:station.shops});
  audio = createAmbientAudio({volume:audioVolume,footstepsEnabled,onStateChange:syncAudioControls});
  syncAudioControls();
  controls = createFirstPersonControls(camera, canvas, {
    canWalk,
    heightAt:navigation.heightAt,
    // For scripted checks: the located places, where a figure is, and a way to stand the visitor somewhere.
    get located() { return world.places; },
    locate(id) { const out = {}; return world.locate(id, out) ? out : null; },
    moveTo(position, yaw) { return visit.moveTo(position, yaw); },
    transportAt:escalators.transportAt,
    onLockChange: shell.handleLockChange,
    onInteract: interactions.interact,
  });
  shell.attachControls(controls);

  // Shadows and reflections are settled before the first frame. Shaders link
  // off the main thread first, so the probe capture and the opening frames do
  // not stall on them.
  lighting.configureShadows();
  lighting.reserveEnvironment();
  await renderer.compileAsync(scene, camera);
  await lighting.compileForCapture(camera);
  if(disposed)return;
  lighting.captureProbes();
  // Only now are the hall's contents given their own layer: the probes had to see them.
  visibility = createSectorVisibility({scene, camera, layouts: districts.layouts});
  visibility.classify();
  resizeViewport();
  let previousTime = performance.now();
  let frameCount = 0;

  function animate() {
    animationFrame = requestAnimationFrame(animate);
    const now = performance.now();
    const interval = now - previousTime;
    const dt = Math.min(interval / 1000, .05);
    previousTime = now;
    if (document.hidden) { governor.reset(); return; }
    elapsed += dt;
    publicLifts.update(dt,{camera,controls,mode:shell.mode,reducedMotion});
    escalators.update(dt,{camera,controls,mode:shell.mode,reducedMotion});
    if (shell.mode === 'arrival') {
      const drift = reducedMotion ? 0 : Math.sin(elapsed * .075);
      camera.position.set(12.5 + drift * .65, 10.5 + drift * .2, 66);
      camera.lookAt(-3, 10, -58);
    } else {
      controls.update(dt, elapsed);
      if (shell.mode === 'exploring') {
        updateSector();
        updateNearbyInteractable();
        if (frameCount % 8 === 0) {
          const level=concourseLevelAt(camera.position.y-1.75);
          const deck=publicLifts.riding?'LANTERN LIFT / LOOK AROUND':controls.passiveTransport?`ESCALATOR / TO DECK ${camera.position.x<0?'02':'01'}`:activeSector==='concourse'?`DECK ${String(level.number).padStart(2,'0')} / ${level.short}`:activeSector==='observation'&&camera.position.x>64?'PANORAMIC TERRACE':activeSector==='market'?'EXCHANGE STREETS':activeSector==='docks'?'BOARDING PIERS':'DECK 01 / PUBLIC DECK';
          if(deck!==lastDeckLabel){$('#deck-name').textContent=`PORT SUFFERANCE / ${deck}`;lastDeckLabel=deck;}
          const heading = ((-THREE.MathUtils.radToDeg(controls.yaw) % 360) + 360) % 360;
          const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
          if (cardinal !== lastHeading) { compassHeading.textContent = cardinal; lastHeading = cardinal; }
        }
      }
    }
    // The eye is placed: decide whether any opening to the concourse is in view.
    effectContext.concourseSeen = visibility.update();
    // One fascia sits directly behind the arrival copy; it belongs to the walk-through.
    for(const sign of station.titleCardHidden||[])sign.visible=shell.mode!=='arrival';
    station.update?.(dt, elapsed, effectContext);
    districts.update?.(dt, elapsed, effectContext);
    population.update(dt, elapsed, effectContext);
    commerce.update(dt, elapsed, effectContext);
    stationLife.update(dt, elapsed, effectContext);
    importedModels.update(dt, elapsed, effectContext);
    atmosphere.update(dt, elapsed, effectContext);
    updateConversations(dt);
    effectContext.mode = publicLifts.riding||(controls.passiveTransport&&!controls.moving)?'riding':shell.mode;
    effectContext.yaw = shell.mode === 'arrival' ? camera.rotation.y : controls.yaw;
    effectContext.serviceTime = stationLife.serviceTime;
    audio.update(camera.position, elapsed, effectContext);
    const room=roomAtmospheres[shell.mode==='arrival'?'concourse':activeSector]||roomAtmospheres.concourse;
    const blend=1-Math.exp(-dt*1.8);
    scene.fog.color.lerp(room.color,blend);
    scene.fog.density+=(room.density-scene.fog.density)*blend;
    lighting.update(dt,shell.mode==='arrival'?'concourse':activeSector||'concourse',effectContext.concourseSeen);
    glowLayer.update(scene.fog.density);
    terminals.update(elapsed, camera, reducedMotion);
    for (const listener of frameListeners) listener(dt, elapsed);
    // Keep station activity advancing while menus use a cheaper background.
    if(shell.mode==='paused'&&now-lastSceneRender<1000/15)return;
    lastSceneRender=now;
    renderer.info.reset();
    renderer.render(scene,camera);
    // Menus render at a deliberate 15 Hz, which says nothing about the hardware.
    if(shell.mode==='paused')governor.reset();else governor.sample(interval);
    frameCount++;
    if (frameCount === 3) {
      shell.markReady();
      $('#enter-button').disabled = false;
      $('#claim-button').disabled = false;
      $('#enter-label').textContent = 'ENTER THE STATION';
      $('#loading').classList.add('done');
      setTimeout(() => { $('#loading').hidden = true; }, 750);
      if (importedModels.stats.errors.length) toast('Some station details could not load. Reload to try again.');
    }
  }
  animate();

  // A small read-only bridge makes local smoke tests and future development easy.
  window.stationExperience = {
    get state() { return {ready: shell.ready, mode: shell.mode, sector: activeSector, visited: [...visited], position: camera.position.toArray(), yaw: controls.yaw, floorHeight:navigation.heightAt(camera.position.x,camera.position.z,camera.position.y-1.75), drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, points: renderer.info.render.points, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, resolution:{pixelRatio:renderer.getPixelRatio(),width:canvas.width,height:canvas.height}, quality:{...governor.stats,lighting:lighting.stats,glow:glowLayer.stats,signage:signage.stats,visibility:visibility.stats}, atmosphere: atmosphere.stats, furnishings: furnishings.stats, population: population.stats, commerce: commerce.stats, stationLife: stationLife.stats, importedModels: importedModels.stats, architecture:districts.layouts.map(({id,stats})=>({id,...stats})), concourse:station.stats, conversations: shownConversations, sound: audio.enabled, audio:audio.stats}; },
    get places() { return interactions.list().map(item => ({name: item.title || item.code, x: item.x, z: item.z, radius: item.radius || 3.8})); },
    get npcBehavior() { return {population:population.behaviorSnapshot ?? [], commuters:districts.behaviorSnapshot ?? []}; },
    get lifts() { return publicLifts.snapshot; },
    get publicLiftStats() { return publicLifts.stats; },
    get escalators() { return escalators.stats; },
    get movement() { return {moving:controls.moving,passiveTransport:controls.passiveTransport,liftRide:controls.riding,floorHeight:controls.floorHeight}; },
    get concourseLevels() { return CONCOURSE_LEVELS.map(level=>({...level})); },
    get promenade() { return {stats:structuredClone(station.promenadeStats),shops:station.shops.map(({id,name,type,side,z,width})=>({id,name,type,side,x:side*26.1,y:CONCOURSE_LEVELS[1].height,z,width}))}; },
    canWalk,
    heightAt:navigation.heightAt,
    // For scripted checks: the located places, where a figure is, and a way to stand the visitor somewhere.
    get located() { return world.places; },
    locate(id) { const out = {}; return world.locate(id, out) ? out : null; },
    moveTo(position, yaw) { return visit.moveTo(position, yaw); },
    get floors(){return navigation.surfaces.map(s=>({...s}));},
  };
}

$('#enter-button').addEventListener('click', () => beginExploring());
$('#home').addEventListener('click', (event) => { event.preventDefault(); if (shell.ready) returnToArrival(); });
$('#return-button').addEventListener('click', returnToArrival);
// The map is redrawn around the visitor each time it opens.
shell.registerDialog('#map-dialog', {beforeOpen: () => stationPlan?.update(camera.position,activeSector)});

document.querySelectorAll('[data-sector]').forEach(button => button.addEventListener('click', () => {
  const id = button.dataset.sector;
  const sector = sectors[id];
  closeAllDialogs(false);
  shell.setMode('transit');
  updateNearbyInteractable();
  $('#transition').classList.add('active');
  clearTimeout(transitTimer);
  transitTimer = setTimeout(() => {
    cancelPublicRide();
    controls.teleport(sector.position, sector.yaw);
    shell.setMode('exploring');
    controls.setActive(true);
    updateSector();
    updateNearbyInteractable();
    $('#transition').classList.remove('active');
    toast(`STATION TRANSIT / ${sector.name.toUpperCase()}`);
  }, reducedMotion ? 20 : 380);
}));

document.querySelectorAll('[data-lift-level]').forEach(button=>button.addEventListener('click',()=>{
  if(!selectedLift||!publicLifts)return;
  const shaftId=selectedLift.shaftId,levelId=button.dataset.liftLevel;
  closeAllDialogs();
  const result=publicLifts.startRide(shaftId,levelId,controls,{reducedMotion});
  selectedLift=null;
  if(result.ok&&reducedMotion){$('#transition').classList.add('active');clearTimeout(transitTimer);transitTimer=setTimeout(()=>$('#transition').classList.remove('active'),180);}
  lastLiftRide=publicLifts.riding;
  updateNearbyInteractable();
  toast(result.message);
  if(!isTouch)controls.requestLock();
}));

$('#sound-button').addEventListener('click', () => toggleAudio(!audio?.enabled));
$('#audio-enabled-setting').addEventListener('change', event => toggleAudio(event.target.checked));
$('#audio-volume').addEventListener('input', event => {
  audioVolume = Number(event.target.value)/100;
  audio?.setVolume(audioVolume);
  syncAudioControls();
  storage.write(STORAGE_KEYS.audioVolume,audioVolume); // On refusal the setting stays in memory.
});
$('#footsteps-setting').addEventListener('change', event => {
  footstepsEnabled = event.target.checked;
  audio?.setFootstepsEnabled(footstepsEnabled);
  storage.write(STORAGE_KEYS.footsteps,footstepsEnabled); // On refusal the setting stays in memory.
});
$('#fullscreen-button').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { toast('Fullscreen is unavailable in this browser. Try opening in a new tab.'); }
});
document.addEventListener('fullscreenchange', () => {
  $('#fullscreen-button').setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
});
$('#motion-setting').addEventListener('change', (event) => {
  reducedMotion = event.target.checked;
  effectContext.reducedMotion = reducedMotion;
  controls?.setReducedMotion?.(reducedMotion);
});
$('#chatter-setting').addEventListener('change', (event) => {
  chatterEnabled = event.target.checked;
  if (!chatterEnabled) chatter.classList.remove('visible');
});
window.addEventListener('pageshow',event=>{if(event.persisted){resizeViewport();watchPixelRatio();}});
window.addEventListener('pagehide', event => {
  // Cached history entries retain this live scene and its animation callback.
  if(event.persisted||disposed)return;
  disposed=true;
  cancelAnimationFrame(animationFrame);
  window.removeEventListener('resize',resizeViewport);
  pixelRatioQuery?.removeEventListener('change',handlePixelRatioChange);
  shell.dispose();
  clearTimeout(transitTimer);
  publicLifts?.cancelRide(controls);
  publicLifts?.dispose();
  escalators?.dispose();
  stationPlan?.dispose?.();
  controls?.dispose();
  audio?.dispose();
  atmosphere?.dispose();
  furnishings?.dispose();
  population?.dispose();
  commerce?.dispose();
  stationLife?.dispose();
  importedModels?.dispose();
  districts?.dispose();
  station?.dispose();
  terminals.dispose();
  signage?.dispose();
  glowLayer?.dispose();
  lighting?.dispose();
  renderer?.dispose();
});

// Seams for a layer built on the station, such as a game. Nothing here changes what the
// station does by itself.
export { shell, interactions, terminals, storage };
/** Who stands where and what they wear. Its lists are empty until the station is built: await `built`. */
export const world = {
  /** Promenade and Deck 01 shopkeepers: `{id, side, x, y, z, height, pose, wardrobe}`, `id` being the shop's. */
  get keepers() { return station?.keepers ?? []; },
  /** Exchange stallkeepers: `{id, stall, index, x, y, z, yaw, height, wardrobe}`. */
  get stallkeepers() { return districts?.layouts.find(layout => layout.id === 'market')?.stallkeepers ?? []; },
  /** `{id, wardrobe}` for each human resident, by the ids of the behaviour snapshot. */
  get residents() { return population?.wardrobes ?? []; },
  /** `{id, wardrobe}` for each concourse commuter. */
  get commuters() { return districts?.commuterWardrobes ?? []; },
  /**
   * Every named place, by the ids of the station manifest, with where it is and where a visitor
   * stands to read it: `{id, name, kind, sector, deck, x, y, z, stand: {x, y, z, yaw}}`. See src/places.js.
   */
  get places() {
    if (!locatedPlaces && station && districts && navigation) locatedPlaces = locatePlaces({navigation, station, districts});
    return locatedPlaces ?? [];
  },
  /**
   * Writes where a figure is now into `out` as `{x, y, z, yaw, height}`: `y` is the floor under
   * them and `height` their crown above it. Ids are the manifest's: `resident-N`, `commuter-N`
   * and `keeper-<place id>`. Returns false for a figure the station does not have.
   */
  locate(id, out) {
    if (id.startsWith('resident-')) return population?.locate(id, out) ?? false;
    if (id.startsWith('commuter-')) return districts?.locateCommuter(id, out) ?? false;
    if (!id.startsWith('keeper-')) return false;
    const place = id.slice(7);
    const keeper = world.keepers.find(other => other.id === place) || world.stallkeepers.find(other => other.id === place);
    if (!keeper) return false;
    out.x = keeper.x; out.y = keeper.y; out.z = keeper.z; out.height = keeper.height;
    out.yaw = keeper.yaw ?? (keeper.side < 0 ? Math.PI / 2 : -Math.PI / 2);
    return true;
  },
  /** Takes a walking figure (a resident or a commuter) out of today's crowd, or puts them back. */
  setHidden(id, hidden) {
    if (id.startsWith('resident-')) return population?.setHidden(id, hidden) ?? false;
    if (id.startsWith('commuter-')) return districts?.setCommuterHidden(id, hidden) ?? false;
    return false;
  },
  /**
   * Writes where a walking figure will be `seconds` from now into `out` as `{x, y, z}`, if
   * nobody delays them. A figure who does not walk is where they are.
   */
  locateAhead(id, seconds, out) {
    if (id.startsWith('resident-')) return population?.locateAhead(id, seconds, out) ?? false;
    if (id.startsWith('commuter-')) return districts?.locateCommuterAhead(id, seconds, out) ?? false;
    return world.locate(id, out);
  },
  /** The visitor stands and waits: every walking figure's day moves on by `seconds` at once. */
  wait(seconds) {
    if (!(seconds > 0)) return;
    population?.advance(seconds);
    districts?.advanceCommuters(seconds);
  },
  /** `listener(dt, elapsed)` runs once a frame, after the station has moved and before it is drawn. Returns a function that removes it. */
  onFrame(listener) { frameListeners.add(listener); return () => frameListeners.delete(listener); },
  get scene() { return scene; },
  get camera() { return camera; },
  get controls() { return controls; },
  get navigation() { return navigation; },
  get audio() { return audio; },
  get reducedMotion() { return reducedMotion; },
  get sector() { return activeSector; },
  sectorName(id) { return sectors[id]?.name ?? ''; },
};
/** Entering and moving about, for a layer that has a reason to place the visitor. */
export const visit = {
  begin: beginExploring,
  /** Stands the visitor at `position` = `[x, eyeY, z]` facing `yaw`. Not during a lift ride or on the title view. */
  moveTo(position, yaw = 0) {
    if (!controls || shell.mode === 'arrival' || publicLifts?.riding) return false;
    controls.teleport(position, yaw);
    updateSector(false);
    updateNearbyInteractable();
    return true;
  },
};
/** Settles when the station is built: with `world`, or with null if it could not be opened. */
export const built = init().then(() => world, error => { showError(error); return null; });
// The one door into the Examiner's game. Nothing of the game loads unless a visitor opens it.
createExaminerDoor({shell, interactions, storage, world, visit, built});
