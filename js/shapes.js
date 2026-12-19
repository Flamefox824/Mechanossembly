// Shape Studio: a small 3D modelling space for custom parts.
// Add simple shapes, move/rotate/resize them with handles or exact numbers,
// see volume and mass from the material, and export STL for 3D printing.
import { MATERIALS, effectiveMaterial } from './core/index.js';
import { h, numField, selectField } from './ui/dom.js';
import { toast } from './ui/panels.js';

const $ = (id) => document.getElementById(id);
const KEY = 'mechanossembly:shapes';
const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* no storage */ } },
};

export const TYPES = {
  box:      { name: 'Box',      dims: { w: ['Width', 40], h: ['Height', 20], d: ['Depth', 30] } },
  cylinder: { name: 'Cylinder', dims: { r: ['Radius', 15], h: ['Height', 30] } },
  sphere:   { name: 'Sphere',   dims: { r: ['Radius', 15] } },
  cone:     { name: 'Cone',     dims: { r: ['Base radius', 15], h: ['Height', 30] } },
  tube:     { name: 'Tube',     dims: { ro: ['Outer radius', 15], ri: ['Inner radius', 10], h: ['Height', 30] } },
  wedge:    { name: 'Wedge',    dims: { w: ['Width', 40], h: ['Height', 20], d: ['Depth', 20] } },
};

export function volume(s) {
  const d = s.dims, P = Math.PI;
  switch (s.type) {
    case 'box': return d.w * d.h * d.d;
    case 'cylinder': return P * d.r ** 2 * d.h;
    case 'sphere': return 4 / 3 * P * d.r ** 3;
    case 'cone': return P * d.r ** 2 * d.h / 3;
    case 'tube': return P * (d.ro ** 2 - Math.min(d.ri, d.ro - 0.5) ** 2) * d.h;
    case 'wedge': return d.w * d.h * d.d / 2;
    default: return 0;
  }
}
export const massOf = (s) => volume(s) / 1000 * effectiveMaterial(s).density; // grams

const COLORS = ['#e8833a', '#3a8fd6', '#34c38f', '#d6453a', '#9a7fd1', '#f0a020'];
let uid = 0;
function newShape(type, n) {
  const dims = Object.fromEntries(Object.entries(TYPES[type].dims).map(([k, [, v]]) => [k, v]));
  const hgt = dims.h ?? dims.r * 2;
  return {
    id: 'p' + Date.now().toString(36) + (uid++), type, name: `${TYPES[type].name} ${n}`,
    dims, pos: [0, hgt / 2, 0], rot: [0, 0, 0], color: COLORS[n % COLORS.length], material: 'pla', infill: 30,
  };
}
function example() {
  const a = newShape('box', 1); Object.assign(a, { name: 'Base plate', dims: { w: 70, h: 4, d: 40 }, pos: [0, 2, 0], color: '#e8833a' });
  const b = newShape('box', 2); Object.assign(b, { name: 'Upright', dims: { w: 4, h: 40, d: 40 }, pos: [-33, 24, 0], color: '#e8833a' });
  const c = newShape('wedge', 3); Object.assign(c, { name: 'Brace', dims: { w: 20, h: 20, d: 4 }, pos: [-21, 14, 0], color: '#3a8fd6' });
  const d = newShape('cylinder', 4); Object.assign(d, { name: 'Sensor boss', dims: { r: 8, h: 10 }, pos: [20, 9, 0], color: '#34c38f' });
  return { name: 'Sensor mount', shapes: [a, b, c, d] };
}

const state = { doc: store.get() || example(), sel: null, mode: 'translate', snap: true };
const hist = { past: [], future: [] };
let THREE, scene, camera, renderer, orbit, gizmo, meshes = new Map(), raycaster;

function pushHist() { hist.past.push(JSON.stringify(state.doc)); if (hist.past.length > 80) hist.past.shift(); hist.future = []; syncUndo(); }
function syncUndo() { $('s-undo').disabled = !hist.past.length; $('s-redo').disabled = !hist.future.length; }
function commit({ rebuild = true, props = true } = {}) {
  store.set(state.doc);
  if (rebuild) rebuildScene();
  renderList();
  if (props) renderProps();
  renderTotals();
}
const sel = () => state.doc.shapes.find((s) => s.id === state.sel);

