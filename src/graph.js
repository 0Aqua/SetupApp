// Graphe pour la vue Carte : chaque élément réglable devient un « nuage » avec ce qu'il contient
// (notes d'un coffre et leurs liens [[...]], fichiers d'une skill, contenu d'un plugin…), et les liens
// ont un sens : contient, lien entre notes, ou mention (un texte qui cite une skill, un agent, un serveur).
// Lecture seule, avec des plafonds pour rester rapide sur un gros coffre.
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_NOTES = 600;          // notes lues par coffre
const MAX_FILES = 10;           // fichiers montrés par skill
const MAX_TEXT = 200 * 1024;    // octets lus par fichier pour chercher des liens

function readText(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(Math.min(MAX_TEXT, fs.fstatSync(fd).size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    return buf.toString('utf8');
  } catch { return ''; }
}

// Fichiers d'un dossier (récursif, sans dossiers cachés), chemins relatifs avec « / ».
function walk(dir, max, filter) {
  const out = [];
  const go = (d, rel, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (out.length >= max) return;
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (depth < 8) go(path.join(d, e.name), r, depth + 1); }
      else if (!filter || filter(e.name)) out.push(r);
    }
  };
  go(dir, '', 0);
  return out;
}

// Liens d'une note Obsidian : [[cible]], [[cible|alias]], [[cible#titre]] et [texte](cible.md).
function noteLinks(text) {
  const out = [];
  for (const m of text.matchAll(/\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g)) out.push(m[1].trim());
  for (const m of text.matchAll(/\]\(([^)\s]+\.md)\)/g)) out.push(decodeURIComponent(m[1]).replace(/^\.\//, ''));
  return out;
}

function buildGraph(inv, extraVaults = []) {
  const nodes = [];
  const links = [];
  const ids = new Set();
  // owner : ce que l'on active ou coupe en cliquant (même clé que dans le preset).
  const node = (id, label, cat, group, owner, extra) => {
    if (ids.has(id)) return id;
    ids.add(id);
    nodes.push({ id, label, cat, group, owner, ...extra });
    return id;
  };
  const link = (s, t, kind) => { if (s !== t && ids.has(s) && ids.has(t)) links.push({ s, t, kind }); };
  const texts = []; // [id du nœud, texte] pour chercher les mentions

  // === [plugins] ===
  for (const pl of inv.plugins) {
    const g = 'plugin:' + pl.id;
    const owner = { kind: 'plugin', id: pl.id };
    const a = node(g, pl.name || pl.id, 'plugins', g, owner, { anchor: true, desc: pl.description });
    for (const s of pl.skills) {
      const sid = node('pskill:' + s.fullName, s.fullName, 'skills', g, { kind: 'pluginItem', key: s.fullName, plugin: pl.id }, { desc: s.description, pluginSkill: true });
      link(a, sid, 'contains');
      addSkillFiles(s, sid, g, { kind: 'pluginItem', key: s.fullName, plugin: pl.id });
    }
    for (const ag of pl.agents || []) {
      const id = node('pagent:' + ag.name, ag.name, 'agents', g, { kind: 'pluginItem', key: 'agent:' + ag.name, plugin: pl.id }, { desc: ag.description });
      link(a, id, 'contains');
      if (ag.file) texts.push([id, readText(ag.file)]);
    }
    for (const m of pl.mcp || []) {
      const id = node('pmcp:' + m.fullName, m.name, 'mcp', g, { kind: 'pluginItem', key: 'mcp:' + m.fullName, plugin: pl.id }, { desc: 'Serveur MCP du plugin' });
      link(a, id, 'contains');
    }
  }

  function addSkillFiles(s, sid, g, owner) {
    if (s.file) { texts.push([sid, readText(s.file)]); return; }
    if (!s.dir) return;
    texts.push([sid, readText(path.join(s.dir, 'SKILL.md'))]);
    for (const f of walk(s.dir, MAX_FILES + 1, (n) => n !== 'SKILL.md')) {
      const fid = node('file:' + s.dir + '/' + f, f, 'skills', g, owner, { file: true });
      link(sid, fid, 'contains');
    }
  }

  // === [skills] ===
  const skillGroups = [['userSkills', 'Skills perso'], ['projectSkills', 'Skills du projet'], ['syncedSkills', 'Skills de claude.ai'], ['builtinSkills', 'Skills intégrées']];
  for (const [key, label] of skillGroups) {
    const list = inv[key] || [];
    if (!list.length) continue;
    const g = 'group:' + key;
    const a = node(g, label, 'skills', g, null, { anchor: true, folder: true });
    for (const s of list) {
      const owner = { kind: 'skill', name: s.name };
      const sid = node('skill:' + s.name, s.name, 'skills', g, owner, { desc: s.description });
      link(a, sid, 'contains');
      addSkillFiles(s, sid, g, owner);
    }
  }

  // === [serveurs MCP, agents, instructions] ===
  if (inv.mcp.length) {
    const a = node('group:mcp', 'Serveurs MCP', 'mcp', 'group:mcp', null, { anchor: true, folder: true });
    for (const m of inv.mcp) link(a, node('mcp:' + m.name, m.name, 'mcp', 'group:mcp', { kind: 'mcp', name: m.name }, { desc: m.scope }), 'contains');
  }
  if ((inv.agents || []).length) {
    const a = node('group:agents', 'Agents', 'agents', 'group:agents', null, { anchor: true, folder: true });
    for (const ag of inv.agents) {
      const id = node('agent:' + ag.name, ag.name, 'agents', 'group:agents', { kind: 'agent', name: ag.name }, { desc: ag.description });
      link(a, id, 'contains');
      if (ag.file) texts.push([id, readText(ag.file)]);
    }
  }
  if ((inv.memory || []).length) {
    const a = node('group:memory', 'Instructions', 'memory', 'group:memory', null, { anchor: true, folder: true });
    for (const f of inv.memory) {
      const id = node('mem:' + f.key, f.rel, 'memory', 'group:memory', { kind: 'memory', key: f.key }, { desc: f.description });
      link(a, id, 'contains');
      texts.push([id, readText(f.path)]);
    }
  }

  // === [coffres obsidian] ===
  const vaults = [...inv.vaults.map((v) => v.path), ...extraVaults.filter((v) => !inv.vaults.some((x) => x.path === v))];
  for (const vp of vaults) {
    const g = 'vault:' + vp;
    const owner = { kind: 'vault', path: vp };
    const a = node(g, path.basename(vp), 'vaults', g, owner, { anchor: true, desc: vp });
    const files = walk(vp, MAX_NOTES + 1, (n) => n.endsWith('.md'));
    const truncated = files.length > MAX_NOTES;
    const byName = new Map();
    const noteIds = [];
    for (const rel of files.slice(0, MAX_NOTES)) {
      const id = node('note:' + vp + '/' + rel, rel.replace(/\.md$/, '').split('/').pop(), 'vaults', g, owner, { note: true, desc: rel });
      byName.set(rel.replace(/\.md$/, '').toLowerCase(), id);
      byName.set(path.basename(rel, '.md').toLowerCase(), byName.get(path.basename(rel, '.md').toLowerCase()) || id);
      noteIds.push([id, rel]);
    }
    let linked = new Set();
    for (const [id, rel] of noteIds) {
      const text = readText(path.join(vp, ...rel.split('/')));
      for (const target of noteLinks(text)) {
        const t = byName.get(target.replace(/\.md$/, '').toLowerCase()) || byName.get(path.basename(target, '.md').toLowerCase());
        if (t) { link(id, t, 'note'); linked.add(id); linked.add(t); }
      }
      texts.push([id, text]);
    }
    // Le coffre tient ses notes ; les notes sans lien restent attachées à lui (comme des orphelines dans Obsidian).
    for (const [id] of noteIds) link(a, id, linked.has(id) ? 'vaultSoft' : 'contains');
    if (truncated) nodes.find((n) => n.id === a).truncated = MAX_NOTES;
  }

  // === [mentions] ===
  // Un texte qui cite le nom d'une skill, d'un agent, d'un serveur ou d'un plugin (mot entier, 4 lettres et plus).
  // Exclus : skills intégrées (noms courants : loop, init…), coffres (noms courants : Journal…),
  // et les paires déjà reliées (une skill cite souvent son propre plugin).
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const targets = [];
  for (const n of nodes) {
    if (n.file || n.note || n.folder || n.group === 'group:builtinSkills' || n.cat === 'vaults') continue;
    const names = [n.label];
    if (n.label.includes(':')) names.push(n.label.split(':').pop());
    for (const name of names) {
      if (name.length < 4) continue;
      targets.push({ id: n.id, group: n.group, low: name.toLowerCase(), re: new RegExp('(^|[^\\w-])' + esc(name) + '($|[^\\w-])', 'i') });
    }
  }
  const groupOf = new Map(nodes.map((n) => [n.id, n.group]));
  const seen = new Set(links.flatMap((l) => [l.s + '>' + l.t, l.t + '>' + l.s]));
  for (const [from, text] of texts) {
    if (!text) continue;
    const low = text.toLowerCase();
    for (const t of targets) {
      if (t.id === from || seen.has(from + '>' + t.id) || t.id === groupOf.get(from) || t.group === groupOf.get(from)) continue;
      if (!low.includes(t.low) || !t.re.test(text)) continue;
      seen.add(from + '>' + t.id); seen.add(t.id + '>' + from);
      link(from, t.id, 'mention');
    }
  }
  return { nodes, links };
}

module.exports = { buildGraph, noteLinks };
