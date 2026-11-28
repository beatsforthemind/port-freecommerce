/**
 * The little the game draws in the station: a ring on the deck where records wait, a column
 * of light at the place the Examiner asked to be guided to, and a mark over each party they
 * have spoken with. Three draws, no textures, no lights, and nothing uploaded on a frame in
 * which nothing moved.
 */
import * as THREE from 'three';

const MAX_RINGS = 32, MAX_MARKS = 8;

export function createLayer({ scene }) {
  const group = new THREE.Group();
  group.name = 'Examiner / leads and marks';
  // Single-sided: a see-through surface drawn on both sides is submitted twice.
  const flat = { transparent: true, depthWrite: false, fog: false, toneMapped: false };
  const ringMaterial = new THREE.MeshBasicMaterial({ ...flat, color: '#f0b57c', opacity: .8 });
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(.66, .8, 48).rotateX(-Math.PI / 2), ringMaterial, MAX_RINGS);
  const beamMaterial = new THREE.MeshBasicMaterial({ ...flat, color: '#f6cf96', opacity: .42, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.1, .3, 1, 16, 1, true).translate(0, .5, 0), beamMaterial);
  const markMaterial = new THREE.MeshBasicMaterial({ color: '#f6cf96', fog: false, toneMapped: false });
  const marks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.085, 0).scale(1, 1.5, 1), markMaterial, MAX_MARKS);
  for (const mesh of [rings, marks]) { mesh.count = 0; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
  rings.visible = marks.visible = beam.visible = false; beam.frustumCulled = false;
  group.add(rings, beam, marks);
  scene.add(group);
  const transform = new THREE.Object3D();
  let ringKey = '', spin = 0;

  return {
    group,
    /** Rings at these points on the deck: `[{x, y, z}]`. Uploaded only when the list changes. */
    setRings(points) {
      const key = points.map(point => `${point.x},${point.y},${point.z}`).join(';');
      if (key === ringKey) return;
      ringKey = key;
      rings.count = Math.min(points.length, MAX_RINGS);
      // An empty batch is not submitted at all.
      rings.visible = rings.count > 0;
      for (let i = 0; i < rings.count; i++) {
        // Four centimetres proud of the deck: nothing else owns that plane.
        transform.position.set(points[i].x, points[i].y + .04, points[i].z); transform.rotation.set(0, 0, 0); transform.scale.setScalar(1); transform.updateMatrix();
        rings.setMatrixAt(i, transform.matrix);
      }
      rings.instanceMatrix.needsUpdate = true;
    },
    /** A column of light at a point, or none. */
    setBeam(point) {
      beam.visible = Boolean(point);
      if (point) { beam.position.set(point.x, point.y, point.z); beam.scale.set(1, 11, 1); }
    },
    /** How many marks are in use this frame; place each with `mark`. */
    beginMarks(elapsedStep, still) { marks.count = 0; if (!still) spin += elapsedStep * .9; },
    mark(x, y, z) {
      if (marks.count >= MAX_MARKS) return;
      transform.position.set(x, y, z); transform.rotation.set(0, spin, 0); transform.scale.setScalar(1); transform.updateMatrix();
      marks.setMatrixAt(marks.count++, transform.matrix);
    },
    endMarks() { marks.visible = marks.count > 0; if (marks.count) marks.instanceMatrix.needsUpdate = true; },
    clear() { ringKey = ''; rings.count = 0; marks.count = 0; rings.visible = marks.visible = beam.visible = false; },
    stats: Object.freeze({ drawCalls: 3, textures: 0, lights: 0 }),
    dispose() {
      group.removeFromParent();
      for (const mesh of [rings, beam, marks]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      rings.dispose(); marks.dispose();
    },
  };
}
