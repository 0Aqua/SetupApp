// Lancer Claude Code avec un preset pour UNE session : écrit les réglages dans
// ~/.claude-loadout/sessions/<preset>.json et ouvre un terminal avec `claude --settings <fichier>`.
// Rien n'est modifié dans le projet : on peut ouvrir plusieurs fenêtres, chacune avec son preset.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { computePlan, sessionSettings } = require('./apply');
const { storeFile } = require('./presets');

function sessionFile(presetId) {
  return path.join(path.dirname(storeFile()), 'sessions', presetId + '.json');
}

function writeSessionSettings(preset, inv) {
  const file = sessionFile(preset.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(sessionSettings(computePlan(preset, inv)), null, 2) + '\n');
  return file;
}

const q = (s) => '"' + String(s).replace(/"/g, '\\"') + '"';

// Commande à taper soi-même (affichée dans l'interface, à copier).
function commandLine(projectDir, file) {
  return process.platform === 'win32'
    ? 'cd /d ' + q(projectDir) + ' && claude --settings ' + q(file)
    : 'cd ' + q(projectDir) + ' && claude --settings ' + q(file);
}

const has = (bin) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' }).status === 0;

// Ouvre un nouveau terminal dans le dossier du projet. Renvoie false si aucun terminal n'a été trouvé.
function openTerminal(projectDir, file, title) {
  const opts = { cwd: projectDir, detached: true, stdio: 'ignore' };
  if (process.platform === 'win32') {
    const inner = 'start ' + q(title) + ' /D ' + q(projectDir) + ' cmd /k claude --settings ' + q(file);
    spawn('cmd.exe', ['/d', '/s', '/c', '"' + inner + '"'], { ...opts, windowsVerbatimArguments: true }).unref();
    return true;
  }
  const script = 'cd ' + q(projectDir) + ' && claude --settings ' + q(file) + '; exec "${SHELL:-bash}"';
  if (process.platform === 'darwin') {
    const as = 'tell application "Terminal" to do script ' + JSON.stringify(script) + '\ntell application "Terminal" to activate';
    spawn('osascript', ['-e', as], opts).unref();
    return true;
  }
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false; // pas d'écran graphique
  const choices = [
    ['gnome-terminal', ['--title', title, '--', 'bash', '-lc', script]],
    ['konsole', ['-e', 'bash', '-lc', script]],
    ['xfce4-terminal', ['--title', title, '-x', 'bash', '-lc', script]],
    ['kitty', ['--title', title, 'bash', '-lc', script]],
    ['alacritty', ['--title', title, '-e', 'bash', '-lc', script]],
    ['x-terminal-emulator', ['-e', 'bash', '-lc', script]],
    ['xterm', ['-T', title, '-e', 'bash', '-lc', script]],
  ];
  for (const [bin, args] of choices) {
    if (has(bin)) { spawn(bin, args, opts).unref(); return true; }
  }
  return false;
}

function launch(projectDir, preset, inv, { open = true } = {}) {
  const file = writeSessionSettings(preset, inv);
  const command = commandLine(projectDir, file);
  const opened = open ? openTerminal(projectDir, file, 'Claude - ' + preset.name) : false;
  return { file, command, opened };
}

module.exports = { launch, writeSessionSettings, commandLine, sessionFile };
