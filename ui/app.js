// Logique de l'interface : état, appels à l'API locale, actions des boutons.
// Les presets sont enregistrés automatiquement ; l'aperçu se met à jour à chaque changement.
'use strict';

const $ = (id) => document.getElementById(id);
const state = {
  data: null, presets: [], selected: null, project: null,
  filter: 'all', search: '', projectSearch: '', mode: 'local',
  preview: null, result: null, busy: false, detectOpen: false, saveState: '', expanded: {},
  view: 'list',
};

// === [outils] ===
async function api(method, url, body) {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json', 'X-Loadout-Token': window.LOADOUT_TOKEN },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Erreur ' + res.status);
  return json;
}

let toastTimer;
function toast(msg, isError) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'notice show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'notice'; }, isError ? 6000 : 3000);
}
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } },
};
const current = () => state.presets.find((p) => p.id === state.selected);
const guard = (fn) => (...a) => Promise.resolve(fn(...a)).catch((e) => { state.busy = false; toast(e.message, true); renderApply(); });
const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };

// === [rendu] ===
const renderApply = () => { View.apply(state, handlers); View.statusBar(state); };
function renderEditor() {
  View.presetHead(state, handlers);
  if (state.view === 'map') MapView.update(state, handlers); else View.editor(state, handlers);
}
function renderAll() {
  View.projects(state, handlers);
  View.presetTabs(state, handlers);
  renderEditor();
  renderApply();
}
// Graphe de la carte : relu quand le projet ou la liste des coffres change.
let graphKey = null;
const ensureGraph = guard(async () => {
  if (state.view !== 'map' || !state.data) return;
  const vaults = [...new Set(state.presets.flatMap((p) => p.vaults || []))];
  const key = (state.project || '') + '|' + vaults.join('|');
  if (key === graphKey) return;
  graphKey = key;
  MapView.setGraph(await api('POST', '/api/graph', { project: state.project, vaults }));
});

function setView(v) {
  state.view = v;
  store.set('loadout.view', v);
  $('listView').hidden = v === 'map';
  $('map').hidden = v !== 'map';
  $('viewList').classList.toggle('selected', v === 'list');
  $('viewMap').classList.toggle('selected', v === 'map');
  if (v === 'map') MapView.start(); else MapView.stop();
  if (state.data) renderEditor();
  ensureGraph();
}
function setSaveState(text) {
  state.saveState = text;
  const n = $('savedState');
  if (n) n.textContent = text;
  View.statusBar(state);
}

// === [chargement] ===
async function load(project) {
  const q = project ? '?project=' + encodeURIComponent(project) : '';
  try {
    state.data = await api('GET', '/api/state' + q);
  } catch (e) {
    toast(e.message, true);
    if (project) return load(null);
    return;
  }
  state.project = state.data.project;
  if (state.project) store.set('loadout.project', state.project);
  state.presets = structuredClone(state.data.presets);
  if (!state.presets.some((p) => p.id === state.selected)) {
    const st = state.data.status;
    const sug = state.data.suggestions[0];
    state.selected = (st && st.preset) || (sug && sug.id) || (state.presets[0] && state.presets[0].id);
  }
  state.preview = null;
  renderAll();
  refreshPreview();
  ensureGraph();
}

// === [enregistrement et aperçu automatiques] ===
const saveSoon = debounce(guard(save), 500);
async function save() {
  const res = await api('POST', '/api/presets', { presets: state.presets });
  const idx = state.presets.findIndex((p) => p.id === state.selected);
  state.presets.forEach((p, i) => { Object.assign(p, res.presets[i]); });
  if (idx >= 0) state.selected = state.presets[idx].id;
  setSaveState('Enregistré automatiquement');
}
function changed(rerenderEditor) {
  setSaveState('Enregistrement…');
  state.result = null;
  saveSoon();
  previewSoon();
  View.presetTabs(state, handlers);
  if (state.view === 'map') { MapView.update(state, handlers); ensureGraph(); }
  else if (rerenderEditor) View.editor(state, handlers);
  if (rerenderEditor) View.presetHead(state, handlers);
}

