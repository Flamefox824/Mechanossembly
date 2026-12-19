// Building blocks shared by template 3D models: materials, tagged meshes,
// mass points for the balance overlay, and exploded-view offsets.
import * as THREE from 'three';
import { MATERIALS } from '../core/index.js';

export function matFor(materialId, extra = {}) {
  const m = MATERIALS[materialId] || MATERIALS.pla;
  return new THREE.MeshStandardMaterial({
    color: m.color,
    metalness: m.metal ? 0.75 : materialId === 'carbon' ? 0.3 : 0.05,
    roughness: m.metal ? 0.32 : 0.62,
    transparent: !!m.clear || !!extra.transparent,
    opacity: extra.opacity ?? (m.clear ? 0.72 : 1),
    ...(extra.side ? { side: extra.side } : {}),
  });
}

export const plainMat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...extra });

export class Builder {
  constructor(analysis, stepOf = () => undefined) {
    this.analysis = analysis;
    this.stepOf = stepOf;
    this.root = new THREE.Group();
    this.meshes = [];
    this.massPoints = [];
    this.explodables = [];
    this.setExplode = (e) => { for (const x of this.explodables) x.obj.position.copy(x.base).addScaledVector(x.dir, e); };
  }
  box(x, y, z, mat) { return new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat); }
  cyl(r, h, mat, seg = 24) { return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); }
  mesh(mesh, partId, name, parent) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { partId, name, step: this.stepOf(partId) };
    this.meshes.push(mesh);
    if (parent) parent.add(mesh);
    return mesh;
  }
  mass(parent, id, x, y, z) {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    o.userData.mass = this.analysis.massById?.[id] || 0;
    parent.add(o);
    this.massPoints.push(o);
    return o;
  }
  explode(obj, dir) {
    this.explodables.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(...dir) });
  }
}
