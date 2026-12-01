# Notes du projet

## État
- V1 : interface web locale + ligne de commande. Inventaire, presets, aperçu, appliquer, retirer, détection du preset conseillé.
- Reste à faire (idées V2) : fenêtres multi-sessions Claude Code avec un preset par fenêtre ; bouton « lancer Claude ici » ;
  presets partagés par fichier ; appli de bureau (Tauri) ; serveurs MCP de l'app Claude Desktop (claude_desktop_config.json).
- Non vérifié en vrai : que Claude Code respecte bien `Skill(plugin:skill)` en deny (signalé par la communauté, pas écrit tel quel dans la doc).

## Carte du code
- `src/cli.js` : entrée `loadout` ; sous-commandes list, suggest, status, apply, clear ; sans argument, lance l'interface.
- `src/server.js` : serveur 127.0.0.1 + jeton ; routes `/api/state`, `/api/presets`, `/api/preview`, `/api/apply`, `/api/clear`.
- `src/scan.js` : inventaire (plugins, skills perso/projet, MCP user/local/projet, projets connus) ; lecture seule.
- `src/presets.js` : stockage `~/.claude-loadout/presets.json`, modèles de départ, `suggestPresets` (détection par fichiers).
- `src/apply.js` : `computePlan` (preset -> réglages), `applyToObject`/`unapplyObject` (fusion pure et annulation), `apply`/`clear`/`preview`.
- `ui/index.html`, `ui/style.css`, `ui/app.js` : interface (projet, liste des presets, éditeur à cases, aperçu).
- `tests/run.js` : tous les tests, avec un faux `~/.claude` temporaire.

## Décisions
- Un preset = liste de ce qui est ACTIF. Tout ce qui est connu et absent est coupé ; ce qui sera installé plus tard reste actif.
- Plugins : `enabledPlugins`. Skills perso et projet : `skillOverrides` on/off. Une skill d'un plugin actif : deny `Skill(plugin:skill)`.
- MCP de `.mcp.json` : `enabledMcpjsonServers` / `disabledMcpjsonServers`. MCP perso/local : deny `mcp__nom`.
- Par défaut on écrit `.claude/settings.local.json` (perso) ; option partagée `.claude/settings.json` (à committer, lu aussi par les sessions cloud pour `enabledPlugins`).
- Pas de déplacement de fichiers, pas de lanceur qui remplace `claude` (contrairement à skillswitch ou cue).

## Pièges
- `skillOverrides` ne s'applique pas aux skills des plugins (doc officielle) : d'où le deny `Skill(...)`.
- Un réglage s'applique au prochain lancement de Claude Code dans le dossier, pas dans une session déjà ouverte.
