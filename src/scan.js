// Inventaire : lit ce que Claude Code a d'installé (plugins, skills, serveurs MCP)
// pour l'utilisateur et pour un projet donné. Lecture seule, ne modifie rien.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

// === [chemins] ===
function claudeDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}
function claudeJsonPath() {
  return process.env.CLAUDE_CONFIG_DIR
    ? path.join(process.env.CLAUDE_CONFIG_DIR, '.claude.json')
    : path.join(os.homedir(), '.claude.json');
}

// Config de l'app Claude Desktop : ses serveurs MCP sont aussi chargés dans l'onglet Code.
function desktopConfigPath() {
  if (process.env.CLAUDE_DESKTOP_CONFIG) return process.env.CLAUDE_DESKTOP_CONFIG;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Claude', 'claude_desktop_config.json');
}

// Config d'Obsidian (liste des coffres) : obsidian.json selon le système (Flatpak et Snap compris sous Linux).
function obsidianConfigPaths() {
  if (process.env.OBSIDIAN_CONFIG) return [process.env.OBSIDIAN_CONFIG];
  const h = os.homedir();
  if (process.platform === 'win32') return [path.join(process.env.APPDATA || path.join(h, 'AppData', 'Roaming'), 'obsidian', 'obsidian.json')];
  if (process.platform === 'darwin') return [path.join(h, 'Library', 'Application Support', 'obsidian', 'obsidian.json')];
  return [path.join(process.env.XDG_CONFIG_HOME || path.join(h, '.config'), 'obsidian', 'obsidian.json'),
    path.join(h, '.var', 'app', 'md.obsidian.Obsidian', 'config', 'obsidian', 'obsidian.json'),
    path.join(h, 'snap', 'obsidian', 'current', '.config', 'obsidian', 'obsidian.json')];
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// === [skills] ===
// Lit le nom et la description dans l'en-tête YAML d'un SKILL.md (forme simple).
function readSkillHeader(file, dirName) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const head = m ? m[1] : '';
  const lines = head.split(/\r?\n/);
  const field = (key) => {
    const i = lines.findIndex((l) => l.startsWith(key + ':'));
    if (i < 0) return '';
    let v = lines[i].slice(key.length + 1).trim();
    if (/^[>|]-?$/.test(v)) {
      // valeur sur plusieurs lignes indentées
      const parts = [];
      for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) parts.push(lines[j].trim());
      v = parts.join(' ');
    }
    return v.replace(/^["']|["']$/g, '');
  };
  return { name: field('name') || dirName, description: field('description') };
}

// Commandes d'un plugin (commands/*.md) : Claude les voit comme des skills « plugin:nom ».
function listCommands(dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => {
    const name = e.name.slice(0, -3);
    const head = readSkillHeader(path.join(dir, e.name), name) || {};
    return { name, title: name, description: head.description || '', command: true };
  });
}

// Skills + commandes d'un plugin installé dans `root`, nommées « prefixe:nom ».
function pluginSkills(root, prefix) {
  const list = [...listSkills(path.join(root, 'skills')), ...listCommands(path.join(root, 'commands'))];
  const seen = new Set();
  return list.filter((s) => !seen.has(s.name) && seen.add(s.name))
    .map((s) => ({ ...s, fullName: prefix + ':' + s.name })).sort((a, b) => a.name.localeCompare(b.name));
}

