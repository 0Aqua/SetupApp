// Petit serveur local (127.0.0.1 seulement) qui sert l'interface et son API.
// Protégé par un jeton aléatoire : une autre page web ne peut pas écrire dans tes fichiers.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { scan, knownProjects } = require('./scan');
const presets = require('./presets');
const applier = require('./apply');
const { buildGraph } = require('./graph');
const launcher = require('./launch');

const UI_DIR = path.join(__dirname, '..', 'ui');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) reject(new Error('Requête trop grosse')); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
  });
}

function projectArg(p) {
  if (!p) return null;
  const abs = path.resolve(String(p));
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new Error('Dossier introuvable : ' + abs);
  return abs;
}

function findPreset(id) {
  const p = presets.loadPresets().find((x) => x.id === id);
  if (!p) throw new Error('Preset inconnu : ' + id);
  return p;
}

// === [api] ===
async function handleApi(req, res, url) {
  const q = Object.fromEntries(url.searchParams);
  const body = req.method === 'POST' ? await readBody(req) : {};
  const route = req.method + ' ' + url.pathname;
  switch (route) {
    case 'GET /api/state': {
      const project = projectArg(q.project);
      const list = presets.loadPresets();
      return send(res, 200, {
        projects: knownProjects().map((p) => ({ path: p, status: applier.status(p) })),
        project,
        inventory: scan(project),
        presets: list,
        status: project ? applier.status(project) : null,
        suggestions: presets.suggestPresets(project, list),
        storeFile: presets.storeFile(),
        platform: process.platform,
      });
    }
    case 'POST /api/presets':
      return send(res, 200, { presets: presets.savePresets(body.presets || []) });
    case 'POST /api/preview': {
      const project = projectArg(body.project);
      // L'aperçu accepte un preset non encore enregistré (mise à jour en direct dans l'interface).
      const preset = body.presetData ? presets.normalize(body.presetData) : findPreset(body.preset);
      return send(res, 200, applier.preview(project, preset, scan(project), body.target));
    }
    case 'POST /api/apply': {
      const project = projectArg(body.project);
      return send(res, 200, applier.apply(project, findPreset(body.preset), scan(project), body.target));
    }
    case 'POST /api/launch': {
      const project = projectArg(body.project);
      return send(res, 200, launcher.launch(project, findPreset(body.preset), scan(project), { open: body.open !== false }));
    }
    case 'POST /api/graph': {
      const project = body.project ? projectArg(body.project) : null;
      const extra = Array.isArray(body.vaults) ? body.vaults.filter((v) => typeof v === 'string') : [];
      return send(res, 200, buildGraph(scan(project), extra));
    }
    case 'POST /api/clear':
      return send(res, 200, applier.clear(projectArg(body.project)));
    default:
      return send(res, 404, { error: 'Route inconnue' });
  }
}

function createServer() {
  const token = crypto.randomBytes(16).toString('hex');
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const host = (req.headers.host || '').split(':')[0];
    if (host !== '127.0.0.1' && host !== 'localhost') return send(res, 403, { error: 'Hôte refusé' });
    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-loadout-token'] !== token) return send(res, 403, { error: 'Jeton manquant' });
        return await handleApi(req, res, url);
      }
      const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
      const file = path.join(UI_DIR, name);
      if (!TYPES[path.extname(name)] || !fs.existsSync(file)) return send(res, 404, 'Introuvable', 'text/plain');
      if (name.endsWith('.woff2')) return send(res, 200, fs.readFileSync(file), TYPES['.woff2']);
      let content = fs.readFileSync(file, 'utf8');
      if (name === 'index.html') content = content.replace('__LOADOUT_TOKEN__', token);
      return send(res, 200, content, TYPES[path.extname(name)]);
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  });
  return { server, token };
}

module.exports = { createServer };
