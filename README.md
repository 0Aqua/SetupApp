# Loadout

Des **presets** pour Claude Code : un clic pour activer les bons plugins, skills et serveurs MCP
selon le projet (un preset « Roblox », un preset « Art », un preset « Web »…), au lieu de tout cocher
et décocher à la main.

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
```

## Comment un preset est traduit
| Dans le preset | Écrit dans les réglages du projet |
| --- | --- |
| plugin décoché | `enabledPlugins: { "nom@marché": false }` |
| skill perso ou du projet décochée | `skillOverrides: { "nom": "off" }` |
| skill d'un plugin actif décochée | `permissions.deny: ["Skill(plugin:skill)"]` |
| serveur de `.mcp.json` | `enabledMcpjsonServers` / `disabledMcpjsonServers` |
| serveur MCP perso décoché | `permissions.deny: ["mcp__nom"]` |

Tout ce qui est installé **après** la création du preset reste actif tant qu'on ne l'a pas décoché.

## Limites connues (V1)
- Les plugins synchronisés depuis claude.ai et les serveurs MCP de l'app Claude Desktop ne sont pas encore listés.
- Les sessions cloud ne lisent que `enabledPlugins` du `settings.json` partagé (pas `settings.local.json`).
- Changer de preset n'agit pas sur une session déjà ouverte.

## Tests
```bash
node tests/run.js
```
