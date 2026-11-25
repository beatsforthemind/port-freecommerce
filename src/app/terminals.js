import * as THREE from 'three';
import { box, panelMaterial, glowMaterial } from '../kit.js';
import { sectorAt } from '../navigation.js';

/** The four public information terminals, one to a sector, as written. */
export const TERMINAL_NOTICES = [
  { id: 'terminal-concourse', x: -10, z: 18, code: 'PSF—001 / PUBLIC ARRIVALS', title: 'Welcome to the in-between.', text: [
    'Port Sufferance recognizes all valid transit credentials and no particular allegiance. Please keep your belongings, your contracts, and your opinions close.',
    'The <strong>Exchange</strong> winds west of the concourse. The <strong>Observation Gallery</strong> rises east toward the rings. Departures branch into three boarding piers at the far end. Long amber ramps near Arrivals lead to the <strong>Deck 02 public promenade</strong>. Three <strong>escalator pairs</strong> connect Decks 01 and 02 at Arrivals, Interchange, and Departures: west goes up, east goes down. The <strong>lantern lifts</strong> beside the northern rest bays serve all four concourse decks, including the Lantern Galleries and Express Overlook.',
    'Station notice: the security feed is functioning normally. It has always been functioning normally.',
  ] },
  { id: 'terminal-observation', x: 89, z: -20, code: 'PSF—029 / ORBITAL OBSERVATION', title: 'Everything keeps moving.', text: [
    'The gas giant below is designated <strong>Pelagos</strong> by local navigators. Its upper cloud bands travel faster than most commercial freighters. You are currently watching a storm larger than a continent.',
    'The gallery is a quiet zone. Recording, thinking, and doing absolutely nothing are permitted. For once, none of these activities carries a fee.',
    'An automated cleaning drone would like you to know that the glass has just been cleaned.',
  ] },
  { id: 'terminal-market', x: -72, z: 30, code: 'PSF—103 / COMMERCIAL DIRECTORY', title: 'Anything, for a price.', text: [
    '<strong>Salt + Static</strong> — preserved delicacies from places you have never been. <strong>Second Orbit</strong> — pre-owned equipment with a convincingly blank history.',
    '<strong>Hot Noodles</strong> — open throughout all recognized station cycles. No questions. Actual noodles. The stall owner considers both facts equally important.',
    'All transactions are final unless you know someone. Management cannot confirm whether you know someone.',
  ] },
  { id: 'terminal-docks', x: 5, z: -164, code: 'PSF—407 / TRANSIT AUTHORITY', title: 'There is always another ship.', text: [
    '<strong>Dock 07 · Long-haul transport</strong><br>Status: cargo transfer in progress. Passenger boarding will begin when cargo transfer ends. Cargo transfer will end when it is finished.',
    '<strong>Gate 06</strong> branches west for the orbital shuttle. <strong>Gate 07</strong> continues ahead to the liner. <strong>Gate 08</strong> branches east for the freight tender. Passenger routing ends at the sealed locks.',
    'Please do not follow unaccompanied service units into maintenance corridors. The service units have their own problems.',
    'Your next destination can wait a little longer. Take the long way back.',
  ] },
];

/**
 * The terminals as things in the station: where they stand, their housings and floating
 * markers, and the dialog that any notice is read in. `openDialog` is the shell's.
 */
export function createTerminals({openDialog}) {
  const $ = (selector) => document.querySelector(selector);
  const screens = [];
  const groups = [];

  /** Shows a notice, `{code, title, text}` with `text` a list of paragraphs of trusted markup, in the terminal dialog. */
  function read(notice) {
    $('#terminal-code').textContent = notice.code;
    $('#terminal-title').textContent = notice.title;
    $('#terminal-body').innerHTML = notice.text.map(p => `<p>${p}</p>`).join('');
    openDialog('#terminal-dialog');
  }

  // Live copies: a district may move its terminal, and each learns its floor when built.
  const data = TERMINAL_NOTICES.map(notice => ({...notice, use: read}));

  function build({scene, navigation, signage, colliders, importedComputer = false}) {
    const base = panelMaterial({color: '#5b6861', metalness: .5});
    const dark = panelMaterial({color: '#1b2b2e'});
    const glow = glowMaterial('#d9b27d');
    for (const [index, terminal] of data.entries()) {
      const group = new THREE.Group();
      terminal.y = navigation.heightAt(terminal.x,terminal.z);
      group.position.set(terminal.x, terminal.y, terminal.z);
      if (terminal.x > 32) group.rotation.y = -Math.PI / 2;
      if (terminal.x < -32) group.rotation.y = Math.PI / 2;
      const usesImportedComputer = importedComputer && index < 2;
      if (!usesImportedComputer) {
        box(group, base, 0, .55, 0, 1.15, 1.1, .8);
        box(group, dark, 0, 1.4, 0, 1.65, 1.1, .32);
        // The lamp bar overhangs the housing: at the same width their ends shared a plane.
        box(group, glow, 0, 1.95, .05, 1.7, .04, .35);
        // The screen is a fixed sign, read at arm's length; the terminal only turns it.
        const turn = group.rotation.y;
        // It stands 3 cm proud of the housing: at 1 cm the two fought from the far end of the hall.
        signage.add('STATION / INFO', {x: terminal.x + Math.sin(turn) * .19, y: terminal.y + 1.43, z: terminal.z + Math.cos(turn) * .19, width: 1.43, height: .61, yaw: turn,
          scale: 55, density: 360, color: '#d0d8b7', background: '#263e3d', layer: sectorAt(terminal.x, terminal.z)});
      }
      const marker = signage.sprite('+', {width: .5, height: .5, density: 256, color: '#e7b37e'});
      marker.position.set(0, 2.8, 0);
      group.add(marker);
      screens.push(marker);
      marker.userData.inverseParent = group.quaternion.clone().invert();
      scene.add(group);
      groups.push(group);
      if (!usesImportedComputer) colliders.push({minX: terminal.x - .7, maxX: terminal.x + .7, minZ: terminal.z - .6, maxZ: terminal.z + .6,minY:terminal.y,maxY:terminal.y+2.1});
    }
  }

  /** The markers bob, unless motion is reduced, and always face the eye. */
  function update(elapsed, camera, reducedMotion) {
    screens.forEach((marker, i) => {
      if (!reducedMotion) marker.position.y = 2.8 + Math.sin(elapsed * 1.5 + i) * .1;
      marker.quaternion.copy(marker.userData.inverseParent).multiply(camera.quaternion);
    });
  }

  function dispose() {
    const geometries=new Set(),materials=new Set(),textures=new Set();
    // Markers are lettered on the shared sheet, which the signage releases.
    for(const marker of screens)marker.removeFromParent();
    for(const group of groups){
      group.traverse(node=>{if(!node.isMesh)return;geometries.add(node.geometry);for(const material of Array.isArray(node.material)?node.material:[node.material]){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});
      group.removeFromParent();
    }
    geometries.forEach(resource=>resource.dispose());
    materials.forEach(resource=>resource.dispose());
    textures.forEach(resource=>resource.dispose());
    groups.length=screens.length=0;
  }

  return {data, read, build, update, dispose};
}
