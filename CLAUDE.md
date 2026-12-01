# Loadout (dépôt SetupApp)

Appli locale qui gère des presets de skills, plugins et serveurs MCP pour Claude Code,
et les applique à un projet en écrivant les réglages natifs de Claude Code.

## Règles absolues
- Aucune dépendance npm : Node 18+ seul (doit marcher tel quel sur Windows, Linux, macOS).
- Ne jamais écraser les réglages de l'utilisateur : tout changement est noté dans `.claude/loadout.json`
  et `clear` remet exactement le fichier d'avant (test « retirer remet exactement le fichier d'origine »).
- Seuls des réglages officiels de Claude Code sont écrits (voir `NOTES_PROJET.md` > Décisions).
- Textes lus sur le disque : toujours insérés en texte dans l'interface, jamais en HTML.

## Où est quoi
Carte du code : `NOTES_PROJET.md`.

## Tester
`node tests/run.js` (affiche OK ou la liste des erreurs).

## Livrer
Commit en français, push sur `main`.