// ---------- 3D ----------
function geometryFor(s) {
  const d = s.dims;
  switch (s.type) {
    case 'box': return new THREE.BoxGeometry(d.w, d.h, d.d);
    case 'cylinder': return new THREE.CylinderGeometry(d.r, d.r, d.h, 48);
    case 'sphere': return new THREE.SphereGeometry(d.r, 40, 24);
    case 'cone': return new THREE.ConeGeometry(d.r, d.h, 48);
    case 'tube': {
      const shape = new THREE.Shape().absarc(0, 0, d.ro, 0, Math.PI * 2, false);
      shape.holes.push(new THREE.Path().absarc(0, 0, Math.min(d.ri, d.ro - 0.5), 0, Math.PI * 2, true));
      const g = new THREE.ExtrudeGeometry(shape, { depth: d.h, bevelEnabled: false, curveSegments: 48 });
      g.rotateX(-Math.PI / 2); g.translate(0, -d.h / 2, 0);
      return g;
    }
    case 'wedge': {
      const shape = new THREE.Shape([new THREE.Vector2(-d.w / 2, -d.h / 2), new THREE.Vector2(d.w / 2, -d.h / 2), new THREE.Vector2(-d.w / 2, d.h / 2)]);
      const g = new THREE.ExtrudeGeometry(shape, { depth: d.d, bevelEnabled: false });
      g.translate(0, 0, -d.d / 2);
      return g;
    }
  }
}

function rebuildScene() {
  if (!THREE) return;
  gizmo.detach();
  for (const m of meshes.values()) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  meshes.clear();
  for (const s of state.doc.shapes) {
    const m = new THREE.Mesh(geometryFor(s), new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.55, metalness: MATERIALS[s.material]?.metal ? 0.6 : 0.05 }));
    m.position.set(...s.pos);
    m.rotation.set(...s.rot.map((r) => r * Math.PI / 180));
    m.castShadow = m.receiveShadow = true;
    m.userData.id = s.id;
    scene.add(m);
    meshes.set(s.id, m);
  }
  const m = meshes.get(state.sel);
  if (m) gizmo.attach(m);
}

// Bake a gizmo drag back into the shape's numbers
function readBack(m) {
  const s = state.doc.shapes.find((x) => x.id === m.userData.id);
  if (!s) return;
  const r1 = (v) => Math.round(v * 10) / 10;
  s.pos = m.position.toArray().map(r1);
  s.rot = [m.rotation.x, m.rotation.y, m.rotation.z].map((r) => r1(r * 180 / Math.PI));
  const k = m.scale;
  if (k.x !== 1 || k.y !== 1 || k.z !== 1) {
    const d = s.dims, lim = (v) => Math.max(0.5, Math.min(2000, r1(v)));
    if ('w' in d) d.w = lim(d.w * k.x);
    if ('d' in d) d.d = lim(d.d * k.z);
    if ('h' in d) d.h = lim(d.h * k.y);
    const rk = s.type === 'sphere' ? (k.x + k.y + k.z) / 3 : (k.x + k.z) / 2;
    if ('r' in d) d.r = lim(d.r * rk);
    if ('ro' in d) { d.ro = lim(d.ro * rk); d.ri = Math.min(lim(d.ri * rk), d.ro - 0.5); }
    m.scale.set(1, 1, 1);
  }
}

function select(id) {
  state.sel = id;
  const m = meshes.get(id);
  if (m) gizmo.attach(m); else gizmo?.detach();
  renderList();
  renderProps();
}

function fit() {
  if (!THREE) return;
  const box = new THREE.Box3();
  for (const m of meshes.values()) box.expandByObject(m);
  if (box.isEmpty()) box.set(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 50, 50));
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  const dist = Math.max(sz.x, sz.y, sz.z) * 2.2 + 60;
  orbit.target.copy(c);
  camera.position.copy(c).add(new THREE.Vector3(1, 0.8, 1.1).normalize().multiplyScalar(dist));
  orbit.update();
}

