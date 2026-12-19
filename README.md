# 🔥 FlammeSport

Le « Duolingo du sport » : chaque jour, des objectifs (pompes, tractions, course, planche…), et une flamme pour chaque journée validée.

## Fonctionnalités du prototype

- Objectifs quotidiens avec barre de progression (boutons `+pas`, `−pas`, saisie libre, « Fait ! »)
- Fréquence par exercice : choix des jours de la semaine (ex. tractions lun/mer/ven)
- Série de jours 🔥 : une journée est validée quand **tous** les objectifs prévus ce jour-là sont atteints
  - les jours de repos ne cassent pas la série
  - la journée en cours ne casse pas la série tant qu'elle n'est pas terminée
- Vue des 7 derniers jours, record, nombre total de jours validés
- Confettis à chaque objectif atteint et à chaque journée validée
- Exercices modifiables / ajoutables, export et import JSON
- Données enregistrées dans le navigateur (`localStorage`), aucun serveur

## Lancer

```bash
npm start            # puis ouvrir http://localhost:8000
# ou simplement ouvrir index.html dans le navigateur
npm test             # tests de la logique (Node ≥ 18)
```

## Structure

```
index.html
src/logic.js   # logique pure (séries, statuts de jour) – testée
src/app.js     # interface
src/style.css
test/logic.test.js
```

## Idées pour la suite

- Rappels / notifications (PWA installable, hors-ligne)
- Niveaux et objectifs qui progressent automatiquement
- « Gel de série » (comme les streak freeze de Duolingo)
- Historique en calendrier, graphiques de progression
- Synchronisation entre appareils (compte + base de données)

## Déployer gratuitement

Settings → Pages → *Deploy from a branch* → `main` / racine : le site sera en ligne sur GitHub Pages.
