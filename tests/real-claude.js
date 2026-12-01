// Vérification avec le VRAI Claude Code (pas lancé par `node tests/run.js`) : `node tests/real-claude.js`.
// Monte un faux compte (plugin, skills, agents, serveurs MCP, CLAUDE.md, coffre), applique un preset avec Loadout,
// lance `claude -p` vers un faux serveur d'API qui enregistre la requête, puis cherche chaque élément dans
// ce que le modèle reçoit vraiment (consignes, outils, listes de skills). Vérifie aussi quels serveurs MCP démarrent.
// Il faut `claude` installé. Aucun appel réseau : tout reste sur la machine.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'loadout-real-'));
const home = path.join(tmp, 'home');
const cfg = path.join(home, '.claude');
const proj = path.join(tmp, 'projet');
const vault = path.join(tmp, 'Coffre');
const marks = path.join(tmp, 'marks');
const w = (file, content) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2)); };
const skill = (dir, name, desc) => w(path.join(dir, name, 'SKILL.md'), '---\nname: ' + name + '\ndescription: ' + desc + '\n---\nCorps de ' + name + '\n');

// === [faux compte] ===
function setup() {
  // Serveur MCP minimal : note qu'il a démarré, expose un outil « outil_<nom> ».
  const mcp = path.join(tmp, 'mcp.js');
  w(mcp, `const fs=require('fs');const n=process.argv[2];fs.mkdirSync(${JSON.stringify(marks)},{recursive:true});fs.writeFileSync(${JSON.stringify(marks)}+'/mcp-'+n,'');
let buf='';process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+1);if(!l.trim())continue;const m=JSON.parse(l);if(m.id===undefined)continue;
const res=m.method==='initialize'?{protocolVersion:m.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:n,version:'1'}}:m.method==='tools/list'?{tools:[{name:'outil_'+n,description:'ZZ-mcp-'+n,inputSchema:{type:'object',properties:{}}}]}:{};
process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:res})+'\\n');}});`);
  const server = (n) => ({ type: 'stdio', command: process.execPath, args: [mcp, n] });

  // Plugin installé depuis un marché local, avec 2 skills, un agent et un serveur MCP.
  const mk = path.join(tmp, 'marche');
  w(path.join(mk, '.claude-plugin', 'marketplace.json'), { name: 'marche', owner: { name: 't' }, plugins: [{ name: 'plug', source: './plug' }, { name: 'plugoff', source: './plugoff' }] });
  for (const p of ['plug', 'plugoff']) {
    w(path.join(mk, p, '.claude-plugin', 'plugin.json'), { name: p, version: '1.0.0', description: 'plugin ' + p });
    skill(path.join(mk, p, 'skills'), p + '-a', 'ZZ-' + p + '-a');
    skill(path.join(mk, p, 'skills'), p + '-b', 'ZZ-' + p + '-b');
    w(path.join(mk, p, 'agents', p + '-agent.md'), '---\nname: ' + p + '-agent\ndescription: ZZ-agent-' + p + '\n---\nx\n');
    w(path.join(mk, p, '.mcp.json'), { mcpServers: { [p + 'srv']: server(p + 'srv') } });
  }
  const cli = (...a) => execFileSync('claude', a, { env: env(), stdio: 'pipe' });
  cli('plugin', 'marketplace', 'add', mk);
  cli('plugin', 'install', 'plug@marche');
  cli('plugin', 'install', 'plugoff@marche');

  skill(path.join(cfg, 'skills'), 'perso-on', 'ZZ-perso-on');
  skill(path.join(cfg, 'skills'), 'perso-off', 'ZZ-perso-off');
  skill(path.join(proj, '.claude', 'skills'), 'projet-off', 'ZZ-projet-off');
  w(path.join(cfg, 'agents', 'agent-off.md'), '---\nname: agent-off\ndescription: ZZ-agent-perso-off\n---\nx\n');
  w(path.join(cfg, 'agents', 'agent-on.md'), '---\nname: agent-on\ndescription: ZZ-agent-perso-on\n---\nx\n');
  w(path.join(cfg, 'CLAUDE.md'), 'ZZ-memo-perso\n');
  w(path.join(proj, 'CLAUDE.md'), 'ZZ-memo-projet\n');
  w(path.join(vault, 'CLAUDE.md'), 'ZZ-memo-coffre\n');
  w(path.join(proj, '.claude', 'rules', 'regle.md'), 'ZZ-memo-regle\n');
  w(path.join(proj, 'CLAUDE.local.md'), 'ZZ-memo-local\n');
  w(path.join(proj, '.claude', 'agents', 'agent-projet.md'), '---\nname: agent-projet\ndescription: ZZ-agent-projet\n---\nx\n');
  w(path.join(vault, 'note.md'), '# Note\n');
  const cj = JSON.parse(fs.readFileSync(path.join(cfg, '.claude.json'), 'utf8'));
  cj.mcpServers = { usron: server('usron'), usroff: server('usroff') };
  w(path.join(cfg, '.claude.json'), cj);
  w(path.join(proj, '.mcp.json'), { mcpServers: { prjon: server('prjon'), prjoff: server('prjoff') } });
}

function env(extra) {
  return { PATH: process.env.PATH, HOME: home, CLAUDE_CONFIG_DIR: cfg, ANTHROPIC_API_KEY: 'sk-ant-test', ...extra };
}