async function init3D() {
  try {
    THREE = await import('three');
    const [{ OrbitControls }, { TransformControls }] = await Promise.all([
      import('three/addons/controls/OrbitControls.js'), import('three/addons/controls/TransformControls.js')]);
    const el = $('studio-view');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 1, 20000);
    scene.add(new THREE.HemisphereLight('#ffffff', '#8a96a3', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 2);
    sun.position.set(200, 400, 150); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300 });
    scene.add(sun);
    const grid = new THREE.GridHelper(400, 80, '#7d8a99', '#7d8a99');
    grid.material.transparent = true; grid.material.opacity = 0.25;
    scene.add(grid);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.ShadowMaterial({ opacity: 0.15 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    scene.add(ground);
    orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.addEventListener('dragging-changed', (e) => {
      orbit.enabled = !e.value;
      if (e.value) pushHist();
      else if (gizmo.object) { readBack(gizmo.object); commit({ rebuild: true }); }
    });
    scene.add(gizmo);
    applySnap();
    raycaster = new THREE.Raycaster();
    let down = null;
    renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || gizmo.dragging) return;
      const r = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = raycaster.intersectObjects([...meshes.values()], false)[0];
      select(hit ? hit.object.userData.id : null);
    });
    const theme = () => {
      const t = document.documentElement.dataset.theme;
      const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      scene.background = new THREE.Color(dark ? '#0e1c2e' : '#eef5fb');
    };
    theme();
    new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const resize = () => { const w = el.clientWidth || 1, hh = el.clientHeight || 1; renderer.setSize(w, hh, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / hh; camera.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(el);
    resize();
    renderer.setAnimationLoop(() => { orbit.update(); renderer.render(scene, camera); });
    rebuildScene();
    fit();
  } catch (err) {
    console.warn('3D unavailable', err);
    $('studio-view').replaceChildren(h('div', { class: 'no3d' }, h('strong', {}, 'The 3D space couldn\'t load'),
      h('span', {}, 'It needs an internet connection and WebGL. You can still edit shapes by number and see their mass.')));
    document.querySelector('.studio-app .toolbar').hidden = true;
  }
}

function applySnap() {
  if (!gizmo) return;
  gizmo.setTranslationSnap(state.snap ? 5 : null);
  gizmo.setRotationSnap(state.snap ? Math.PI / 12 : null);
  gizmo.setScaleSnap(state.snap ? 0.05 : null);
  $('s-snap').setAttribute('aria-pressed', String(state.snap));
}
function setMode(mode) {
  state.mode = mode;
  gizmo?.setMode(mode);
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
}

// ---------- panels ----------
function renderList() {
  const ul = $('shape-list');
  if (!state.doc.shapes.length) { ul.replaceChildren(h('li', { class: 'empty' }, 'No shapes yet. Add one above.')); return; }
  ul.replaceChildren(...state.doc.shapes.map((s) => h('li', {},
    h('button', { type: 'button', 'aria-current': String(s.id === state.sel), onclick: () => select(s.id) },
      h('span', { class: 'swatch', style: `background:${s.color}`, 'aria-hidden': 'true' }),
      h('span', {}, s.name),
      h('span', { class: 'muted small push' }, `${Math.round(massOf(s))} g`)))));
}

