// Workbench page: state, history, saving, and wiring the chosen template to the
// 3D viewer and panels. Every template shares this shell.
import { TEMPLATES, getTemplate } from './templates/registry.js';
import { matchIdea } from './core/matcher.js';
import { h } from './ui/dom.js';
import { renderChecks, renderSummary, renderAssembly, renderParts, renderWiring, renderCode, renderPose, toast } from './ui/panels.js';
import { startTour } from './ui/tour.js';

const KEY = (id) => `mechanossembly:design:${id}`;
const $ = (id) => document.getElementById(id);
const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

const state = { templateId: 'arm', design: null, pose: {}, analysis: null, tab: 'assembly', step: null, view: {} };
let T = getTemplate('arm').module;
let viewer = null;
let form = null;
let buildModel = null;
let Viewer = null;
const history = { past: [], future: [], lastPush: 0 };

// ---------- saving ----------
const save = () => store.set(KEY(state.templateId), JSON.stringify(state.design));
const load = (id) => { try { const raw = store.get(KEY(id)); return raw ? JSON.parse(raw) : null; } catch { return null; } };

// ---------- updates ----------
function pushHistory() {
  const now = Date.now();
  if (now - history.lastPush > 600 || !history.past.length) {
    history.past.push(JSON.stringify(state.design));
    if (history.past.length > 60) history.past.shift();
  }
  history.lastPush = now;
  history.future = [];
  updateUndoButtons();
}

function update(fn, structural = false) {
  pushHistory();
  const nd = structuredClone(state.design);
  fn(nd);
  setDesign(T.normalizeDesign(nd), { structural });
}

function setDesign(d, { structural = true, fit = false } = {}) {
  state.design = d;
  const home = T.homePose(d);
  const pose = {};
  for (const k of Object.keys(home)) pose[k] = state.pose[k] ?? home[k];
  state.pose = pose;
  if (structural) form = T.renderForm($('build'), { design: d, update });
  recompute({ fit });
  save();
}

function recompute({ fit = false } = {}) {
  const d = state.design;
  const wasDemo = state.view.demo;
  if (wasDemo) setView('demo', false);
  state.analysis = T.analyze(d, state.pose);
  form?.setStatus(state.analysis);
  if (buildModel) {
    const model = buildModel(d, state.analysis);
    viewer.setModel(model, { keepCamera: !fit });
    model.setPose(state.pose);
    if (state.view.explode) viewer.setExplode(1);
  }
  viewer.setPartStatus(state.analysis.partStatus);
  if (state.step != null) {
    if (state.step > T.assemblySteps(d).length) state.step = null;
    viewer.setStep(state.step);
  }
  renderSummary($('summary'), state.analysis);
  renderChecks($('checks'), state.analysis, { onFocus: (ids) => viewer.setHighlight(ids && ids.length ? ids : null) });
  renderPoseUI();
  renderTab();
  $('design-name').value = d.name;
  if (wasDemo) setView('demo', true);
}

function renderPoseUI() {
  const controls = T.controls(state.design);
  $('pose-wrap').hidden = !controls.length || !buildModel;
  $('pose-title').textContent = state.templateId === 'arm' || state.templateId === 'humanoid' ? 'Joints' : 'Controls';
  if (!controls.length) return;
  renderPose($('pose'), {
    controls, pose: state.pose, live: state.analysis.live,
    onChange: (key, v) => {
      stopDemo();
      state.pose[key] = v;
      viewer.model?.setPose(state.pose);
      const live = T.analyze(state.design, state.pose).live;
      for (const [k, u] of Object.entries(live || {})) {
        const el = document.querySelector(`[data-live="${k}"]`);
        if (el) { el.textContent = `${Math.round(u * 100)}% load`; el.dataset.s = u > 0.8 ? 'fail' : u > 0.5 ? 'warn' : 'pass'; }
      }
    },
    onHome: () => { stopDemo(); state.pose = T.homePose(state.design); viewer.model?.setPose(state.pose); renderPoseUI(); },
  });
}

