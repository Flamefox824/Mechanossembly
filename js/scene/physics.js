// Tiny rigid-body helper for payloads: carried, released, falls under gravity,
// bounces a little and slides to a stop on the ground, or floats on water.
// Units: mm, seconds. Gravity is 9810 mm/s².
import * as THREE from 'three';

const GRAVITY = 9810;

export class Payload {
  constructor(mesh, { halfHeight, groundY = 0, restitution = 0.25, friction = 6, water = null, density = 1 } = {}) {
    this.mesh = mesh;
    this.half = halfHeight;
    this.groundY = groundY;
    this.restitution = restitution;
    this.friction = friction;      // 1/s decay of sliding speed
    this.water = water;            // { level, drag } for floating
    this.density = density;        // g/cm³, < 1 floats
    this.vel = new THREE.Vector3();
    this.holder = null;            // Object3D it is attached to
    this.offset = new THREE.Vector3();
    this.resting = true;
    this._tmp = new THREE.Vector3();
    this._prev = new THREE.Vector3();
  }

  // Attach to an object (e.g. the gripper), keeping the current world position.
  grab(holder) {
    this.holder = holder;
    holder.updateWorldMatrix(true, false);
    this.offset.copy(this.mesh.position);
    holder.worldToLocal(this.offset);
    this.vel.set(0, 0, 0);
    this.resting = false;
  }

  // Let go. Keeps the velocity it was carried with, so it can swing or be thrown.
  release(carryVelocity) {
    this.holder = null;
    if (carryVelocity) this.vel.copy(carryVelocity);
    this.resting = false;
  }

  placeAt(x, z, y) {
    this.holder = null;
    this.mesh.position.set(x, y ?? this.groundY + this.half, z);
    this.vel.set(0, 0, 0);
    this.resting = y == null;
  }

  step(dt) {
    const p = this.mesh.position;
    this._prev.copy(p);
    if (this.holder) {
      this.holder.updateWorldMatrix(true, false);
      p.copy(this.offset);
      this.holder.localToWorld(p);
      if (dt > 0) this.vel.copy(p).sub(this._prev).divideScalar(dt);
      return;
    }
    if (this.resting) return;
    this.vel.y -= GRAVITY * dt;
    if (this.water && p.y - this.half < this.water.level) {
      // buoyancy: submerged fraction pushes up, water drag slows it
      const sub = Math.min(1, (this.water.level - (p.y - this.half)) / (2 * this.half));
      this.vel.y += GRAVITY * (sub / this.density) * dt;
      this.vel.multiplyScalar(Math.max(0, 1 - this.water.drag * dt));
    }
    p.addScaledVector(this.vel, dt);
    const floor = this.groundY + this.half;
    if (p.y < floor) {
      p.y = floor;
      if (this.vel.y < 0) this.vel.y = -this.vel.y * this.restitution;
      if (Math.abs(this.vel.y) < 120) this.vel.y = 0;
      const k = Math.max(0, 1 - this.friction * dt);
      this.vel.x *= k; this.vel.z *= k;
      if (this.vel.lengthSq() < 25) { this.vel.set(0, 0, 0); this.resting = true; }
    }
  }
}