function renderProps() {
  const f = $('props');
  const s = sel();
  if (!s) { f.replaceChildren(h('p', { class: 'empty' }, 'Add or click a shape to edit it.')); return; }
  const set = (fn, rebuild = true) => { pushHist(); fn(s); commit({ rebuild, props: false }); };
  const dimFields = Object.entries(TYPES[s.type].dims).map(([k, [label]]) => numField(label, s.dims[k], {
    min: 0.5, max: 2000, step: 0.5, unit: 'mm', onChange: (v) => set((x) => { x.dims[k] = v; if (x.type === 'tube') x.dims.ri = Math.min(x.dims.ri, x.dims.ro - 0.5); }),
  }));
  const vec = (label, key, unit, step) => h('fieldset', { class: 'vec' }, h('legend', {}, label),
    h('div', { class: 'grid3' }, ...['X', 'Y', 'Z'].map((ax, i) => numField(ax, s[key][i], { min: -2000, max: 2000, step, unit, onChange: (v) => set((x) => { x[key][i] = v; }) }))));
  const nameId = 'shape-name';
  const nameInput = h('input', { id: nameId, type: 'text', value: s.name, maxlength: 40, required: true });
  nameInput.addEventListener('change', () => {
    const v = nameInput.value.trim();
    nameInput.setAttribute('aria-invalid', String(!v));
    if (!v) { toast('Give the shape a name.'); return; }
    set((x) => { x.name = v; }, false);
  });
  const color = h('input', { id: 'shape-color', type: 'color', value: s.color });
  color.addEventListener('input', () => { s.color = color.value; meshes.get(s.id)?.material.color.set(color.value); renderList(); store.set(state.doc); });
  color.addEventListener('change', () => { pushHist(); commit({ rebuild: false, props: false }); });
  const m = MATERIALS[s.material];
  f.replaceChildren(
    h('div', { class: 'field' }, h('label', { for: nameId }, 'Name'), nameInput),
    h('p', { class: 'muted small' }, `${TYPES[s.type].name} · ${(volume(s) / 1000).toFixed(1)} cm³ · ${Math.round(massOf(s))} g`),
    h('div', { class: 'grid2' }, ...dimFields),
    vec('Position', 'pos', 'mm', 1),
    vec('Rotation', 'rot', '°', 5),
    h('div', { class: 'grid2' },
      selectField('Material', s.material, Object.entries(MATERIALS).map(([k, v]) => [k, v.name]), (v) => set((x) => { x.material = v; }, true)),
      m?.printed ? numField('Infill', s.infill, { min: 5, max: 100, step: 5, unit: '%', onChange: (v) => set((x) => { x.infill = v; }, false) }) : null,
      h('div', { class: 'field' }, h('label', { for: 'shape-color' }, 'Color'), color)),
    h('div', { class: 'tab-bar' },
      h('button', { class: 'btn ghost sm', type: 'button', onclick: duplicate }, 'Duplicate'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: removeSel }, 'Delete')));
}

function renderTotals() {
  const shapes = state.doc.shapes;
  const vol = shapes.reduce((a, s) => a + volume(s), 0);
  const mass = shapes.reduce((a, s) => a + massOf(s), 0);
  let size = '—';
  if (THREE && meshes.size) {
    const box = new THREE.Box3();
    for (const m of meshes.values()) box.expandByObject(m);
    const v = box.getSize(new THREE.Vector3());
    size = `${Math.round(v.x)} × ${Math.round(v.y)} × ${Math.round(v.z)}`;
  }
  const tiles = [['Shapes', String(shapes.length), 'in this part'], ['Mass', mass >= 1000 ? `${(mass / 1000).toFixed(2)} kg` : `${Math.round(mass)} g`, 'from each material'], ['Volume', `${(vol / 1000).toFixed(1)} cm³`, 'of material'], ['Size', size, 'mm, W × H × D']];
  $('totals').replaceChildren(...tiles.map(([k, v, sm]) => h('div', { class: 'tile' }, h('dt', { class: 'k' }, k), h('dd', { class: 'v' }, v), h('dd', { class: 'sm' }, sm))));
}

