# Notes du projet

## État
- V2 (0.2.0) : interface en 3 colonnes (projet, preset, appliquer), interrupteurs, filtre, aperçu en direct,
  enregistrement auto, dupliquer/exporter/importer, mode « une seule session » (terminal + `--settings`),
  inventaire complet (claude.ai, intégrées, commandes, Claude Desktop).
- V2.1 : coffres Obsidian, agents, instructions (CLAUDE.md, règles), serveurs MCP de plugin ; interface sombre
  graphite ; vue « Carte » en graphe à forces façon Obsidian (`ui/map.js` + `src/graph.js`).
- V2.2 (abandonnée) : Bricolage Grotesque + pigments, jugée « hyper moche » par l'utilisateur.
- V2.3 : style repris d'Obsidian (doc officielle des variables CSS, obsidianmd/obsidian-developer-docs) et du thème
  Minimal (kepano/obsidian-minimal) : gris d'Obsidian, accent violet, Inter embarquée (`ui/inter.woff2`), liste façon page
  Réglages, carte façon vue Graphe avec panneau Filtres/Groupes/Affichage/Forces. Rester au plus près d'Obsidian tant que
  l'utilisateur ne demande pas un autre style. Tout vérifié par `tests/real-claude.js` (Claude Code 2.1.333).
- `tests/real-claude.js` : faux serveur d'API qui enregistre la requête envoyée au modèle -> preuve de ce que Claude voit. Terminal testé sous Linux (xterm) seulement.
- Question ouverte : l'utilisateur demande pourquoi « le plugin » est passé de +13 % à +6 % entre V2.3 et V2.2 ; on ne sait pas encore de quel chiffre il parle (à lui demander).
- Reste : retour de l'utilisateur sur la V2.3 (style Obsidian) et sur Windows (terminal).
- Idées V3 : fenêtres de sessions dans l'appli elle-même ; appli de bureau (Tauri) ; preset appliqué
  automatiquement à l'ouverture d'un projet ; liste des skills intégrées lue depuis Claude Code au lieu d'être écrite à la main.

## Carte du code
- `src/cli.js` : entrée `loadout` ; sous-commandes list, suggest, status, apply, clear ; sans argument, lance l'interface.
- `src/server.js` : serveur 127.0.0.1 + jeton ; routes `/api/state`, `/api/presets`, `/api/preview` (accepte `presetData`), `/api/apply`, `/api/launch`, `/api/clear`.
- `src/scan.js` : inventaire (plugins + synchronisés, commandes, skills perso/projet/claude.ai/intégrées `BUILTIN_SKILLS`, MCP user/local/projet/desktop, coffres Obsidian `listVaults` via obsidian.json, projets connus) ; lecture seule.
- `src/graph.js` : graphe de la carte (nuages par plugin/dossier/coffre, notes et liens [[...]], fichiers de skills, mentions) ; route POST `/api/graph`.
- `src/launch.js` : mode session : écrit `~/.claude-loadout/sessions/<preset>.json`, ouvre un terminal (`openTerminal` par système).
- `src/presets.js` : stockage `~/.claude-loadout/presets.json`, modèles de départ, `suggestPresets` (détection par fichiers).
- `src/apply.js` : `computePlan` (preset -> réglages), `summarize`, `sessionSettings`, `applyToObject`/`unapplyObject`, `apply`/`clear`/`preview`.
- `ui/index.html` : squelette + aide. `ui/view.js` : barre de gauche, en-tête, liste, panneau Appliquer. `ui/map.js` : carte (canvas, forces, zoom, glisser, clic = activer/couper).
  `ui/app.js` : état, API, actions, bascule Liste/Carte. `ui/style.css` : variables d'Obsidian (sombre) en tête, puis composants.
- `tests/run.js` : tests rapides avec un faux `~/.claude`. `tests/real-claude.js` : vérification avec le vrai `claude` (variables LOADOUT_EXTRA/LOADOUT_CJ pour essayer un réglage).

## Décisions
- Un preset = liste de ce qui est ACTIF (sauf `agentsOff`, `memoryOff` et `pluginSkillsOff` : listes de ce qui est coupé ;
  clés de `pluginSkillsOff` : `plugin:skill`, `agent:plugin:agent`, `mcp:plugin:plugin:serveur`). Tout ce qui est connu et absent est coupé ; ce qui sera installé plus tard reste actif.
- Plugins : `enabledPlugins`. Skills perso et projet : `skillOverrides` on/off. Une skill d'un plugin actif : deny `Skill(plugin:skill)`.
- MCP de `.mcp.json` : `enabledMcpjsonServers` / `disabledMcpjsonServers`. MCP perso/local/desktop/plugin : `deniedMcpServers` (le deny `mcp__nom` cachait les outils mais lançait le serveur). Agents : deny `Agent(nom)`. CLAUDE.md/règles : `claudeMdExcludes` (chemins absolus en `/`).
- Par défaut on écrit `.claude/settings.local.json` (perso) ; option partagée `.claude/settings.json` (à committer, lu aussi par les sessions cloud pour `enabledPlugins`).
- Coffres Obsidian : ajoutés à `permissions.additionalDirectories` (comme `--add-dir`) ; un coffre non choisi n'est pas « coupé », juste pas ouvert. Ajout à la main possible.
- Pas de déplacement de fichiers, pas de lanceur qui remplace `claude` (contrairement à skillswitch ou cue).

## Pièges
- Une skill perso est nommée par son DOSSIER, pas par le `name:` de son en-tête (vérifié en vrai).
- Skills de claude.ai : affichées `anthropic-skills:nom` mais coupées avec `skillOverrides: { "nom": "off" }`.
- Une skill de plugin coupée par deny reste visible pour Claude ; seul son appel est refusé. Essayé sans succès : skillOverrides `plug:skill` et `skill`.
- Fichier de réglages créé par Loadout : supprimé au retrait (champ `created` dans loadout.json).
- `skillOverrides` ne s'applique pas aux skills des plugins (doc officielle) : d'où le deny `Skill(...)`.
- Coffre ouvert : son CLAUDE.md n'est pas lu (vérifié), sauf variable CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1.
- `claudeMdExcludes` sous Windows (chemins convertis en `/`) : pas testé en vrai.
- Carte : à refaire dans un autre style plus tard si voulu (demande de l'utilisateur) ; plafond 600 notes par coffre.
- Style à éviter (l'utilisateur trouve que ça « pue l'IA ») : noir + accent vert acide, capitales espacées, monospace décoratif, points médians, gros chiffre + petite étiquette.
- `npx impeccable` refusé par le mode auto : vérification des signes faite à la main (grep).
- CSS : `[hidden]` forcé en `display: none !important`, sinon `.editor { display: flex }` l'emporte.
- Un réglage s'applique au prochain lancement de Claude Code dans le dossier, pas dans une session déjà ouverte.
