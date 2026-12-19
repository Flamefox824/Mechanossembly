// Generic 3D viewer shared by every template: camera, lights, picking, step-by-step
// assembly display, exploded view, stress colouring, reach envelope and balance overlay.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STATUS_COLORS = { pass: '#22a861', warn: '#f0a020', fail: '#e5484d' };
const NEUTRAL = new THREE.Color('#9aa3ad');

export class Viewer {
  constructor(el) {
    this.el = el;
    this.model = null;
    this.step = null;
    this.statusView = false;
    this.partStatus = {};
    this.highlight = null;
    this.explode = 0;
    this.explodeTarget = 0;
    this.onPick = null;
    this.onFrame = null;

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 2, 30000);
    this.camera.position.set(520, 380, 520);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 140, 0);
    this.controls.maxPolarAngle = Math.PI * 0.495;

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a96a3', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 2.2);
    sun.position.set(350, 700, 250);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -600, right: 600, top: 600, bottom: -600, near: 10, far: 2500 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.grid = new THREE.GridHelper(2000, 40, '#7d8a99', '#7d8a99');
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.22;
    this.scene.add(this.grid);

    // Overlays
    this.reachGroup = new THREE.Group();
    this.reachGroup.visible = false;
    this.scene.add(this.reachGroup);
    this.comGroup = new THREE.Group();
    this.comGroup.visible = false;
    this.comBall = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 14), new THREE.MeshBasicMaterial({ color: STATUS_COLORS.pass, depthTest: false }));
    this.comBall.renderOrder = 10;
    this.comLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: '#333', dashSize: 6, gapSize: 4, depthTest: false }));
    this.comLine.renderOrder = 10;
    this.comDot = new THREE.Mesh(new THREE.CircleGeometry(6, 20), new THREE.MeshBasicMaterial({ color: STATUS_COLORS.pass }));
    this.comDot.rotation.x = -Math.PI / 2;
    this.footprint = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 72), new THREE.MeshBasicMaterial({ color: '#1a73e8', side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
    this.footprint.rotation.x = -Math.PI / 2;
    this.footprint.position.y = 0.6;
    this.comGroup.add(this.comBall, this.comLine, this.comDot, this.footprint);
    this.scene.add(this.comGroup);

    // Picking
    this.raycaster = new THREE.Raycaster();
    let down = null;
    r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    r.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      this._pick(e);
    });

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(el);
    this.resize();
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this._tick());
  }

  setTheme(dark) {
    this.scene.background = new THREE.Color(dark ? '#0e1c2e' : '#eef5fb');
    this.grid.material.opacity = dark ? 0.16 : 0.22;
    this.comLine.material.color.set(dark ? '#e8eef5' : '#26323f');
  }

  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setModel(model, { keepCamera = true } = {}) {
    if (this.model) {
      this.scene.remove(this.model.root);
      this.model.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    }
    this.model = model;
    for (const m of model.meshes) m.userData.baseColor = m.material.color.clone();
    this.scene.add(model.root);
    model.setExplode(this.explode);
    this._buildReach();
    this.footprint.scale.set(model.baseRadius, model.baseRadius, 1);
    this.applyAppearance();
    if (!keepCamera) this.fit();
  }

  fit() {
    if (!this.model) return;
    const saved = this.explode;
    this.model.setExplode(0);
    const box = new THREE.Box3();
    this.model.root.updateMatrixWorld(true);
    for (const m of this.model.meshes) box.expandByObject(m);
    this.model.setExplode(saved);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const dist = Math.max(size.x, size.y, size.z) * 1.9 + 120;
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(new THREE.Vector3(0.95, 0.62, 1.05).normalize().multiplyScalar(dist));
    this.controls.update();
  }

  setStep(step) { this.step = step; this.applyAppearance(); }
  setStatusView(on, partStatus) { this.statusView = on; if (partStatus) this.partStatus = partStatus; this.applyAppearance(); }
  setPartStatus(partStatus) { this.partStatus = partStatus; if (this.statusView) this.applyAppearance(); }
  setHighlight(ids) { this.highlight = ids ? new Set([].concat(ids)) : null; this.applyAppearance(); }
  setExplode(e) { this.explodeTarget = e; }
  setReach(on) { this.reachGroup.visible = on; }
  setCom(on) { this.comGroup.visible = on; }

  applyAppearance() {
    if (!this.model) return;
    for (const m of this.model.meshes) {
      const { partId, step } = m.userData;
      m.visible = this.step == null || step == null || step <= this.step;
      if (this.statusView) {
        const s = this.partStatus[partId];
        m.material.color.set(s ? STATUS_COLORS[s] : NEUTRAL);
      } else {
        m.material.color.copy(m.userData.baseColor);
      }
      let em = null;
      if (this.highlight && this.highlight.has(partId)) em = '#3d8bff';
      else if (this.step != null && step === this.step) em = '#ff7a1a';
      if (m.material.emissive) {
        m.material.emissive.set(em || '#000000');
        m.material.emissiveIntensity = em ? 0.55 : 0;
      }
    }
  }

  _buildReach() {
    this.reachGroup.clear();
    const env = this.model.envelope;
    if (!env) return;
    const geo = new THREE.SphereGeometry(env.radius, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#4fb3e8', transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
    const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#4fb3e8', wireframe: true, transparent: true, opacity: 0.22 }));
    fill.position.copy(env.center);
    wire.position.copy(env.center);
    this.reachGroup.add(fill, wire);
  }

  _updateCom() {
    if (!this.model || !this.comGroup.visible) return;
    const p = new THREE.Vector3(), sum = new THREE.Vector3();
    let total = 0;
    for (const o of this.model.massPoints) {
      const m = o.userData.mass;
      if (!m) continue;
      o.getWorldPosition(p);
      sum.addScaledVector(p, m);
      total += m;
    }
    if (!total) return;
    sum.divideScalar(total);
    this.comBall.position.copy(sum);
    const flat = new THREE.Vector3(sum.x, 0.8, sum.z);
    this.comDot.position.copy(flat);
    this.comLine.geometry.setFromPoints([sum, flat]);
    this.comLine.computeLineDistances();
    const r = Math.hypot(sum.x, sum.z) / this.model.baseRadius;
    const c = r <= 0.6 ? STATUS_COLORS.pass : r <= 0.9 ? STATUS_COLORS.warn : STATUS_COLORS.fail;
    this.comBall.material.color.set(c);
    this.comDot.material.color.set(c);
    this.comRatio = r;
  }

  _pick(e) {
    if (!this.model || !this.onPick) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const hits = this.raycaster.intersectObjects(this.model.meshes.filter((m) => m.visible), false);
    const hit = hits.find((h) => h.object.userData.partId);
    this.onPick(hit ? hit.object.userData : null, e);
  }

  _tick() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (Math.abs(this.explode - this.explodeTarget) > 0.001) {
      this.explode += (this.explodeTarget - this.explode) * Math.min(1, dt * 8);
      this.model?.setExplode(this.explode);
    }
    this.onFrame?.(dt);
    this.controls.update();
    this._updateCom();
    this.renderer.render(this.scene, this.camera);
  }

  snapshot() { return this.renderer.domElement.toDataURL('image/png'); }
}
