# Loadout

Des **presets** pour Claude Code : un clic pour activer les bons plugins, skills, serveurs MCP, agents, instructions et coffres Obsidian
selon le projet (un preset « Roblox », un preset « Art », un preset « Web »…), au lieu de tout cocher
et décocher à la main.

## En 3 étapes
1. **Choisis un projet** (la liste montre les dossiers où tu as déjà lancé Claude Code).
2. **Choisis ou règle un preset** avec des interrupteurs (ou sur la carte) : plugins, skills, serveurs MCP, agents, CLAUDE.md et règles, coffres Obsidian.
3. **Applique-le** : pour toi seul, partagé avec le dépôt, ou juste pour une session dans un nouveau terminal.

## Ce qui le rend différent
- **Réglages natifs uniquement.** Loadout écrit dans `.claude/settings.local.json` du projet
  (`enabledPlugins`, `skillOverrides`, `permissions`, `deniedMcpServers`, `claudeMdExcludes`, listes MCP). Il ne déplace aucun fichier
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
| Dans le preset | Écrit dans les réglages du projet | Effet vérifié |
| --- | --- | --- |
| plugin décoché | `enabledPlugins: { "nom@marché": false }` | rien du plugin n'est chargé, ses serveurs ne sont pas lancés |
| skill perso, du projet, de claude.ai ou intégrée décochée | `skillOverrides: { "nom": "off" }` | absente : ni nom ni description |
| skill d'un plugin actif décochée | `permissions.deny: ["Skill(plugin:skill)"]` | **encore listée**, appel refusé (aucun réglage ne la cache) |
| agent décoché (perso, projet ou plugin) | `permissions.deny: ["Agent(nom)"]` | absent |
| serveur MCP perso, local ou Claude Desktop décoché | `deniedMcpServers: [{ "serverName": "nom" }]` | pas lancé, outils absents |
| serveur MCP d'un plugin actif décoché | `deniedMcpServers: [{ "serverName": "plugin:plugin:serveur" }]` | pas lancé |
| serveur de `.mcp.json` | `enabledMcpjsonServers` / `disabledMcpjsonServers` | coupé : pas lancé |
| CLAUDE.md ou règle décoché | `claudeMdExcludes: ["chemin absolu"]` | pas lu |
| coffre Obsidian coché | `permissions.additionalDirectories: ["chemin du coffre"]` | Claude peut lire et modifier ses notes |

Tout ce qui est installé **après** la création du preset reste actif tant qu'on ne l'a pas décoché.

## Vérifié avec le vrai Claude Code
`node tests/real-claude.js` (Claude Code 2.1.333) monte un faux compte (plugins, skills, agents, serveurs MCP,
CLAUDE.md, règles, coffre), applique un preset avec Loadout, lance `claude -p` vers un faux serveur d'API local et lit
**la requête exacte envoyée au modèle** : chaque élément coupé y est absent (ni nom, ni description, ni outil),
chaque élément actif y est présent, et les serveurs MCP coupés ne démarrent pas. Même résultat en mode `--settings`,
et « Retirer » ramène exactement l'état d'avant. Seule exception : la skill seule dans un plugin actif (voir le tableau).

## Liste ou carte
La **liste** règle tout ; chaque ligne a une pastille de la couleur de sa catégorie (la même que sur la carte).
La **carte** est un graphe à forces, comme celui d'Obsidian : chaque plugin, dossier de skills ou coffre forme
un nuage avec ce qu'il contient (notes d'un coffre et leurs liens `[[...]]`, fichiers d'une skill, skills, agents et
serveurs d'un plugin). Un trait en pointillés relie deux éléments quand le texte de l'un cite l'autre
(un CLAUDE.md qui parle d'une skill, une note qui cite un agent…). Ce qui est actif est rattaché à Claude, au centre,
et prend sa couleur ; ce qui est coupé reste gris et s'éloigne. Molette pour zoomer (les noms des notes apparaissent),
glisser pour déplacer, clic pour activer ou couper.

## Style
Choix faits en suivant les skills `frontend-design` (Anthropic) et Impeccable, qui listent les signes d'une interface
générée : graphite façon Obsidian plutôt qu'un faux noir, une seule police embarquée (Bricolage Grotesque, licence OFL,
`ui/bricolage-OFL.txt`), une couleur par catégorie et rien d'autre, pas de titres en capitales ni de monospace décoratif.

## Limites connues
- La liste des skills intégrées est indicative (relevée sur Claude Code 2.1).
- Les sessions cloud ne lisent que `enabledPlugins` du `settings.json` partagé (pas `settings.local.json`).
- Changer de preset n'agit pas sur une session déjà ouverte : relancer Claude Code.
- L'ouverture du terminal est testée sous Linux ; Windows et macOS ne sont pas encore testés en vrai.

## Tests
```bash
node tests/run.js          # tests rapides, sans Claude Code
node tests/real-claude.js  # vérification avec le vrai Claude Code installé (hors ligne)
```