// ---------- actions ----------
function add(type) {
  pushHist();
  const s = newShape(type, state.doc.shapes.length + 1);
  s.pos[0] = (state.doc.shapes.length % 4) * 15 - 20;
  state.doc.shapes.push(s);
  state.sel = s.id;
  commit();
  select(s.id);
}
function duplicate() {
  const s = sel();
  if (!s) return;
  pushHist();
  const c = structuredClone(s);
  c.id = 'p' + Date.now().toString(36) + (uid++);
  c.name = s.name + ' copy';
  c.pos = [s.pos[0] + 10, s.pos[1], s.pos[2] + 10];
  state.doc.shapes.push(c);
  state.sel = c.id;
  commit();
  select(c.id);
}
function removeSel() {
  const s = sel();
  if (!s) return;
  pushHist();
  state.doc.shapes = state.doc.shapes.filter((x) => x.id !== s.id);
  state.sel = null;
  commit();
  toast(`Deleted ${s.name}. Undo brings it back.`);
}
function undo() { if (!hist.past.length) return; hist.future.push(JSON.stringify(state.doc)); state.doc = JSON.parse(hist.past.pop()); if (!sel()) state.sel = null; commit(); syncUndo(); }
function redo() { if (!hist.future.length) return; hist.past.push(JSON.stringify(state.doc)); state.doc = JSON.parse(hist.future.pop()); if (!sel()) state.sel = null; commit(); syncUndo(); }

function download(name, data, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
async function exportSTL() {
  if (!THREE || !meshes.size) { toast(meshes.size ? 'The 3D space needs to load before exporting.' : 'Add a shape first.'); return; }
  const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
  const group = new THREE.Group();
  for (const m of meshes.values()) group.add(m.clone());
  group.rotation.x = Math.PI / 2; // three.js is Y-up; slicers expect Z-up
  group.updateMatrixWorld(true);
  const exp = new STLExporter();
  const name = (state.doc.name || 'part').replace(/[^a-z0-9]+/gi, '_');
  if (framed) {
    const text = exp.parse(group, { binary: false });
    navigator.clipboard?.writeText(text).then(() => toast('This preview can\'t download files, so the STL was copied as text. Paste it into a file ending in .stl.'), () => toast('Downloads and copying are blocked here. Open the site directly to export.'));
    return;
  }
  download(name + '.stl', exp.parse(group, { binary: true }), 'model/stl');
  toast('STL exported. Each shape is a separate body: your slicer merges overlapping ones.');
}
function saveDoc() {
  const json = JSON.stringify({ app: 'mechanossembly-shapes', ...state.doc }, null, 2);
  if (framed) { navigator.clipboard?.writeText(json).then(() => toast('Part copied as JSON.'), () => toast('Copy failed.')); return; }
  download((state.doc.name || 'part').replace(/[^a-z0-9]+/gi, '_') + '.json', json, 'application/json');
}
function openDoc(file) {
  file.text().then((t) => {
    const d = JSON.parse(t);
    if (!Array.isArray(d.shapes) || d.shapes.some((s) => !TYPES[s.type])) throw new Error('bad');
    pushHist();
    state.doc = { name: String(d.name || 'Part'), shapes: d.shapes.map((s) => ({ ...newShape(s.type, 1), ...s, material: MATERIALS[s.material] ? s.material : 'pla' })) };
    state.sel = null;
    commit();
    fit();
    toast('Part opened.');
  }).catch(() => toast('That file isn\'t a Shape Studio part.'));
}

// ---------- boot ----------
$('add-shapes').replaceChildren(...Object.entries(TYPES).map(([k, t]) => h('button', { class: 'btn ghost sm', type: 'button', onclick: () => add(k) }, '+ ' + t.name)));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('s-snap').addEventListener('click', () => { state.snap = !state.snap; applySnap(); });
$('s-fit').addEventListener('click', fit);
$('s-undo').addEventListener('click', undo);
$('s-redo').addEventListener('click', redo);
$('s-stl').addEventListener('click', exportSTL);
$('s-save').addEventListener('click', saveDoc);
$('s-save').textContent = framed ? 'Copy part' : 'Save';
$('s-open').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) openDoc(f); e.target.value = ''; });
$('s-clear').addEventListener('click', () => { pushHist(); state.doc = { name: 'Part', shapes: [] }; state.sel = null; commit(); toast('Cleared. Undo brings the shapes back.'); });
$('props').addEventListener('submit', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (/input|textarea|select/i.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); duplicate(); return; }
  if (k === 'delete' || k === 'backspace') { removeSel(); return; }
  if (k === 'w') setMode('translate');
  if (k === 'e') setMode('rotate');
  if (k === 'r') setMode('scale');
});
syncUndo();
commit({ rebuild: false });
init3D().then(() => renderTotals());
