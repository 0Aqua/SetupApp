// Application d'un preset à un projet : écrit les réglages natifs de Claude Code
// (enabledPlugins, skillOverrides, permissions.deny, permissions.additionalDirectories, listes MCP) dans .claude/settings(.local).json,
// en notant tout ce qui a été changé dans .claude/loadout.json pour pouvoir l'annuler exactement.
'use strict';
const fs = require('fs');
const path = require('path');

// === [plan] ===
// Transforme un preset + l'inventaire en réglages à poser. Tout ce qui est connu
// et absent du preset est coupé ; ce qui sera installé plus tard reste actif par défaut.
function computePlan(preset, inv) {
  const plan = { enabledPlugins: {}, skillOverrides: {}, deny: [], enabledMcpjsonServers: [], disabledMcpjsonServers: [], additionalDirectories: [], warnings: [] };
  const pluginsOn = new Set(preset.plugins);
  const skillsOn = new Set(preset.skills);
  const pluginSkillsOff = new Set(preset.pluginSkillsOff || []);
  const mcpOn = new Set(preset.mcp);

  for (const p of inv.plugins) {
    const on = pluginsOn.has(p.id);
    plan.enabledPlugins[p.id] = on;
    if (on) for (const s of p.skills) if (pluginSkillsOff.has(s.fullName)) plan.deny.push('Skill(' + s.fullName + ')');
  }
  for (const s of allSkills(inv)) {
    plan.skillOverrides[s.name] = skillsOn.has(s.name) ? 'on' : 'off';
  }
  for (const m of inv.mcp) {
    const on = mcpOn.has(m.name);
    if (m.scope === 'project') (on ? plan.enabledMcpjsonServers : plan.disabledMcpjsonServers).push(m.name);
    else if (!on) plan.deny.push('mcp__' + m.name);
  }
  // Coffres Obsidian : ouverts à Claude comme dossiers en plus (équivalent de --add-dir).
  // Rien n'est « coupé » ici : un coffre non choisi n'est simplement pas ouvert.
  for (const dir of preset.vaults || []) {
    if (plan.additionalDirectories.includes(dir)) continue;
    if (isDir(dir)) plan.additionalDirectories.push(dir);
    else plan.warnings.push('Coffre introuvable, ignoré : ' + dir);
  }
  plan.deny = [...new Set(plan.deny)];
  return plan;
}

function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }

// Toutes les skills réglables par skillOverrides (perso, projet, claude.ai, intégrées).
function allSkills(inv) {
  return [...(inv.builtinSkills || []), ...(inv.syncedSkills || []), ...inv.userSkills, ...inv.projectSkills];
}

// Réglages pour une session seule (option --settings) : aucun fichier du projet n'est touché.
function sessionSettings(plan) {
  const s = { enabledPlugins: plan.enabledPlugins, skillOverrides: plan.skillOverrides };
  if (plan.deny.length) s.permissions = { deny: plan.deny };
  if (plan.additionalDirectories.length) s.permissions = { ...s.permissions, additionalDirectories: plan.additionalDirectories };
  if (plan.enabledMcpjsonServers.length) s.enabledMcpjsonServers = plan.enabledMcpjsonServers;
  if (plan.disabledMcpjsonServers.length) s.disabledMcpjsonServers = plan.disabledMcpjsonServers;
  return s;
}

// Résumé en clair : ce qui reste actif et ce qui est coupé, par catégorie.
function summarize(plan, inv) {
  const on = { plugins: [], skills: [], mcp: [], vaults: plan.additionalDirectories.slice() };
  const off = { plugins: [], skills: [], mcp: [] };
  for (const [id, v] of Object.entries(plan.enabledPlugins)) (v ? on : off).plugins.push(id);
  for (const [n, v] of Object.entries(plan.skillOverrides)) (v === 'on' ? on : off).skills.push(n);
  for (const d of plan.deny) if (d.startsWith('Skill(')) off.skills.push(d.slice(6, -1));
  const mcpOff = new Set([...plan.disabledMcpjsonServers, ...plan.deny.filter((d) => d.startsWith('mcp__')).map((d) => d.slice(5))]);
  for (const m of inv.mcp) (mcpOff.has(m.name) ? off : on).mcp.push(m.name);
  return { on, off };
}

