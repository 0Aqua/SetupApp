// Presets : lecture/écriture de la liste des presets de l'utilisateur
// (~/.claude-loadout/presets.json) et détection du preset adapté à un projet.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

// === [stockage] ===
function storeDir() {
  return process.env.LOADOUT_HOME || path.join(os.homedir(), '.claude-loadout');
}
function storeFile() { return path.join(storeDir(), 'presets.json'); }

// Modèles de départ : listes vides (on ne connaît pas encore les skills de l'utilisateur),
// mais signaux de détection et mots-clés déjà remplis.
const COLORS = ['vert', 'bleu', 'violet', 'orange', 'rose', 'gris'];
const STARTERS = [
  { id: 'roblox', color: 'vert', name: 'Roblox', description: 'Jeux Roblox (Luau, Rojo).',
    detect: ['default.project.json', '*.rbxl', '*.rbxlx', 'wally.toml', 'rokit.toml', 'aftman.toml', 'selene.toml', '*.luau'],
    keywords: ['roblox', 'luau', 'rojo', 'game', 'jeu'] },
  { id: 'art', color: 'rose', name: 'Art et design', description: 'Dessin, interface, images, sans IA slop.',
    detect: ['*.psd', '*.kra', '*.blend', '*.aseprite', '*.fig'],
    keywords: ['design', 'art', 'image', 'svg', 'ui', 'style', 'visual'] },
  { id: 'web', color: 'bleu', name: 'Web', description: 'Sites et applis web.',
    detect: ['package.json', 'index.html', 'vite.config.*', 'next.config.*'],
    keywords: ['web', 'react', 'html', 'css', 'frontend', 'site'] },
  { id: 'minimal', color: 'gris', name: 'Minimal', description: "Presque rien d'actif : conversations légères.",
    detect: [], keywords: [] },
];

function normalize(p) {
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);
  const id = String(p.id || p.name || 'preset').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset';
  return {
    id, name: String(p.name || id), description: String(p.description || ''),
    plugins: list(p.plugins), skills: list(p.skills), pluginSkillsOff: list(p.pluginSkillsOff), mcp: list(p.mcp), vaults: list(p.vaults),
    agentsOff: list(p.agentsOff), memoryOff: list(p.memoryOff),
    detect: list(p.detect), keywords: list(p.keywords),
    color: COLORS.includes(p.color) ? p.color : 'vert',
  };
}

function loadPresets() {
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), 'utf8'));
    return (data.presets || []).map(normalize);
  } catch {
    // Les skills intégrées restent actives au départ, sauf dans « Minimal ».
    const builtins = require('./scan').BUILTIN_SKILLS.map((b) => b.name);
    return STARTERS.map((s) => normalize({ ...s, plugins: [], skills: s.id === 'minimal' ? [] : builtins, pluginSkillsOff: [], mcp: [], vaults: [], agentsOff: [], memoryOff: [] }));
  }
}

function savePresets(presets) {
  fs.mkdirSync(storeDir(), { recursive: true });
  const clean = presets.map(normalize);
  const ids = new Set();
  for (const p of clean) {
    if (ids.has(p.id)) throw new Error('Deux presets ont le même identifiant : ' + p.id);
    ids.add(p.id);
  }
  fs.writeFileSync(storeFile(), JSON.stringify({ version: 1, presets: clean }, null, 2) + '\n');
  return clean;
}

// === [détection] ===
function globToRegex(glob) {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp('^' + esc + '$', 'i');
}

// Liste les noms de fichiers du projet (2 niveaux, sans node_modules ni dossiers cachés).
function projectFileNames(dir, depth = 2) {
  const names = [];
  const walk = (d, level) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      names.push(e.name);
      if (e.isDirectory() && level < depth) walk(path.join(d, e.name), level + 1);
    }
  };
  walk(dir, 0);
  return names;
}

// Renvoie les presets qui correspondent au projet, du plus probable au moins probable.
function suggestPresets(projectDir, presets) {
  if (!projectDir) return [];
  const names = projectFileNames(projectDir);
  return presets.map((p) => {
    const hits = p.detect.filter((g) => names.some((n) => globToRegex(g).test(n)));
    return { id: p.id, hits };
  }).filter((s) => s.hits.length).sort((a, b) => b.hits.length - a.hits.length);
}

module.exports = { COLORS, loadPresets, savePresets, suggestPresets, normalize, storeFile, globToRegex };