function renderTab() {
  const el = $('tab-body');
  const d = state.design;
  document.querySelectorAll('[role=tab]').forEach((b) => {
    const on = b.dataset.tab === state.tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  el.setAttribute('aria-labelledby', 'tab-' + state.tab);
  if (state.tab === 'assembly') {
    renderAssembly(el, T.assemblySteps(d), state.step, (n) => {
      state.step = n;
      viewer.setStep(n);
      if (n != null && state.view.explode) setView('explode', false);
      if (n != null) stopDemo();
      renderTab();
    });
  } else if (state.tab === 'parts') renderParts(el, state.analysis, d, { framed });
  else if (state.tab === 'wiring') renderWiring(el, T.wiring(d));
  else if (state.tab === 'code') renderCode(el, d, T, { framed, update });
}

// ---------- view toggles ----------
function stopDemo() { if (state.view.demo) setView('demo', false); }
function setView(key, on) {
  state.view[key] = on;
  document.querySelector(`[data-view="${key}"]`)?.setAttribute('aria-pressed', String(on));
  if (key === 'explode') viewer.setExplode(on ? 1 : 0);
  if (key === 'stress') viewer.setStatusView(on, state.analysis.partStatus);
  if (key === 'reach') viewer.setReach(on);
  if (key === 'com') viewer.setCom(on);
  if (key === 'demo') {
    if (on) {
      if (state.step != null) { state.step = null; viewer.setStep(null); if (state.tab === 'assembly') renderTab(); }
      viewer.model?.startDemo?.();
    } else {
      viewer.model?.stopDemo?.();
      viewer.model?.setPose(state.pose);
    }
    $('pose').classList.toggle('dim', on);
    $('demo-note').hidden = !on;
  }
  $('legend').hidden = !state.view.stress;
}

function applyViewButtons() {
  const allowed = new Set(T.views);
  document.querySelectorAll('[data-view]').forEach((b) => {
    const k = b.dataset.view;
    b.hidden = !allowed.has(k);
    if (!allowed.has(k) && state.view[k]) setView(k, false);
  });
}

// ---------- undo / redo ----------
function updateUndoButtons() {
  $('undo').disabled = !history.past.length;
  $('redo').disabled = !history.future.length;
}
function undo() {
  if (!history.past.length) return;
  history.future.push(JSON.stringify(state.design));
  setDesign(T.normalizeDesign(JSON.parse(history.past.pop())));
  updateUndoButtons();
}
function redo() {
  if (!history.future.length) return;
  history.past.push(JSON.stringify(state.design));
  setDesign(T.normalizeDesign(JSON.parse(history.future.pop())));
  updateUndoButtons();
}

// ---------- switching templates ----------
function selectTemplate(id, { design = null, fromHash = false } = {}) {
  const tpl = getTemplate(id) || getTemplate('arm');
  if (state.design && tpl.id === state.templateId && !design) return;
  if (state.design) save();
  stopDemo();
  state.templateId = tpl.id;
  T = tpl.module;
  history.past = []; history.future = []; updateUndoButtons();
  state.pose = {};
  state.step = null;
  viewer?.setStep(null);
  document.querySelectorAll('#templates .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.id === tpl.id)));
  $('workbench-title').textContent = tpl.name;
  document.title = `${tpl.name} · Mechanossembly Workbench`;
  if (!fromHash) { try { window.history.replaceState(null, '', '#' + tpl.id); } catch { location.hash = tpl.id; } }
  applyViewButtons();
  buildModel = null;   // the new template's 3D builder loads next
  const d = design || (load(tpl.id) ? T.normalizeDesign(load(tpl.id)) : T.defaultDesign());
  setDesign(T.normalizeDesign(d), { fit: true });
  loadBuilder();
}

async function loadBuilder() {
  if (!Viewer) return;
  try {
    const want = state.templateId;
    const b = await T.loadModel();
    if (want !== state.templateId) return;
    buildModel = b;
    recompute({ fit: true });
  } catch (err) {
    console.warn('3D model failed to load', err);
  }
}

// ---------- idea box (with validation) ----------
function buildFromIdea(e) {
  e.preventDefault();
  const input = $('idea');
  const err = $('idea-error');
  const text = input.value.trim();
  if (text.length < 3) {
    input.setAttribute('aria-invalid', 'true');
    err.textContent = 'Describe your idea in a few words, for example "a boat that carries cargo".';
    err.hidden = false;
    input.focus();
    return;
  }
  input.setAttribute('aria-invalid', 'false');
  err.hidden = true;
  const m = matchIdea(text);
  const tpl = getTemplate(m.template);
  const d = tpl.module.defaultDesign();
  for (const tw of m.tweaks) tw(d);
  d.name = text.slice(0, 60).replace(/^./, (c) => c.toUpperCase());
  selectTemplate(tpl.id, { design: d });
  if (!m.confident) toast('I couldn\'t match that to a machine, so here\'s the robotic arm. Try words like "car", "boat", "drone" or "walking robot".');
  else toast(`Loaded a ${tpl.name.toLowerCase()}${m.notes.length ? ' with ' + m.notes.join(', ') : ''}. Change anything in the build panel.`);
}

// ---------- project file ----------
function exportDesign() {
  const json = JSON.stringify({ app: 'mechanossembly', templateId: state.templateId, design: state.design }, null, 2);
  if (framed) {
    navigator.clipboard?.writeText(json).then(() => toast('Design copied as JSON. Paste it into a .json file to keep it.'), () => toast('Copy failed: the browser blocked clipboard access.'));
    return;
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: (state.design.name || 'design').replace(/[^a-z0-9]+/gi, '_') + '.json' });
  document.body.append(a); a.click(); a.remove();
}
function importDesign(file) {
  file.text().then((txt) => {
    const obj = JSON.parse(txt);
    const d = obj.design || obj;
    const tpl = getTemplate(d.template);
    if (!tpl) throw new Error('unknown template');
    selectTemplate(tpl.id, { design: tpl.module.normalizeDesign(d) });
    toast('Design opened.');
  }).catch(() => toast('That file isn\'t a Mechanossembly design.'));
}

// ---------- clicking parts ----------
function showPick(ud) {
  const card = $('pick');
  if (!ud) { card.hidden = true; viewer.setHighlight(null); return; }
  viewer.setHighlight(ud.partId);
  const a = state.analysis;
  const mass = a.massById?.[ud.partId];
  const part = a.parts.find((p) => p.id === ud.partId);
  const related = a.checks.filter((c) => c.parts.includes(ud.partId) && c.status !== 'info');
  card.replaceChildren(...[
    h('button', { class: 'icon-btn close', type: 'button', 'aria-label': 'Close part details', onclick: () => showPick(null) }, '×'),
    h('strong', {}, ud.name),
    part?.spec ? h('span', { class: 'muted small' }, part.spec) : null,
    mass ? h('span', { class: 'small' }, `Mass: ${mass >= 1000 ? (mass / 1000).toFixed(2) + ' kg' : Math.round(mass) + ' g'}`) : null,
    ...related.map((c) => h('span', { class: 'pick-check', 'data-s': c.status }, `${c.title}: ${c.value}`)),
  ].filter(Boolean));
  card.hidden = false;
}

// ---------- boot ----------
const nullViewer = {
  model: null, setTheme() {}, setModel() {}, fit() {}, setStep() {}, setStatusView() {}, setPartStatus() {},
  setHighlight() {}, setExplode() {}, setReach() {}, setCom() {},
};

async function start(data = {}) {
  // library chips
  $('templates').replaceChildren(...TEMPLATES.map((t) => h('button', {
    type: 'button', class: 'chip', 'data-id': t.id, 'aria-pressed': 'false', title: t.blurb,
    onclick: () => selectTemplate(t.id),
  }, t.name)));

  try {
    ({ Viewer } = await import('./scene/viewer.js'));
    viewer = new Viewer($('viewport'));
  } catch (err) {
    console.warn('3D view unavailable:', err);
    Viewer = null;
    viewer = nullViewer;
    $('viewport').replaceChildren(h('div', { class: 'no3d' },
      h('strong', {}, 'The 3D view couldn\'t load'),
      h('span', {}, 'It needs an internet connection and a browser with WebGL. The checks, steps, parts and code all still work.')));
    document.querySelector('.toolbar').hidden = true;
  }
  if (Viewer) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => { const t = document.documentElement.dataset.theme; viewer.setTheme(t ? t === 'dark' : mq.matches); };
    applyTheme();
    mq.addEventListener?.('change', applyTheme);
    new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    viewer.onPick = showPick;
    viewer.onFrame = (dt) => { if (state.view.demo) viewer.model?.tickDemo?.(dt); };
  }

  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view, b.getAttribute('aria-pressed') !== 'true')));
  $('fit').addEventListener('click', () => viewer.fit());
  const tabs = [...document.querySelectorAll('[role=tab]')];
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => { state.tab = b.dataset.tab; renderTab(); });
    b.addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      state.tab = next.dataset.tab; renderTab(); next.focus();
    });
  });
  $('idea-form').addEventListener('submit', buildFromIdea);
  $('idea').addEventListener('input', () => { if ($('idea').value.trim().length >= 3) { $('idea-error').hidden = true; $('idea').setAttribute('aria-invalid', 'false'); } });
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  $('export').addEventListener('click', exportDesign);
  $('export').textContent = framed ? 'Copy design' : 'Save design';
  $('import').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importDesign(f); e.target.value = ''; });
  $('reset').addEventListener('click', () => { pushHistory(); state.pose = {}; setDesign(T.defaultDesign(), { fit: true }); toast('Back to the starter design. Undo brings yours back.'); });
  $('design-name').addEventListener('input', (e) => { state.design.name = e.target.value.slice(0, 60); save(); });
  $('help').addEventListener('click', () => startTour(true));
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || /input|textarea|select/i.test(e.target.tagName)) return;
    e.preventDefault();
    e.shiftKey ? redo() : undo();
  });
  window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (getTemplate(id) && id !== state.templateId) selectTemplate(id, { fromHash: true }); });

  const fromHash = location.hash.slice(1);
  const first = data.templateId || (getTemplate(fromHash) ? fromHash : 'arm');
  if (data.tab) state.tab = data.tab;
  selectTemplate(first, { design: data.design ? getTemplate(first).module.normalizeDesign(data.design) : null, fromHash: !!getTemplate(fromHash) });
  await loadBuilder();
  updateUndoButtons();
  window.claude?.hot?.snapshot?.(() => ({ templateId: state.templateId, design: state.design, tab: state.tab }));
  document.body.classList.add('ready');
  startTour(false);
}

const hot = window.claude?.hot;
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