async function refreshPreview() {
  const p = current();
  if (!state.project || !p) { state.preview = null; renderApply(); return; }
  state.preview = await api('POST', '/api/preview', { project: state.project, presetData: p, target: state.mode === 'shared' ? 'shared' : 'local' });
  renderApply();
}
const previewSoon = debounce(guard(refreshPreview), 250);

// === [actions] ===
const handlers = {
  selectProject: (path) => { state.result = null; load(path); },
  selectPreset(id) { state.selected = id; state.result = null; state.search = ''; renderAll(); previewSoon(); },
  toggle(list, value, on) {
    const p = current();
    const arr = p[list];
    const i = arr.indexOf(value);
    if (on && i < 0) arr.push(value);
    if (!on && i >= 0) arr.splice(i, 1);
    changed(true);
  },
  bulk(group, on) {
    const p = current();
    const inv = state.data.inventory;
    if (group === 'plugins') {
      p.plugins = on ? inv.plugins.map((x) => x.id) : [];
      if (on) p.pluginSkillsOff = [];
    } else if (group === 'mcp') {
      p.mcp = on ? inv.mcp.map((x) => x.name) : [];
    } else if (group === 'agents') {
      p.agentsOff = on ? [] : inv.agents.map((x) => x.name);
    } else if (group === 'memory') {
      p.memoryOff = on ? [] : inv.memory.map((x) => x.key);
    } else if (group === 'vaults') {
      const manual = p.vaults.filter((v) => !inv.vaults.some((x) => x.path === v));
      p.vaults = on ? [...inv.vaults.map((x) => x.path), ...manual] : [];
    } else {
      const names = inv[group].map((x) => x.name);
      p.skills = p.skills.filter((n) => !names.includes(n));
      if (on) p.skills.push(...names);
    }
    changed(true);
  },
  addVault(dir) {
    dir = dir.trim().replace(/^["']|["']$/g, '');
    if (!dir) return;
    const p = current();
    if (!p.vaults.includes(dir)) p.vaults.push(dir);
    changed(true);
  },
  field(key, value, rerender) { current()[key] = value; changed(rerender); },
  listField(key, value) { current()[key] = value.split(',').map((x) => x.trim()).filter(Boolean); changed(false); },
  search(value) {
    state.search = value;
    View.editor(state, handlers);
    const input = document.querySelector('.toolbar .search');
    input.focus();
    input.setSelectionRange(value.length, value.length);
  },
  filter(k) { state.filter = k; View.editor(state, handlers); },
  expand(key) { state.expanded[key] = true; View.editor(state, handlers); },
  mode(m) { state.mode = m; state.result = null; renderApply(); previewSoon(); },
  newPreset() {
    let n = 1;
    while (state.presets.some((p) => p.id === 'preset-' + n)) n++;
    const builtins = state.data.inventory.builtinSkills.map((b) => b.name);
    state.presets.push({ id: 'preset-' + n, name: 'Nouveau preset ' + n, description: '', color: 'bleu', plugins: [], skills: builtins, pluginSkillsOff: [], mcp: [], vaults: [], agentsOff: [], memoryOff: [], detect: [], keywords: [] });
    state.selected = 'preset-' + n;
    changed(true);
    renderEditor();
    document.querySelector('.ed-name').select();
  },
  duplicate() {
    const p = current();
    let n = 2;
    while (state.presets.some((x) => x.id === p.id + '-' + n)) n++;
    const copy = { ...structuredClone(p), id: p.id + '-' + n, name: p.name + ' (copie)' };
    state.presets.splice(state.presets.indexOf(p) + 1, 0, copy);
    state.selected = copy.id;
    changed(true);
    toast('Preset dupliqué.');
  },
  remove() {
    const p = current();
    if (!p || !confirm('Supprimer le preset « ' + p.name + ' » ?')) return;
    state.presets = state.presets.filter((x) => x !== p);
    state.selected = state.presets[0] && state.presets[0].id;
    renderAll();
    changed(false);
  },
  exportPresets() {
    const blob = new Blob([JSON.stringify({ version: 1, presets: state.presets }, null, 2)], { type: 'application/json' });
    const a = View.el('a', { href: URL.createObjectURL(blob), download: 'loadout-presets.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  importPresets() { $('importFile').click(); },
  autoCheck() {
    const p = current();
    const words = p.keywords.map((w) => w.toLowerCase());
    if (!words.length) return toast('Écris d\'abord des mots-clés.', true);
    const hit = (...t) => words.some((w) => t.join(' ').toLowerCase().includes(w));
    const inv = state.data.inventory;
    let n = 0;
    const add = (arr, v) => { if (!arr.includes(v)) { arr.push(v); n++; } };
    for (const pl of inv.plugins) if (hit(pl.id, pl.description || '') || pl.skills.some((s) => hit(s.fullName, s.description))) add(p.plugins, pl.id);
    for (const s of [...inv.userSkills, ...inv.projectSkills, ...inv.syncedSkills, ...inv.builtinSkills]) if (hit(s.name, s.description)) add(p.skills, s.name);
    for (const m of inv.mcp) if (hit(m.name)) add(p.mcp, m.name);
    for (const v of inv.vaults) if (hit(v.name)) add(p.vaults, v.path);
    for (const a of inv.agents) if (hit(a.name, a.description) && p.agentsOff.includes(a.name)) { p.agentsOff.splice(p.agentsOff.indexOf(a.name), 1); n++; }
    changed(true);
    toast(n ? n + ' élément(s) activé(s).' : 'Rien de nouveau ne correspond à ces mots-clés.');
  },
  go: guard(async () => {
    const p = current();
    state.busy = true;
    renderApply();
    await save();
    if (state.mode === 'session') {
      const r = await api('POST', '/api/launch', { project: state.project, preset: p.id });
      state.result = { text: r.opened ? 'Un terminal Claude s\'ouvre avec « ' + p.name + ' ». Le projet n\'a pas été modifié.' : 'Aucun terminal trouvé. Lance toi-même cette commande :', command: r.command };
    } else {
      const r = await api('POST', '/api/apply', { project: state.project, preset: p.id, target: state.mode });
      r.warnings.forEach((w) => toast(w, true));
      await load(state.project);
      state.result = { text: 'C\'est fait : « ' + p.name + ' » est écrit dans ' + r.file + '. Relance Claude Code dans ce projet pour en profiter.' };
    }
    state.busy = false;
    renderApply();
  }),
  clear: guard(async () => {
    const r = await api('POST', '/api/clear', { project: state.project });
    await load(state.project);
    state.result = { text: r.cleared ? 'Preset retiré : les réglages d\'avant sont remis.' : 'Aucun preset à retirer.' };
    renderApply();
  }),
  copy(text) {
    navigator.clipboard.writeText(text).then(() => toast('Commande copiée.'), () => toast('Copie impossible : sélectionne le texte à la main.', true));
  },
};

// === [démarrage] ===
$('importFile').addEventListener('change', guard(async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const data = JSON.parse(await file.text());
  const incoming = Array.isArray(data) ? data : data.presets || [];
  let n = 0;
  for (const p of incoming) {
    if (!p || !p.name) continue;
    let id = p.id || p.name;
    while (state.presets.some((x) => x.id === id)) id += '-import';
    state.presets.push({ plugins: [], skills: [], pluginSkillsOff: [], mcp: [], vaults: [], agentsOff: [], memoryOff: [], detect: [], keywords: [], ...p, id });
    n++;
  }
  await save();
  renderAll();
  toast(n + ' preset(s) importé(s).');
}));
$('projectSearch').addEventListener('input', (e) => { state.projectSearch = e.target.value; View.projects(state, handlers); });
$('projectOpen').addEventListener('click', () => handlers.selectProject($('projectInput').value.trim()));
$('projectInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') handlers.selectProject(e.target.value.trim()); });
$('helpBtn').addEventListener('click', () => $('help').showModal());
$('viewList').addEventListener('click', () => setView('list'));
$('viewMap').addEventListener('click', () => setView('map'));
setView(store.get('loadout.view') === 'map' ? 'map' : 'list');
if (!store.get('loadout.seenHelp')) { store.set('loadout.seenHelp', '1'); $('help').showModal(); }

load(store.get('loadout.project'));