// === [fusion pure] ===
// Pose le plan sur un objet de réglages. Renvoie le nouvel objet et la trace pour annuler.
function applyToObject(settings, plan) {
  const s = JSON.parse(JSON.stringify(settings || {}));
  const record = { previous: { enabledPlugins: {}, skillOverrides: {} }, added: { deny: [], additionalDirectories: [], enabledMcpjsonServers: [], disabledMcpjsonServers: [] } };
  const warnings = (plan.warnings || []).slice();

  for (const key of ['enabledPlugins', 'skillOverrides']) {
    const entries = Object.entries(plan[key]);
    if (!entries.length) continue;
    s[key] = s[key] && typeof s[key] === 'object' ? s[key] : {};
    for (const [k, v] of entries) {
      record.previous[key][k] = Object.prototype.hasOwnProperty.call(s[key], k) ? s[key][k] : null;
      s[key][k] = v;
    }
  }
  const addTo = (getList, setList, items, bucket) => {
    if (!items.length) return;
    const list = Array.isArray(getList()) ? getList().slice() : [];
    for (const it of items) if (!list.includes(it)) { list.push(it); record.added[bucket].push(it); }
    setList(list);
  };
  s.permissions = s.permissions && typeof s.permissions === 'object' ? s.permissions : {};
  addTo(() => s.permissions.deny, (l) => { s.permissions.deny = l; }, plan.deny, 'deny');
  addTo(() => s.permissions.additionalDirectories, (l) => { s.permissions.additionalDirectories = l; }, plan.additionalDirectories || [], 'additionalDirectories');
  if (!Object.keys(s.permissions).length) delete s.permissions;
  addTo(() => s.enabledMcpjsonServers, (l) => { s.enabledMcpjsonServers = l; }, plan.enabledMcpjsonServers, 'enabledMcpjsonServers');
  addTo(() => s.disabledMcpjsonServers, (l) => { s.disabledMcpjsonServers = l; }, plan.disabledMcpjsonServers, 'disabledMcpjsonServers');

  for (const name of plan.enabledMcpjsonServers) {
    if ((s.disabledMcpjsonServers || []).includes(name) && !record.added.disabledMcpjsonServers.includes(name)) {
      warnings.push('Le serveur MCP « ' + name + ' » reste coupé : il est déjà dans disabledMcpjsonServers.');
    }
  }
  return { settings: s, record, warnings };
}

// Retire exactement ce que applyToObject a posé ; laisse le reste intact.
function unapplyObject(settings, record) {
  const s = JSON.parse(JSON.stringify(settings || {}));
  for (const key of ['enabledPlugins', 'skillOverrides']) {
    const prev = (record.previous || {})[key] || {};
    if (!s[key] || typeof s[key] !== 'object') continue;
    for (const [k, v] of Object.entries(prev)) {
      if (v === null) delete s[key][k]; else s[key][k] = v;
    }
    if (!Object.keys(s[key]).length) delete s[key];
  }
  const removeFrom = (obj, key, items) => {
    if (!obj || !Array.isArray(obj[key])) return;
    obj[key] = obj[key].filter((x) => !items.includes(x));
    if (!obj[key].length) delete obj[key];
  };
  const added = record.added || {};
  removeFrom(s.permissions, 'deny', added.deny || []);
  removeFrom(s.permissions, 'additionalDirectories', added.additionalDirectories || []);
  if (s.permissions && !Object.keys(s.permissions).length) delete s.permissions;
  removeFrom(s, 'enabledMcpjsonServers', added.enabledMcpjsonServers || []);
  removeFrom(s, 'disabledMcpjsonServers', added.disabledMcpjsonServers || []);
  return s;
}

// === [fichiers du projet] ===
function settingsFile(projectDir, target) {
  return path.join(projectDir, '.claude', target === 'shared' ? 'settings.json' : 'settings.local.json');
}
function stateFile(projectDir) { return path.join(projectDir, '.claude', 'loadout.json'); }

function readJsonStrict(file) {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  try { return JSON.parse(text); } catch (e) {
    throw new Error('Fichier JSON illisible, rien n\'a été modifié : ' + file + ' (' + e.message + ')');
  }
}
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}

function status(projectDir) {
  try { return JSON.parse(fs.readFileSync(stateFile(projectDir), 'utf8')); } catch { return null; }
}

function clear(projectDir) {
  const st = status(projectDir);
  if (!st) return { cleared: false };
  const file = path.join(projectDir, st.file);
  const restored = unapplyObject(readJsonStrict(file), st.record);
  // Fichier créé par Loadout et redevenu vide : on le supprime, comme avant.
  if (st.created && !Object.keys(restored).length) fs.rmSync(file, { force: true });
  else writeJson(file, restored);
  fs.unlinkSync(stateFile(projectDir));
  return { cleared: true, preset: st.preset, file: st.file };
}

// Aperçu sans écrire : ce que contiendra le fichier après application.
function preview(projectDir, preset, inv, target) {
  const file = settingsFile(projectDir, target);
  let base = readJsonStrict(file);
  const st = status(projectDir);
  if (st && path.join(projectDir, st.file) === file) base = unapplyObject(base, st.record);
  const plan = computePlan(preset, inv);
  const res = applyToObject(base, plan);
  return { file: path.relative(projectDir, file), before: base, after: res.settings, warnings: res.warnings, summary: summarize(plan, inv) };
}

function apply(projectDir, preset, inv, target) {
  if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) throw new Error('Dossier introuvable : ' + projectDir);
  const file = settingsFile(projectDir, target);
  readJsonStrict(file); // échoue avant toute écriture si le fichier est cassé
  clear(projectDir);
  const created = !fs.existsSync(file);
  if (!created && !fs.existsSync(file + '.loadout-backup')) fs.copyFileSync(file, file + '.loadout-backup');
  const plan = computePlan(preset, inv);
  const res = applyToObject(readJsonStrict(file), plan);
  writeJson(file, res.settings);
  const rel = path.relative(projectDir, file);
  writeJson(stateFile(projectDir), { preset: preset.id, presetName: preset.name, file: rel, appliedAt: new Date().toISOString(), created, record: res.record });
  return { file: rel, warnings: res.warnings };
}

module.exports = { computePlan, sessionSettings, summarize, allSkills, applyToObject, unapplyObject, apply, clear, preview, status, settingsFile };
