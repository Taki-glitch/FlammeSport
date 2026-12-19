# 🔥 FlammeSport

Le « Duolingo du sport » : chaque jour, des objectifs (pompes, tractions, course, planche…), et une flamme pour chaque journée validée.

## Fonctionnalités

**Au quotidien**
- Objectifs du jour avec barre de progression : `+pas`, `−pas`, saisie libre, « Fait ! », « Tout valider »
- Fréquence par exercice (jours de la semaine) et **objectifs hebdomadaires** (ex. 10 km dans la semaine)
- **Jours passés modifiables** : touche un jour dans la bande de la semaine ou dans le calendrier pour corriger un oubli ; la série se recalcule toute seule
- Confettis à chaque objectif atteint et à chaque journée validée

**Motivation**
- Série de jours 🔥 : une journée est validée quand **tous** les objectifs quotidiens prévus sont atteints (jours de repos neutres)
- **Boucliers ❄️** : +1 tous les 7 jours de suite (2 max), ils sauvent la série un jour manqué
- **Objectifs évolutifs** : après 7 jours réussis, l'appli propose de relever la cible (30 → 35 pompes…)
- **Succès** 🏅 : séries (3, 7, 14, 30, 100 jours), cumuls par exercice (100 / 500 / 1 000 rép., 10 / 50 / 100 km…)
- Rappel du soir si la série est en danger (bannière dans l'appli + notification, voir limites)

**Suivi**
- Calendrier mensuel avec les flammes
- Stats : total à vie par exercice et graphique des 8 dernières semaines, record, jours validés

**Technique**
- PWA : installable sur l'écran d'accueil, fonctionne hors-ligne
- Données dans le navigateur (`localStorage`) ; export / import JSON
- Accessibilité : navigation clavier, contrastes, libellés ARIA, statuts non limités à la couleur, respect de `prefers-reduced-motion`

## Lancer

```bash
npm start            # puis ouvrir http://localhost:8000  (le mode installable/hors-ligne demande http)
npm test             # tests de la logique (Node ≥ 18, aucune dépendance)
npm install && npx playwright install chromium && npm run test:e2e   # test dans un vrai navigateur
```

## Structure

```
index.html · manifest.webmanifest · sw.js · icons/
src/logic.js   # logique pure (séries, boucliers, succès, stats) – testée
src/app.js     # interface
src/style.css
test/logic.test.js   # tests unitaires
test/e2e.test.js     # parcours complet avec Playwright
.github/workflows/   # CI (tests) + déploiement GitHub Pages
```

## Choix de conception

Tout ce qui est dérivé (série, record, boucliers) est **recalculé à partir de l'historique** : pas de compteur à synchroniser, corriger un jour passé met tout à jour. Chaque exercice garde un **historique de sa configuration** (cible, jours prévus) : relever un objectif aujourd'hui ne change pas le statut des jours passés. Supprimer un exercice l'archive : son passé est conservé.

## Déployer gratuitement

Settings → Pages → Source : **GitHub Actions**. Chaque fusion sur `main` met le site en ligne (workflow `pages.yml`).
Pense à incrémenter `CACHE` dans `sw.js` si tu changes les fichiers listés dans `FILES`.

## Limites actuelles et idées

- **Rappel appli fermée** : une vraie notification push planifiée demande un petit serveur (Web Push). Aujourd'hui, le rappel part quand l'appli est ouverte ou en arrière-plan.
- **Synchronisation multi-appareils** : nécessite un compte et une base de données (Supabase, Firebase…). En attendant : export / import JSON.
- Défis entre amis / classement, import Strava ou Apple Santé : nécessitent un serveur et des comptes.
