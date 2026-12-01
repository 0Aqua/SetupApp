// Interface de Loadout : choisir un projet, éditer les presets, voir l'aperçu, appliquer.
// Tout passe par l'API locale (/api/...). Les textes lus sur le disque sont insérés en texte, jamais en HTML.
'use strict';

const $ = (id) => document.getElementById(id);
const state = { data: null, presets: [], selected: null, project: null, dirty: false };

// === [outils] ===
function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) n.append(c);
  return n;
}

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
  t.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, isError ? 6000 : 3000);
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } },
};

const current = () => state.presets.find((p) => p.id === state.selected);
const splitList = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const toggle = (list, value, on) => {
  const i = list.indexOf(value);
  if (on && i < 0) list.push(value);
  if (!on && i >= 0) list.splice(i, 1);
};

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
  if (!state.dirty) state.presets = structuredClone(state.data.presets);
  if (!state.presets.some((p) => p.id === state.selected)) state.selected = state.presets[0] && state.presets[0].id;
  render();
}

// === [rendu] ===
function render() {
  renderProjects();
  renderStatus();
  renderPresetList();
  renderEditor();
}

function renderProjects() {
  const sel = $('projectSelect');
  sel.replaceChildren(el('option', { value: '' }, state.data.projects.length ? 'Projets déjà ouverts avec Claude Code' : 'Aucun projet connu'),
    ...state.data.projects.map((p) => el('option', { value: p, selected: p === state.project, title: p },
      p.split(/[\\/]/).filter(Boolean).pop() + '  (' + p + ')')));
  $('projectInput').value = state.project || '';
}

function renderStatus() {
  const box = $('projectStatus');
  box.replaceChildren();
  if (!state.project) { box.append('Choisis un projet pour appliquer un preset.'); return; }
  const st = state.data.status;
  if (st) {
    box.append(el('div', { class: 'active' }, 'Preset actif : ', el('strong', {}, st.presetName)),
      el('div', {}, el('code', {}, st.file)),
      el('button', { class: 'btn small ghost danger', onclick: clearPreset }, 'Retirer le preset'));
  } else box.append('Aucun preset appliqué à ce projet.');
  const sug = state.data.suggestions[0];
  if (sug && (!st || st.preset !== sug.id)) {
    const p = state.presets.find((x) => x.id === sug.id);
    if (p) box.append(el('div', { class: 'suggest' }, 'Conseillé : ', el('strong', {}, p.name),
      el('div', { class: 'count' }, 'Trouvé : ' + sug.hits.join(', ')),
      el('button', { class: 'btn small', onclick: () => select(p.id) }, 'Voir ce preset')));
  }
}

function renderPresetList() {
  const st = state.data.status;
  $('presetList').replaceChildren(...state.presets.map((p) => el('li', {},
    el('button', { class: p.id === state.selected ? 'selected' : '', onclick: () => select(p.id) },
      el('span', {}, p.name), st && st.preset === p.id ? el('span', { class: 'tag' }, 'actif') : null))));
}

function renderEditor() {
  const p = current();
  $('editor').hidden = !p;
  if (!p) return;
  $('fName').value = p.name;
  $('fDesc').value = p.description;
  $('fDetect').value = p.detect.join(', ');
  $('fKeywords').value = p.keywords.join(', ');
  $('applyBtn').disabled = $('previewBtn').disabled = !state.project;
  renderGroups(p);
}

function item(checked, onChange, name, desc, extra) {
  return el('label', { class: 'item' },
    el('input', { type: 'checkbox', checked, onchange: (e) => { onChange(e.target.checked); markDirty(); } }),
    el('span', { class: 'txt' }, el('span', { class: 'name' }, name), extra || null, desc ? el('span', { class: 'desc', title: desc }, desc) : null));
}

function group(title, total, on, children, emptyText) {
  return el('div', { class: 'group' },
    el('div', { class: 'group-head' }, el('h2', {}, title), el('span', { class: 'count' }, on + ' / ' + total + ' actifs')),
    children.length ? children : el('p', { class: 'empty' }, emptyText));
}

function renderGroups(p) {
  const inv = state.data.inventory;
  const plugins = inv.plugins.map((pl) => {
    const on = p.plugins.includes(pl.id);
    return el('div', {},
      item(on, (v) => { toggle(p.plugins, pl.id, v); renderGroups(p); }, pl.id, pl.skills.length + ' skill(s)' + (pl.version ? ', v' + pl.version : '')),
      pl.skills.length ? el('div', { class: 'sub' + (on ? '' : ' off') }, pl.skills.map((s) =>
        item(!p.pluginSkillsOff.includes(s.fullName), (v) => toggle(p.pluginSkillsOff, s.fullName, !v), s.fullName, s.description))) : null);
  });
  const skillItems = (list) => list.map((s) => item(p.skills.includes(s.name), (v) => toggle(p.skills, s.name, v), s.name, s.description));
  const mcp = inv.mcp.map((m) => item(p.mcp.includes(m.name), (v) => toggle(p.mcp, m.name, v), m.name, '',
    el('span', { class: 'scope' }, { user: 'perso', local: 'local', project: '.mcp.json' }[m.scope])));
  const countIn = (list, sel) => list.filter((x) => sel.includes(x)).length;

  $('groups').replaceChildren(
    group('Plugins', inv.plugins.length, countIn(inv.plugins.map((x) => x.id), p.plugins), plugins, 'Aucun plugin installé.'),
    group('Serveurs MCP', inv.mcp.length, countIn(inv.mcp.map((x) => x.name), p.mcp), mcp, 'Aucun serveur MCP trouvé.'),
    group('Skills perso', inv.userSkills.length, countIn(inv.userSkills.map((x) => x.name), p.skills), skillItems(inv.userSkills), 'Aucune skill dans ~/.claude/skills.'),
    group('Skills du projet', inv.projectSkills.length, countIn(inv.projectSkills.map((x) => x.name), p.skills), skillItems(inv.projectSkills),
      state.project ? 'Aucune skill dans .claude/skills.' : 'Choisis un projet pour les voir.'));
}

