# Loadout

Des **presets** pour Claude Code : un clic pour activer les bons plugins, skills et serveurs MCP
selon le projet (un preset « Roblox », un preset « Art », un preset « Web »…), au lieu de tout cocher
et décocher à la main.

## En 3 étapes
1. **Choisis un projet** (la liste montre les dossiers où tu as déjà lancé Claude Code).
2. **Choisis ou règle un preset** avec des interrupteurs : plugins, skills, serveurs MCP et coffres Obsidian.
3. **Applique-le** : pour toi seul, partagé avec le dépôt, ou juste pour une session dans un nouveau terminal.

## Ce qui le rend différent
- **Réglages natifs uniquement.** Loadout écrit dans `.claude/settings.local.json` du projet
  (`enabledPlugins`, `skillOverrides`, `permissions.deny`, listes MCP). Il ne déplace aucun fichier
  et ne remplace pas la commande `claude`. Cela marche donc avec la ligne de commande et avec l'onglet Code de l'app
  Claude, qui lisent les mêmes fichiers.
- **Annulable exactement.** Tout ce qui est changé est noté dans `.claude/loadout.json` ; « Retirer » remet
  le fichier tel qu'il était. Une copie `*.loadout-backup` est faite au premier passage.
- **Preset conseillé automatiquement** selon les fichiers du projet (ex. `default.project.json` ou `*.luau` -> Roblox).
- **Coche par mots-clés** : « roblox, luau » coche les skills et plugins dont la description en parle.
- **Skill par skill, même dans un plugin** : on peut garder un plugin et couper une seule de ses skills.
- **Mode partagé** : écrire dans `.claude/settings.json` pour committer le preset avec le dépôt.
- **Une seule session** : ouvre un terminal avec `claude --settings` sans toucher au projet.
  Plusieurs fenêtres peuvent tourner en même temps, chacune avec son preset.
- **Tout est couvert** : plugins (y compris ceux de claude.ai), commandes de plugin, skills perso, skills du projet,
  skills de claude.ai, skills intégrées à Claude Code, serveurs MCP (perso, locaux, `.mcp.json`, Claude Desktop),
  coffres Obsidian (trouvés dans la config d'Obsidian, ou ajoutés à la main) ouverts à Claude en plus du projet.
- **Aperçu en direct** : combien d'éléments restent actifs, lesquels seront coupés, et le fichier exact obtenu.
- **Enregistrement automatique**, dupliquer, exporter et importer des presets (fichier JSON à partager).
- Aucune dépendance, aucun réseau. Windows, Linux, macOS.

## Installer et lancer
Il faut Node.js 18 ou plus.

```bash
git clone https://github.com/0Aqua/SetupApp.git
cd SetupApp
node src/cli.js
```

L'interface s'ouvre dans le navigateur (`http://127.0.0.1:4517`). Choisis un projet, coche ce que le preset
doit garder actif, « Aperçu » pour voir le fichier final, puis « Appliquer au projet ».
**Relance Claude Code dans ce dossier** : les réglages sont lus au démarrage d'une session.

Ligne de commande :

```bash
node src/cli.js list
node src/cli.js suggest  C:\chemin\du\projet
node src/cli.js apply roblox C:\chemin\du\projet
node src/cli.js clear  C:\chemin\du\projet
node src/cli.js launch roblox C:\chemin\du\projet
```

## Comment un preset est traduit
| Dans le preset | Écrit dans les réglages du projet |
| --- | --- |
| plugin décoché | `enabledPlugins: { "nom@marché": false }` |
| skill perso ou du projet décochée | `skillOverrides: { "nom": "off" }` |
| skill d'un plugin actif décochée | `permissions.deny: ["Skill(plugin:skill)"]` |
| serveur de `.mcp.json` | `enabledMcpjsonServers` / `disabledMcpjsonServers` |
| plugin de claude.ai décoché | `enabledPlugins: { "nom@synced": false }` |
| skill de claude.ai ou intégrée décochée | `skillOverrides: { "nom": "off" }` |
| serveur MCP perso, local ou Claude Desktop décoché | `permissions.deny: ["mcp__nom"]` |
| coffre Obsidian coché | `permissions.additionalDirectories: ["chemin du coffre"]` |

Tout ce qui est installé **après** la création du preset reste actif tant qu'on ne l'a pas décoché.

## Vérifié avec le vrai Claude Code (2.1)
Chaque ligne du tableau a été testée en demandant à Claude la liste de ses skills et outils, avant et après :
skills coupées absentes, plugins coupés absents, serveurs MCP coupés absents, mode `--settings` identique.
Une skill de plugin coupée reste visible dans la liste de Claude mais son appel est refusé
(« Skill execution blocked by permission rules »).

## Limites connues
- La liste des skills intégrées est indicative (relevée sur Claude Code 2.1).
- Les sessions cloud ne lisent que `enabledPlugins` du `settings.json` partagé (pas `settings.local.json`).
- Changer de preset n'agit pas sur une session déjà ouverte : relancer Claude Code.
- L'ouverture du terminal est testée sous Linux ; Windows et macOS ne sont pas encore testés en vrai.

## Tests
```bash
node tests/run.js
```
