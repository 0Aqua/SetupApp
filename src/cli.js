#!/usr/bin/env node
// Point d'entrée : `loadout` ouvre l'interface ; les sous-commandes font la même chose en ligne de commande.
'use strict';
const path = require('path');
const { execFile } = require('child_process');
const { scan } = require('./scan');
const presets = require('./presets');
const applier = require('./apply');

const HELP = `Loadout : presets de skills, plugins et serveurs MCP pour Claude Code.

  loadout                         ouvre l'interface dans le navigateur
  loadout list                    liste les presets
  loadout suggest [dossier]       preset conseillé pour un projet
  loadout status  [dossier]       preset appliqué au projet
  loadout apply <preset> [dossier] [--shared]
                                  applique un preset (--shared : .claude/settings.json, à committer)
  loadout clear   [dossier]       retire le preset et remet les réglages d'avant
  loadout launch <preset> [dossier]
                                  ouvre un terminal avec Claude et ce preset, pour cette session seulement
`;

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  execFile(cmd[0], cmd[1], () => {});
}

function main(argv) {
  const args = argv.filter((a) => !a.startsWith('--'));
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const [cmd, a1, a2] = args;
  const dir = (d) => path.resolve(d || process.cwd());

  if (!cmd || cmd === 'ui') {
    const { createServer } = require('./server');
    const { server } = createServer();
    const port = Number(process.env.LOADOUT_PORT) || 4517;
    server.on('error', (e) => { console.error('Impossible de démarrer : ' + e.message); process.exit(1); });
    server.listen(port, '127.0.0.1', () => {
      const url = 'http://127.0.0.1:' + port + '/';
      console.log('Loadout ouvert sur ' + url + '  (Ctrl+C pour arrêter)');
      if (!flags.has('--no-open')) openBrowser(url);
    });
    return;
  }
  if (cmd === 'list') {
    for (const p of presets.loadPresets()) console.log(p.id.padEnd(16) + p.name + (p.description ? ' : ' + p.description : ''));
    return;
  }
  if (cmd === 'suggest') {
    const s = presets.suggestPresets(dir(a1), presets.loadPresets());
    console.log(s.length ? s.map((x) => x.id + '  (' + x.hits.join(', ') + ')').join('\n') : 'Aucun preset ne correspond.');
    return;
  }
  if (cmd === 'status') {
    const st = applier.status(dir(a1));
    console.log(st ? st.presetName + ' (' + st.preset + ') dans ' + st.file + ', appliqué le ' + st.appliedAt : 'Aucun preset appliqué.');
    return;
  }
  if (cmd === 'apply') {
    const p = presets.loadPresets().find((x) => x.id === a1);
    if (!p) throw new Error('Preset inconnu : ' + a1 + ' (voir `loadout list`)');
    const d = dir(a2);
    const r = applier.apply(d, p, scan(d), flags.has('--shared') ? 'shared' : 'local');
    console.log('Preset « ' + p.name + ' » écrit dans ' + r.file + '. Relance Claude Code dans ce dossier.');
    r.warnings.forEach((w) => console.log('Attention : ' + w));
    return;
  }
  if (cmd === 'launch') {
    const p = presets.loadPresets().find((x) => x.id === a1);
    if (!p) throw new Error('Preset inconnu : ' + a1 + ' (voir `loadout list`)');
    const d = dir(a2);
    const r = require('./launch').launch(d, p, scan(d), { open: !flags.has('--print') });
    console.log(r.opened ? 'Terminal ouvert avec le preset « ' + p.name + ' ».' : 'Lance toi-même :\n  ' + r.command);
    return;
  }
  if (cmd === 'clear') {
    const r = applier.clear(dir(a1));
    console.log(r.cleared ? 'Preset retiré de ' + r.file + '.' : 'Aucun preset appliqué.');
    return;
  }
  console.log(HELP);
}

try { main(process.argv.slice(2)); } catch (e) { console.error('Erreur : ' + e.message); process.exit(1); }
