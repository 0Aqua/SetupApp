// Tests de Loadout : `node tests/run.js`. Crée un faux ~/.claude dans un dossier temporaire.
// Sortie courte : OK ou la liste des erreurs.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'loadout-test-'));
const cfg = path.join(tmp, 'claude');
const proj = path.join(tmp, 'mon-jeu');
process.env.CLAUDE_CONFIG_DIR = cfg;
process.env.LOADOUT_HOME = path.join(tmp, 'store');
process.env.CLAUDE_DESKTOP_CONFIG = path.join(tmp, 'desktop.json');
process.env.OBSIDIAN_CONFIG = path.join(tmp, 'obsidian.json');
const vault = path.join(tmp, 'Notes Roblox');

// === [faux environnement] ===
const w = (file, content) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2)); };
const pluginDir = path.join(cfg, 'plugins', 'cache', 'outils', 'outils', '1.0.0');
w(path.join(cfg, 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'outils@market': [{ scope: 'user', installPath: pluginDir, version: '1.0.0' }], 'art@market': [{ scope: 'user', installPath: path.join(tmp, 'absent') }] } });
w(path.join(pluginDir, 'skills', 'deploy', 'SKILL.md'), '---\nname: deploy\ndescription: Déployer le site\n---\n');
w(path.join(pluginDir, 'skills', 'review', 'SKILL.md'), '---\nname: review\ndescription: >\n  Relire le code\n  ligne par ligne\n---\n');
w(path.join(cfg, 'settings.json'), { enabledPlugins: { 'outils@market': true } });
w(path.join(cfg, 'skills', 'luau-style', 'SKILL.md'), '---\nname: luau-style\ndescription: "Style Luau pour Roblox"\n---\n');
w(path.join(cfg, 'skills', 'dessin', 'SKILL.md'), '---\ndescription: Dessin sans IA slop\n---\n');
w(path.join(cfg, 'skills', 'hook-skill', 'SKILL.md'), '---\nname: autre-nom\ndescription: Nom de dossier différent\n---\n');
w(path.join(pluginDir, 'agents', 'testeur.md'), '---\nname: testeur\ndescription: Lance les tests\n---\n');
w(path.join(pluginDir, '.mcp.json'), { mcpServers: { outilsrv: {} } });
w(path.join(cfg, 'agents', 'relecteur.md'), '---\nname: relecteur\ndescription: Relit le code\n---\n');
w(path.join(cfg, 'CLAUDE.md'), '# Mes règles\nToujours en français\n');
w(path.join(proj, 'CLAUDE.local.md'), 'Notes perso du projet\n');
w(path.join(proj, '.claude', 'rules', 'style.md'), '---\npaths: src/**\n---\n# Style du code\n');
w(path.join(pluginDir, 'commands', 'publier.md'), '---\ndescription: Commande de publication\n---\n');
w(path.join(cfg, 'skills', 'synced', 'compte', 'morning', 'SKILL.md'), '---\nname: morning\ndescription: Brief du matin\n---\n');
w(path.join(cfg, 'plugins', 'synced', 'compte', 'uuid1', '.claude-plugin', 'plugin.json'), { name: 'md-tools', description: 'Outils CLAUDE.md', version: '1.0.0' });
w(path.join(cfg, 'plugins', 'synced', 'compte', 'uuid1', 'skills', 'improve', 'SKILL.md'), '---\nname: improve\ndescription: Améliore\n---\n');
w(process.env.CLAUDE_DESKTOP_CONFIG, { mcpServers: { blender: {}, github: {} } });
w(path.join(cfg, '.claude.json'), { mcpServers: { github: {}, figma: {} }, projects: { [proj]: { mcpServers: { local1: {} } } } });
w(process.env.OBSIDIAN_CONFIG, { vaults: { a1: { path: vault, ts: 1, open: true }, b2: { path: path.join(tmp, 'coffre-supprime'), ts: 2 } } });
w(path.join(vault, '.obsidian', 'app.json'), '{}');
w(path.join(vault, 'Index.md'), 'Voir [[Luau|le langage]] et [[Dossier/Caméra#réglages]].\n');
w(path.join(vault, 'Luau.md'), 'Style : [lien](Index.md). Skill luau-style.\n');
w(path.join(vault, 'Dossier', 'Caméra.md'), 'Rien.\n');
w(path.join(vault, 'Seule.md'), 'Sans lien.\n');
w(path.join(proj, '.mcp.json'), { mcpServers: { rojo: {}, db: {} } });
w(path.join(proj, 'default.project.json'), '{}');
w(path.join(proj, 'src', 'main.luau'), '');
const original = { permissions: { allow: ['Bash(npm test)'], deny: ['Read(.env)'] }, skillOverrides: { dessin: 'name-only' }, model: 'opus' };
w(path.join(proj, '.claude', 'settings.local.json'), original);

