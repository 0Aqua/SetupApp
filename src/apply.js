// Application d'un preset à un projet : écrit les réglages natifs de Claude Code
// (enabledPlugins, skillOverrides, permissions.deny/additionalDirectories, deniedMcpServers, claudeMdExcludes, listes MCP) dans .claude/settings(.local).json,
// en notant tout ce qui a été changé dans .claude/loadout.json pour pouvoir l'annuler exactement.
'use strict';
const fs = require('fs');
const path = require('path');

// === [plan] ===
// Transforme un preset + l'inventaire en réglages à poser. Tout ce qui est connu
// et absent du preset est coupé ; ce qui sera installé plus tard reste actif par défaut.
// Agents et fichiers CLAUDE.md : listes de ce qui est COUPÉ (agentsOff, memoryOff), le reste reste actif.
// Chaque réglage a été vérifié avec le vrai Claude Code (tests/real-claude.js) : un élément coupé
// n'apparaît plus dans ce que reçoit le modèle et un serveur MCP coupé n'est pas lancé,
// sauf une skill seule dans un plugin actif (encore listée, appel refusé).
const LIST_KEYS = ['deny', 'additionalDirectories', 'deniedMcpServers', 'claudeMdExcludes', 'enabledMcpjsonServers', 'disabledMcpjsonServers'];

function computePlan(preset, inv) {
  const plan = { enabledPlugins: {}, skillOverrides: {}, warnings: [] };
  for (const k of LIST_KEYS) plan[k] = [];
  const pluginsOn = new Set(preset.plugins);
  const skillsOn = new Set(preset.skills);
  const pluginOff = new Set(preset.pluginSkillsOff || []);
  const mcpOn = new Set(preset.mcp);
  const agentsOff = new Set(preset.agentsOff || []);
  const memoryOff = new Set(preset.memoryOff || []);

  for (const p of inv.plugins) {
    const on = pluginsOn.has(p.id);
    plan.enabledPlugins[p.id] = on;
    if (!on) continue; // plugin coupé : rien de lui n'est chargé
    for (const s of p.skills) if (pluginOff.has(s.fullName)) plan.deny.push('Skill(' + s.fullName + ')');
    for (const a of p.agents || []) if (pluginOff.has('agent:' + a.name)) plan.deny.push('Agent(' + a.name + ')');
    for (const m of p.mcp || []) if (pluginOff.has('mcp:' + m.fullName)) plan.deniedMcpServers.push({ serverName: m.fullName });
  }
  for (const s of allSkills(inv)) {
    plan.skillOverrides[s.name] = skillsOn.has(s.name) ? 'on' : 'off';
  }
  for (const m of inv.mcp) {
    const on = mcpOn.has(m.name);
    if (m.scope === 'project') (on ? plan.enabledMcpjsonServers : plan.disabledMcpjsonServers).push(m.name);
    else if (!on) plan.deniedMcpServers.push({ serverName: m.name }); // le serveur n'est même pas lancé
  }
  for (const a of inv.agents || []) if (agentsOff.has(a.name)) plan.deny.push('Agent(' + a.name + ')');
  for (const f of inv.memory || []) if (memoryOff.has(f.key)) plan.claudeMdExcludes.push(f.path.split(path.sep).join('/'));
  // Coffres Obsidian : ouverts à Claude comme dossiers en plus (équivalent de --add-dir).
  // Rien n'est « coupé » ici : un coffre non choisi n'est simplement pas ouvert.
  for (const dir of preset.vaults || []) {
    if (plan.additionalDirectories.includes(dir)) continue;
    if (isDir(dir)) plan.additionalDirectories.push(dir);
    else plan.warnings.push('Coffre introuvable, ignoré : ' + dir);
  }
  for (const k of LIST_KEYS) plan[k] = uniq(plan[k]);
  return plan;
}

const keyOf = (x) => (typeof x === 'string' ? x : JSON.stringify(x));
const uniq = (list) => { const seen = new Set(); return list.filter((x) => !seen.has(keyOf(x)) && seen.add(keyOf(x))); };
function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }

// Toutes les skills réglables par skillOverrides (perso, projet, claude.ai, intégrées).
function allSkills(inv) {
  return [...(inv.builtinSkills || []), ...(inv.syncedSkills || []), ...inv.userSkills, ...inv.projectSkills];
}

// Où va chaque liste : dans permissions ou à la racine des réglages.
const IN_PERMISSIONS = new Set(['deny', 'additionalDirectories']);

// Réglages pour une session seule (option --settings) : aucun fichier du projet n'est touché.
function sessionSettings(plan) {
  const s = { enabledPlugins: plan.enabledPlugins, skillOverrides: plan.skillOverrides };
  for (const k of LIST_KEYS) {
    if (!plan[k].length) continue;
    if (IN_PERMISSIONS.has(k)) (s.permissions = s.permissions || {})[k] = plan[k];
    else s[k] = plan[k];
  }
  return s;
}

// Résumé en clair : ce qui reste actif et ce qui est coupé, par catégorie.
function summarize(plan, inv) {
  const cats = ['plugins', 'skills', 'mcp', 'agents', 'memory'];
  const on = { vaults: plan.additionalDirectories.slice() };
  const off = { vaults: [] };
  for (const c of cats) { on[c] = []; off[c] = []; }
  for (const [id, v] of Object.entries(plan.enabledPlugins)) (v ? on : off).plugins.push(id);
  for (const [n, v] of Object.entries(plan.skillOverrides)) (v === 'on' ? on : off).skills.push(n);
  const denied = new Set(plan.deny);
  const mcpDenied = new Set(plan.deniedMcpServers.map((x) => x.serverName));
  const pluginsOn = inv.plugins.filter((p) => plan.enabledPlugins[p.id]);
  for (const p of pluginsOn) {
    for (const s of p.skills) if (denied.has('Skill(' + s.fullName + ')')) off.skills.push(s.fullName);
    for (const a of p.agents || []) (denied.has('Agent(' + a.name + ')') ? off : on).agents.push(a.name);
    for (const m of p.mcp || []) (mcpDenied.has(m.fullName) ? off : on).mcp.push(m.fullName);
  }
  const mcpOff = new Set([...plan.disabledMcpjsonServers, ...mcpDenied]);
  for (const m of inv.mcp) (mcpOff.has(m.name) ? off : on).mcp.push(m.name);
  for (const a of inv.agents || []) (denied.has('Agent(' + a.name + ')') ? off : on).agents.push(a.name);
  const excluded = new Set(plan.claudeMdExcludes);
  for (const f of inv.memory || []) (excluded.has(f.path.split(path.sep).join('/')) ? off : on).memory.push(f.key);
  return { on, off };
}

// === [fusion pure] ===
// Pose le plan sur un objet de réglages. Renvoie le nouvel objet et la trace pour annuler.
// Pour les listes, seuls les éléments ajoutés par Loadout sont notés : ceux de l'utilisateur ne sont jamais retirés.
function applyToObject(settings, plan) {
  const s = JSON.parse(JSON.stringify(settings || {}));
  const record = { previous: { enabledPlugins: {}, skillOverrides: {} }, added: {} };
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
  s.permissions = s.permissions && typeof s.permissions === 'object' ? s.permissions : {};
  for (const k of LIST_KEYS) {
    record.added[k] = [];
    const items = plan[k] || [];
    if (!items.length) continue;
    const holder = IN_PERMISSIONS.has(k) ? s.permissions : s;
    const list = Array.isArray(holder[k]) ? holder[k].slice() : [];
    const have = new Set(list.map(keyOf));
    for (const it of items) if (!have.has(keyOf(it))) { list.push(it); record.added[k].push(it); }
    holder[k] = list;
  }
  if (!Object.keys(s.permissions).length) delete s.permissions;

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
  const added = record.added || {};
  for (const k of LIST_KEYS) {
    const holder = IN_PERMISSIONS.has(k) ? s.permissions : s;
    const items = new Set((added[k] || []).map(keyOf));
    if (!holder || !Array.isArray(holder[k]) || !items.size) continue;
    holder[k] = holder[k].filter((x) => !items.has(keyOf(x)));
    if (!holder[k].length) delete holder[k];
  }
  if (s.permissions && !Object.keys(s.permissions).length) delete s.permissions;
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
