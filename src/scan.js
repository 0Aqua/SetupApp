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

function listSkills(skillsDir) {
  let entries = [];
  try { entries = fs.readdirSync(skillsDir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const head = readSkillHeader(path.join(skillsDir, e.name, 'SKILL.md'), e.name);
    if (head) out.push(head);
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
    const skills = inst && inst.installPath ? listSkills(path.join(inst.installPath, 'skills')) : [];
    out.push({
      id,
      name: short,
      version: inst && inst.version,
      enabledByUser: enabled[id] !== false,
      skills: skills.map((s) => ({ ...s, fullName: short + ':' + s.name })),
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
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
  return out;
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
    projectSkills: projectDir ? listSkills(path.join(projectDir, '.claude', 'skills')) : [],
    mcp: listMcp(projectDir),
  };
}

module.exports = { scan, knownProjects, readJson, claudeDir, claudeJsonPath, readSkillHeader };