// === [capture] ===
// Lance claude -p vers un faux serveur ; renvoie le corps de la première requête au modèle (texte brut).
async function capture(args = []) {
  fs.rmSync(marks, { recursive: true, force: true });
  let body = null;
  const srv = http.createServer((q, r) => {
    let b = '';
    q.on('data', (d) => { b += d; });
    q.on('end', () => {
      if (body === null && q.url.startsWith('/v1/messages') && !q.url.includes('count_tokens')) body = b;
      r.writeHead(400, { 'content-type': 'application/json' });
      r.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'capture' } }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const child = spawn('claude', ['-p', 'bonjour', '--max-turns', '1', ...args], {
    cwd: proj, env: env({ ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + srv.address().port }), stdio: ['ignore', 'ignore', 'ignore'],
  });
  await new Promise((r) => { const t = setTimeout(() => child.kill(), 90000); child.on('exit', () => { clearTimeout(t); r(); }); });
  srv.close();
  const started = fs.existsSync(marks) ? fs.readdirSync(marks).map((f) => f.replace(/^mcp-/, '')) : [];
  return { body: body || '', started };
}

module.exports = { setup, capture, tmp, home, cfg, proj, vault, env };

// === [scénario] ===
// Sans variable : vérification complète (preset appliqué au projet, puis même preset en mode session).
// LOADOUT_PRESET / LOADOUT_EXTRA / LOADOUT_CJ : essais à la main, affiche ce que le modèle reçoit.
if (require.main === module) (async () => {
  process.env.CLAUDE_CONFIG_DIR = cfg;
  process.env.LOADOUT_HOME = path.join(tmp, 'store');
  process.env.CLAUDE_DESKTOP_CONFIG = path.join(tmp, 'aucun.json');
  process.env.OBSIDIAN_CONFIG = path.join(tmp, 'obsidian.json');
  w(process.env.OBSIDIAN_CONFIG, { vaults: { a: { path: vault } } });
  setup();
  const { scan } = require('../src/scan');
  const applier = require('../src/apply');
  const { normalize } = require('../src/presets');
  const inv = scan(proj);
  const report = ({ body, started }) => ({ found: [...new Set(body.match(/ZZ-[a-z-]+|outil_[a-z]+/g) || [])].sort(), started: started.sort(), vault: body.includes(vault) });
  const done = (code) => { if (process.env.LOADOUT_KEEP) console.log(tmp); else fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code); };

  const manual = process.env.LOADOUT_PRESET || process.env.LOADOUT_EXTRA || process.env.LOADOUT_CJ;
  if (manual) {
    const sub = (t) => JSON.parse((t || '{}').split('VAULT').join(vault).split('PROJ').join(proj).split('CFG').join(cfg));
    if (process.env.LOADOUT_PRESET) applier.apply(proj, normalize({ ...sub(process.env.LOADOUT_PRESET), name: 'Test' }), inv, 'local');
    if (process.env.LOADOUT_EXTRA) {
      const f = path.join(proj, '.claude', 'settings.local.json');
      w(f, { ...(fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}), ...sub(process.env.LOADOUT_EXTRA) });
    }
    if (process.env.LOADOUT_CJ) {
      const f = path.join(cfg, '.claude.json');
      const cj = JSON.parse(fs.readFileSync(f, 'utf8'));
      cj.projects = cj.projects || {};
      cj.projects[proj] = { ...(cj.projects[proj] || {}), ...sub(process.env.LOADOUT_CJ) };
      w(f, cj);
    }
    const cap = await capture();
    if (process.env.LOADOUT_DUMP) fs.writeFileSync(process.env.LOADOUT_DUMP, cap.body);
    console.log(JSON.stringify(report(cap), null, 1));
    return done(0);
  }

  // Preset : un plugin sur deux, avec une skill, son agent et son serveur coupés ; une skill perso sur deux ;
  // un serveur perso et un de .mcp.json sur deux ; un agent perso coupé ; CLAUDE.local.md et la règle coupés ; le coffre ouvert.
  const preset = normalize({ name: 'Vérif', plugins: ['plug@marche'], pluginSkillsOff: ['plug:plug-b', 'agent:plug:plug-agent', 'mcp:plugin:plug:plugsrv'],
    skills: ['perso-on'], mcp: ['usron', 'prjon'], agentsOff: ['agent-off'], memoryOff: ['projet:CLAUDE.local.md', 'projet:.claude/rules/regle.md'], vaults: [vault] });
  const expected = {
    found: ['ZZ-agent-perso-on', 'ZZ-agent-projet', 'ZZ-memo-perso', 'ZZ-memo-projet', 'ZZ-perso-on', 'ZZ-plug-a', 'ZZ-plug-b', 'outil_prjon', 'outil_usron'],
    started: ['prjon', 'usron'], vault: true,
  };
  const before = report(await capture());
  applier.apply(proj, preset, inv, 'local');
  const projet = report(await capture());
  applier.clear(proj);
  const after = report(await capture());
  const file = require('../src/launch').writeSessionSettings(preset, inv);
  const session = report(await capture(['--settings', file]));

  const errors = [];
  const same = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) errors.push(name + '\n  reçu   : ' + JSON.stringify(got) + '\n  attendu: ' + JSON.stringify(want)); };
  if (!before.found.length) errors.push('Rien capturé : claude ne s\'est pas lancé correctement.');
  same('preset appliqué au projet', projet, expected);
  same('mode session (--settings)', session, expected);
  same('après « Retirer », tout revient', after, before);
  console.log(errors.length ? errors.join('\n') : 'OK : chaque élément coupé est absent de ce que reçoit le modèle, chaque élément actif est présent'
    + ' (seule exception connue : ZZ-plug-b, skill seule dans un plugin actif, listée mais bloquée).');
  done(errors.length ? 1 : 0);
})();