// === [actions] ===
function markDirty() { state.dirty = true; $('presetSave').textContent = 'Enregistrer *'; $('preview').hidden = true; }

function readForm() {
  const p = current();
  if (!p) return;
  p.name = $('fName').value.trim() || p.name;
  p.description = $('fDesc').value.trim();
  p.detect = splitList($('fDetect').value);
  p.keywords = splitList($('fKeywords').value);
}

function select(id) { readForm(); state.selected = id; $('preview').hidden = true; render(); }

async function save(quiet) {
  readForm();
  const res = await api('POST', '/api/presets', { presets: state.presets });
  state.presets = res.presets;
  state.dirty = false;
  $('presetSave').textContent = 'Enregistrer';
  if (!quiet) toast('Presets enregistrés.');
  await load(state.project);
}

function target() { return document.querySelector('input[name=target]:checked').value; }

async function showPreview() {
  await save(true);
  const r = await api('POST', '/api/preview', { project: state.project, preset: state.selected, target: target() });
  const box = $('preview');
  box.replaceChildren(el('p', { class: 'file' }, 'Contenu de ', el('code', {}, r.file), ' après application :'),
    ...r.warnings.map((w) => el('p', { class: 'warn' }, w)),
    el('pre', {}, JSON.stringify(r.after, null, 2)));
  box.hidden = false;
}

async function applyPreset() {
  await save(true);
  const r = await api('POST', '/api/apply', { project: state.project, preset: state.selected, target: target() });
  toast('Appliqué dans ' + r.file + '. Relance Claude Code dans ce projet.');
  r.warnings.forEach((w) => toast(w, true));
  await load(state.project);
}

async function clearPreset() {
  const r = await api('POST', '/api/clear', { project: state.project });
  toast(r.cleared ? 'Preset retiré, réglages d\'avant remis.' : 'Aucun preset à retirer.');
  await load(state.project);
}

function newPreset() {
  readForm();
  let n = 1;
  while (state.presets.some((p) => p.id === 'preset-' + n)) n++;
  state.presets.push({ id: 'preset-' + n, name: 'Nouveau preset ' + n, description: '', plugins: [], skills: [], pluginSkillsOff: [], mcp: [], detect: [], keywords: [] });
  state.selected = 'preset-' + n;
  markDirty();
  render();
  $('fName').focus();
}

function deletePreset() {
  const p = current();
  if (!p || !confirm('Supprimer le preset « ' + p.name + ' » ?')) return;
  state.presets = state.presets.filter((x) => x !== p);
  state.selected = state.presets[0] && state.presets[0].id;
  save().catch((e) => toast(e.message, true));
}

// Coche tout ce dont le nom ou la description contient un des mots-clés.
function autoCheck() {
  readForm();
  const p = current();
  const words = p.keywords.map((w) => w.toLowerCase());
  if (!words.length) return toast('Ajoute d\'abord des mots-clés.', true);
  const hit = (s) => words.some((w) => (s.name + ' ' + (s.description || '')).toLowerCase().includes(w));
  const inv = state.data.inventory;
  let n = 0;
  for (const pl of inv.plugins) {
    if (hit({ name: pl.id }) || pl.skills.some(hit)) { if (!p.plugins.includes(pl.id)) { p.plugins.push(pl.id); n++; } }
  }
  for (const s of [...inv.userSkills, ...inv.projectSkills]) if (hit(s) && !p.skills.includes(s.name)) { p.skills.push(s.name); n++; }
  for (const m of inv.mcp) if (hit(m) && !p.mcp.includes(m.name)) { p.mcp.push(m.name); n++; }
  markDirty();
  renderGroups(p);
  toast(n ? n + ' élément(s) coché(s). Vérifie puis enregistre.' : 'Rien ne correspond à ces mots-clés.');
}

// === [démarrage] ===
const guard = (fn) => () => fn().catch((e) => toast(e.message, true));
$('projectSelect').addEventListener('change', (e) => { if (e.target.value) load(e.target.value); });
$('projectOpen').addEventListener('click', () => load($('projectInput').value.trim()));
$('projectInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') load(e.target.value.trim()); });
['fName', 'fDesc', 'fDetect', 'fKeywords'].forEach((id) => $(id).addEventListener('input', markDirty));
$('fName').addEventListener('change', () => { readForm(); renderPresetList(); });
$('presetNew').addEventListener('click', newPreset);
$('presetDelete').addEventListener('click', deletePreset);
$('presetSave').addEventListener('click', guard(() => save()));
$('previewBtn').addEventListener('click', guard(showPreview));
$('applyBtn').addEventListener('click', guard(applyPreset));
$('autoCheck').addEventListener('click', autoCheck);
window.addEventListener('beforeunload', (e) => { if (state.dirty) e.preventDefault(); });

load(store.get('loadout.project'));
