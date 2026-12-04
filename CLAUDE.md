# RecrutSmart : règles de travail

- Répondre toujours en français, simplement, sans inventer : vérifier avant d'affirmer.
- **Chaque écran a sa propre adresse** (route ou paramètre `?onglet=…`, `?etape=…`, `?conversation=…`) :
  « Retour » et « Suivant » du navigateur (Alt + ← / Alt + →, bouton Retour du téléphone) doivent toujours
  passer d'un écran à l'autre, jamais sortir de l'application ni la figer. Les redirections automatiques
  utilisent `replace` pour ne pas créer de boucle.
- **Rien ne se perd** : quitter une page ou un onglet puis revenir (ou recharger) rend l'écran tel qu'on l'a laissé.
  Les onglets restent montés (cachés avec `hidden`), le travail en cours est gardé (`site/src/composants/brouillon.js`).
- Pas d'emoji dans l'interface : des icônes SVG (`site/src/composants/Icones.jsx`).
- Couleurs : blanc et bleu marine, bleu vif pour les actions, une touche d'or (`site/src/index.css`).
- Chaque fichier commence par un commentaire qui explique sa démarche, en français.
- Une modification de la base : un bloc « Migration (date) » relançable sans risque, en bas de `base/table.sql`.