const { scan, knownProjects } = require('../src/scan');
const presets = require('../src/presets');
const applier = require('../src/apply');
const errors = [];
const test = async (name, fn) => { try { await fn(); } catch (e) { errors.push(name + ' : ' + e.message); } };
const readLocal = () => JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'settings.local.json'), 'utf8'));

(async () => {
  const inv = scan(proj);

  await test('inventaire', () => {
    assert.deepStrictEqual(inv.plugins.map((p) => p.id), ['art@market', 'md-tools@synced', 'outils@market']);
    assert.deepStrictEqual(inv.plugins[2].skills.map((s) => s.fullName), ['outils:deploy', 'outils:publier', 'outils:review']);
    assert.strictEqual(inv.plugins[2].skills[1].command, true);
    assert.strictEqual(inv.plugins[2].skills[2].description, 'Relire le code ligne par ligne');
    assert.deepStrictEqual(inv.plugins[1].skills.map((s) => s.fullName), ['md-tools:improve']);
    assert.deepStrictEqual(inv.userSkills.map((s) => s.name), ['dessin', 'hook-skill', 'luau-style']);
    assert.strictEqual(inv.userSkills[1].title, 'autre-nom');
    assert.strictEqual(inv.userSkills[2].description, 'Style Luau pour Roblox');
    assert.deepStrictEqual(inv.syncedSkills.map((s) => s.name), ['morning']);
    assert.ok(inv.builtinSkills.some((s) => s.name === 'code-review'));
    assert.deepStrictEqual(inv.mcp.map((m) => m.scope + ':' + m.name), ['user:github', 'user:figma', 'local:local1', 'project:rojo', 'project:db', 'desktop:blender']);
    assert.deepStrictEqual(knownProjects(), [proj]);
    assert.deepStrictEqual(inv.vaults, [{ path: vault, name: 'Notes Roblox' }]);
    assert.deepStrictEqual(inv.plugins[2].agents.map((a) => a.name), ['outils:testeur']);
    assert.deepStrictEqual(inv.plugins[2].mcp, [{ name: 'outilsrv', fullName: 'plugin:outils:outilsrv' }]);
    assert.deepStrictEqual(inv.agents.map((a) => a.scope + ':' + a.name), ['perso:relecteur']);
    assert.deepStrictEqual(inv.memory.map((m) => m.key), ['perso:CLAUDE.md', 'projet:CLAUDE.local.md', 'projet:.claude/rules/style.md']);
    assert.strictEqual(inv.memory[0].description, 'Mes règles');
    assert.strictEqual(inv.memory[2].description, 'Style du code');
  });

  const roblox = presets.normalize({ id: 'roblox', name: 'Roblox', plugins: ['outils@market'], pluginSkillsOff: ['outils:deploy', 'agent:outils:testeur', 'mcp:plugin:outils:outilsrv'], agentsOff: ['relecteur'], memoryOff: ['projet:CLAUDE.local.md'], skills: ['luau-style'], mcp: ['github', 'rojo'], vaults: [vault, path.join(tmp, 'absent')], detect: ['default.project.json', '*.luau', '*.psd'] });
  const art = presets.normalize({ id: 'art', name: 'Art', plugins: ['art@market'], skills: ['dessin'], mcp: ['figma'], detect: ['*.psd'] });

  await test('plan', () => {
    const plan = applier.computePlan(roblox, inv);
    assert.deepStrictEqual(plan.enabledPlugins, { 'art@market': false, 'md-tools@synced': false, 'outils@market': true });
    assert.strictEqual(plan.skillOverrides.dessin, 'off');
    assert.strictEqual(plan.skillOverrides['luau-style'], 'on');
    assert.strictEqual(plan.skillOverrides['hook-skill'], 'off');
    assert.strictEqual(plan.skillOverrides.morning, 'off');
    assert.strictEqual(plan.skillOverrides['code-review'], 'off');
    assert.deepStrictEqual(plan.deny.sort(), ['Agent(outils:testeur)', 'Agent(relecteur)', 'Skill(outils:deploy)']);
    assert.deepStrictEqual(plan.deniedMcpServers.map((x) => x.serverName).sort(), ['blender', 'figma', 'local1', 'plugin:outils:outilsrv']);
    assert.deepStrictEqual(plan.claudeMdExcludes, [path.join(proj, 'CLAUDE.local.md').split(path.sep).join('/')]);
    const sum = applier.summarize(plan, inv);
    assert.deepStrictEqual(sum.on.mcp, ['github', 'rojo']);
    assert.deepStrictEqual(sum.off.agents.sort(), ['outils:testeur', 'relecteur']);
    assert.deepStrictEqual(sum.off.memory, ['projet:CLAUDE.local.md']);
    assert.ok(sum.off.mcp.includes('plugin:outils:outilsrv'));
    assert.ok(sum.off.skills.includes('outils:deploy'));
    assert.deepStrictEqual(plan.enabledMcpjsonServers, ['rojo']);
    assert.deepStrictEqual(plan.disabledMcpjsonServers, ['db']);
    assert.deepStrictEqual(plan.additionalDirectories, [vault]);
    assert.ok(plan.warnings.some((x) => x.includes('absent')));
    assert.deepStrictEqual(sum.on.vaults, [vault]);
  });

  await test('appliquer garde les réglages existants', () => {
    applier.apply(proj, roblox, inv, 'local');
    const s = readLocal();
    assert.deepStrictEqual(s.permissions.allow, ['Bash(npm test)']);
    assert.ok(s.permissions.deny.includes('Read(.env)') && s.permissions.deny.includes('Skill(outils:deploy)'));
    assert.strictEqual(s.model, 'opus');
    assert.deepStrictEqual(s.permissions.additionalDirectories, [vault]);
    assert.strictEqual(s.skillOverrides.dessin, 'off');
    assert.strictEqual(applier.status(proj).preset, 'roblox');
    assert.ok(fs.existsSync(path.join(proj, '.claude', 'settings.local.json.loadout-backup')));
  });

  await test('changer de preset ne laisse pas de traces', () => {
    applier.apply(proj, art, inv, 'local');
    const s = readLocal();
    assert.ok(!s.permissions.deny.includes('Skill(outils:deploy)'));
    assert.ok(s.deniedMcpServers.some((x) => x.serverName === 'github'));
    assert.strictEqual(s.claudeMdExcludes, undefined);
    assert.strictEqual(s.permissions.additionalDirectories, undefined);
    assert.strictEqual(s.enabledPlugins['art@market'], true);
    assert.strictEqual(s.skillOverrides.dessin, 'on');
  });

  await test('retirer remet exactement le fichier d\'origine', () => {
    applier.clear(proj);
    assert.deepStrictEqual(readLocal(), original);
    assert.strictEqual(applier.status(proj), null);
  });

  await test('coffre déjà ouvert par l\'utilisateur : gardé au retrait', () => {
    const mine = { ...original, permissions: { ...original.permissions, additionalDirectories: [vault] } };
    w(path.join(proj, '.claude', 'settings.local.json'), mine);
    applier.apply(proj, roblox, inv, 'local');
    assert.deepStrictEqual(readLocal().permissions.additionalDirectories, [vault]);
    applier.clear(proj);
    assert.deepStrictEqual(readLocal(), mine);
    w(path.join(proj, '.claude', 'settings.local.json'), original);
  });

  await test('anciennes listes de l\'utilisateur gardées (deniedMcpServers, claudeMdExcludes)', () => {
    const mine = { ...original, deniedMcpServers: [{ serverName: 'figma' }], claudeMdExcludes: ['**/autre.md'] };
    w(path.join(proj, '.claude', 'settings.local.json'), mine);
    applier.apply(proj, roblox, inv, 'local');
    assert.strictEqual(readLocal().deniedMcpServers.filter((x) => x.serverName === 'figma').length, 1);
    applier.clear(proj);
    assert.deepStrictEqual(readLocal(), mine);
    w(path.join(proj, '.claude', 'settings.local.json'), original);
  });

  await test('mode partagé écrit settings.json', () => {
    const r = applier.apply(proj, roblox, inv, 'shared');
    assert.strictEqual(r.file, path.join('.claude', 'settings.json'));
    applier.clear(proj);
    assert.strictEqual(fs.existsSync(path.join(proj, '.claude', 'settings.json')), false);
  });

  await test('JSON cassé : rien n\'est écrit', () => {
    const f = path.join(proj, '.claude', 'settings.local.json');
    fs.writeFileSync(f, '{ cassé');
    assert.throws(() => applier.apply(proj, roblox, inv, 'local'), /illisible/);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), '{ cassé');
    assert.strictEqual(applier.status(proj), null);
    w(f, original);
  });

  await test('session seule : fichier --settings, projet intact', () => {
    const before = fs.readFileSync(path.join(proj, '.claude', 'settings.local.json'), 'utf8');
    const r = require('../src/launch').launch(proj, roblox, inv, { open: false });
    const s = JSON.parse(fs.readFileSync(r.file, 'utf8'));
    assert.strictEqual(s.enabledPlugins['outils@market'], true);
    assert.deepStrictEqual(s.disabledMcpjsonServers, ['db']);
    assert.ok(s.deniedMcpServers.some((x) => x.serverName === 'figma'));
    assert.strictEqual(s.claudeMdExcludes.length, 1);
    assert.deepStrictEqual(s.permissions.additionalDirectories, [vault]);
    assert.ok(r.command.includes('claude --settings') && r.command.includes(proj));
    assert.strictEqual(r.opened, false);
    assert.strictEqual(fs.readFileSync(path.join(proj, '.claude', 'settings.local.json'), 'utf8'), before);
  });

  await test('graphe : nuages, liens entre notes, mentions', () => {
    const { buildGraph } = require('../src/graph');
    const g = buildGraph(scan(proj));
    const has = (s, t, kind) => g.links.some((l) => l.s.endsWith(s) && l.t.endsWith(t) && l.kind === kind);
    const notes = g.nodes.filter((n) => n.note).map((n) => n.label).sort();
    assert.deepStrictEqual(notes, ['Caméra', 'Index', 'Luau', 'Seule']);
    assert.ok(has('Index.md', 'Luau.md', 'note') && has('Index.md', 'Caméra.md', 'note') && has('Luau.md', 'Index.md', 'note'));
    assert.ok(has('Notes Roblox', 'Seule.md', 'contains'), 'note sans lien rattachée au coffre');
    assert.ok(has('Luau.md', 'skill:luau-style', 'mention'), 'une note qui cite une skill');
    assert.ok(g.nodes.find((n) => n.id === 'plugin:outils@market').anchor);
    assert.ok(has('plugin:outils@market', 'pagent:outils:testeur', 'contains'));
    assert.ok(g.links.every((l) => g.nodes.some((n) => n.id === l.s) && g.nodes.some((n) => n.id === l.t)));
  });

  await test('détection et stockage des presets', () => {
    const sug = presets.suggestPresets(proj, [roblox, art]);
    assert.deepStrictEqual(sug, [{ id: 'roblox', hits: ['default.project.json', '*.luau'] }]);
    const starters = presets.loadPresets();
    assert.ok(starters.find((p) => p.id === 'roblox').skills.includes('code-review'));
    assert.deepStrictEqual(starters.find((p) => p.id === 'minimal').skills, []);
    assert.strictEqual(starters.find((p) => p.id === 'art').color, 'rose');
    presets.savePresets([roblox, art]);
    assert.deepStrictEqual(presets.loadPresets().map((p) => p.id), ['roblox', 'art']);
    assert.throws(() => presets.savePresets([roblox, roblox]), /même identifiant/);
  });

  await test('serveur : jeton obligatoire et API', async () => {
    const { createServer } = require('../src/server');
    const { server, token } = createServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + server.address().port;
    try {
      assert.strictEqual((await fetch(base + '/api/state')).status, 403);
      const html = await (await fetch(base + '/')).text();
      assert.ok(html.includes(token));
      const st = await (await fetch(base + '/api/state?project=' + encodeURIComponent(proj), { headers: { 'X-Loadout-Token': token } })).json();
      assert.strictEqual(st.suggestions[0].id, 'roblox');
      const prev = await (await fetch(base + '/api/preview', { method: 'POST', headers: { 'X-Loadout-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ project: proj, preset: 'roblox', target: 'local' }) })).json();
      assert.strictEqual(prev.after.skillOverrides['luau-style'], 'on');
      assert.deepStrictEqual(readLocal(), original);
      const live = await (await fetch(base + '/api/preview', { method: 'POST', headers: { 'X-Loadout-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ project: proj, presetData: { name: 'Brouillon', skills: ['dessin'] }, target: 'local' }) })).json();
      assert.strictEqual(live.after.skillOverrides.dessin, 'on');
      assert.ok(live.summary.off.plugins.includes('outils@market'));
      assert.strictEqual(st.projects[0].path, proj);
      assert.strictEqual((await fetch(base + '/view.js')).status, 200);
      const font = await fetch(base + '/bricolage.woff2');
      assert.strictEqual(font.headers.get('content-type'), 'font/woff2');
      assert.ok((await font.arrayBuffer()).byteLength > 100000);
      const graph = await (await fetch(base + '/api/graph', { method: 'POST', headers: { 'X-Loadout-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ project: proj }) })).json();
      assert.ok(graph.nodes.length > 10 && graph.links.length > 5);
    } finally { server.close(); }
  });

  fs.rmSync(tmp, { recursive: true, force: true });
  if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
  console.log('OK');
})();