function listSkills(skillsDir) {
  let entries = [];
  try { entries = fs.readdirSync(skillsDir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const head = readSkillHeader(path.join(skillsDir, e.name, 'SKILL.md'), e.name);
    // Claude Code nomme une skill par son dossier (vérifié en vrai) ; l'en-tête sert seulement d'affichage.
    if (head) out.push({ name: e.name, title: head.name, description: head.description });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// === [plugins] ===
function listPlugins() {
  const dir = claudeDir();
  const installed = readJson(path.join(dir, 'plugins', 'installed_plugins.json'), {});
  const userSettings = readJson(path.join(dir, 'settings.json'), {});
  const enabled = userSettings.enabledPlugins || {};
  const out = [];
  for (const [id, installs] of Object.entries(installed.plugins || {})) {
    const inst = Array.isArray(installs) ? installs[0] : installs;
    const short = id.split('@')[0];
    const skills = inst && inst.installPath ? pluginSkills(inst.installPath, short) : [];
    out.push({
      id,
      name: short,
      version: inst && inst.version,
      enabledByUser: enabled[id] !== false,
      skills,
    });
  }
  for (const p of listSyncedPlugins()) out.push(p);
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

// Plugins synchronisés depuis claude.ai : ~/.claude/plugins/synced/<compte>/<uuid>/.claude-plugin/plugin.json
// Ils se coupent avec "<nom>@synced": false (vérifié en vrai).
function listSyncedPlugins() {
  const base = path.join(claudeDir(), 'plugins', 'synced');
  const out = [];
  for (const acc of subdirs(base)) {
    for (const dir of subdirs(path.join(base, acc))) {
      const root = path.join(base, acc, dir);
      const meta = readJson(path.join(root, '.claude-plugin', 'plugin.json'), null);
      if (!meta || !meta.name) continue;
      out.push({ id: meta.name + '@synced', name: meta.name, version: meta.version, source: 'claude.ai',
        description: meta.description || '', skills: pluginSkills(root, meta.name) });
    }
  }
  return out;
}

// Skills synchronisées depuis claude.ai : ~/.claude/skills/synced/<compte>/<nom>/SKILL.md
// Affichées « anthropic-skills:nom » par Claude, coupées par skillOverrides avec le nom seul (vérifié en vrai).
function listSyncedSkills() {
  const base = path.join(claudeDir(), 'skills', 'synced');
  const out = [];
  for (const acc of subdirs(base)) for (const s of listSkills(path.join(base, acc))) if (!out.some((x) => x.name === s.name)) out.push(s);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Skills livrées avec Claude Code (pas de fichier sur le disque). Liste indicative relevée sur Claude Code 2.1 ;
// une skill absente de ta version est simplement ignorée par Claude Code.
const BUILTIN_SKILLS = [
  ['code-review', 'Relecture du code modifié pour trouver des bugs'],
  ['security-review', 'Revue de sécurité des changements en cours'],
  ['simplify', 'Simplifie et nettoie le code modifié'],
  ['init', 'Crée un CLAUDE.md pour le projet'],
  ['loop', 'Relance une tâche à intervalle régulier'],
  ['run', 'Lance l\'appli du projet pour voir un changement'],
  ['claude-api', 'Référence de l\'API Claude et des SDK Anthropic'],
  ['update-config', 'Modifie les réglages de Claude Code (settings.json)'],
  ['keybindings-help', 'Personnalise les raccourcis clavier'],
  ['fewer-permission-prompts', 'Réduit les demandes d\'autorisation'],
  ['dataviz', 'Graphiques et visualisations de données'],
  ['artifact-design', 'Mise en page des artifacts (pages publiées)'],
  ['artifact-diagramming', 'Schémas dans les artifacts'],
  ['artifact-capabilities', 'Fonctions avancées des artifacts'],
  ['workflow-authoring', 'Écriture de workflows'],
  ['plugin-authoring', 'Création de mods et de plugins pour Claude'],
].map(([name, description]) => ({ name, description }));

function subdirs(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name); } catch { return []; }
}

// === [mcp] ===
function listMcp(projectDir) {
  const cj = readJson(claudeJsonPath(), {});
  const out = [];
  for (const name of Object.keys(cj.mcpServers || {})) out.push({ name, scope: 'user' });
  if (projectDir) {
    const proj = (cj.projects || {})[path.resolve(projectDir)] || {};
    for (const name of Object.keys(proj.mcpServers || {})) out.push({ name, scope: 'local' });
    const mcpJson = readJson(path.join(projectDir, '.mcp.json'), {});
    for (const name of Object.keys(mcpJson.mcpServers || {})) out.push({ name, scope: 'project' });
  }
  const desktop = readJson(desktopConfigPath(), {});
  for (const name of Object.keys(desktop.mcpServers || {})) if (!out.some((m) => m.name === name)) out.push({ name, scope: 'desktop' });
  return out;
}

// === [coffres obsidian] ===
// Coffres connus d'Obsidian (obsidian.json > vaults > {path}), seulement ceux qui existent encore.
function listVaults() {
  const out = [];
  for (const file of obsidianConfigPaths()) {
    const cfg = readJson(file, {});
    for (const v of Object.values(cfg.vaults || {})) {
      if (!v || typeof v.path !== 'string' || out.some((x) => x.path === v.path)) continue;
      try { if (!fs.statSync(v.path).isDirectory()) continue; } catch { continue; }
      out.push({ path: v.path, name: path.basename(v.path) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// === [projets connus] ===
// Les dossiers où Claude Code a déjà été lancé (clés de ~/.claude.json > projects).
function knownProjects() {
  const cj = readJson(claudeJsonPath(), {});
  return Object.keys(cj.projects || {}).filter((p) => {
    try { return fs.statSync(p).isDirectory(); } catch { return false; }
  }).sort();
}

function scan(projectDir) {
  return {
    plugins: listPlugins(),
    userSkills: listSkills(path.join(claudeDir(), 'skills')),
    syncedSkills: listSyncedSkills(),
    builtinSkills: BUILTIN_SKILLS,
    projectSkills: projectDir ? listSkills(path.join(projectDir, '.claude', 'skills')) : [],
    mcp: listMcp(projectDir),
    vaults: listVaults(),
  };
}

module.exports = { scan, knownProjects, BUILTIN_SKILLS, readJson, claudeDir, claudeJsonPath, readSkillHeader };
