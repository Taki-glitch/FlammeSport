# 🔥 FlammeSport

Le « Duolingo du sport » : chaque jour, des objectifs (pompes, tractions, course, planche…), et une flamme pour chaque journée validée.

## Fonctionnalités

**Au quotidien**
- Objectifs du jour avec barre de progression : `+pas`, `−pas`, saisie libre, « Fait ! », « Tout valider »
- Fréquence par exercice (jours de la semaine) et **objectifs hebdomadaires** (ex. 10 km dans la semaine)
- **Jours passés modifiables** : touche un jour dans la bande de la semaine ou dans le calendrier pour corriger un oubli ; la série se recalcule toute seule
- Confettis à chaque objectif atteint et à chaque journée validée
- **Chronomètre** pour les exercices en secondes (planche) et **compteur de répétitions** avec **minuteur de repos** (30 s / 60 s / 90 s / 2 min), vibration et écran maintenu allumé
- **Ressenti et note du jour** (😫 → 🤩 + texte libre)
- **Modèles d'exercices** (squats, burpees, vélo, étirements…) pour ajouter un objectif en un clic

**Nouveautés v15** — défis « sans… » : interface refaite. Chaque défi a sa carte avec un anneau de progression vers le prochain palier, le chrono en grand, le temps restant avant le palier, des pastilles de paliers (✓ atteints), le meilleur temps et les rechutes ; un résumé en haut (nombre de défis, plus long en cours) ; le formulaire « Nouveau défi » se déplie à la demande. Les idées « sans tabac » et « sans réseaux sociaux » ont été retirées (tu peux toujours créer un défi à ton nom ; les défis déjà créés restent).

**Nouveautés v14** — onglet Jeûne : un commutateur **⏳ Jeûne / 🚫 Défis « sans… »**.
- **Défis « sans… »** : sans alcool, bière, vin, sucre, viande, tabac, café, soda, grignotage, fast-food, réseaux sociaux, ou ton propre défi (nom + icône, jusqu'à 12 défis)
- **Chrono du temps tenu** (jours, heures, minutes, secondes), avec heure de début modifiable si tu as commencé avant
- **J'ai craqué** : le meilleur temps est conservé, le chrono repart de zéro, les rechutes sont comptées ; badge « Record ! » quand tu dépasses ton meilleur temps
- **Paliers** à 1, 3, 7, 14, 30, 60, 90, 180 et 365 jours, avec barre de progression et message à chaque palier atteint
- Sauvegardés et exportés avec le reste ; sans effet sur la série d'exercices

**Boucliers (v13)** : le badge ❄️ en haut est maintenant un bouton qui explique le système (1 bouclier tous les 4 jours validés de suite, 2 au maximum, utilisé automatiquement un jour manqué) et indique combien de jours il reste avant le prochain.

**Correctif v12.1** : champs date / heure de la page Corps (et du jeûne) corrigés pour iPhone — ils ne se chevauchent plus et gardent la même hauteur que les autres champs.

**Nouveautés v12**
- **Sommeil** : tu indiques l'heure du coucher et celle du lever, la durée se calcule toute seule (minuit franchi compris) ; bouton pour effacer la nuit
- **Page Corps** : formulaires et boutons réorganisés pour s'adapter aux petits écrans

**Nouveautés v11**
- **Onglet « Corps »** (facultatif, à activer dans Réglages → Suivi du corps ; il ne change pas ta série) :
  - **Poids** : relevés datés, courbe, évolution depuis le départ, tendance sur 7 jours, **poids cible** (perte, prise ou maintien) avec barre de progression, unité kg ou lb
  - **Eau** : compteur du jour (+250 / +500 ml), objectif réglable, 7 derniers jours
  - **Sommeil** : durée de la nuit, objectif réglable, moyenne sur 7 jours
- Ces données sont sauvegardées et exportées avec le reste (JSON). L'appli reste un outil de suivi, pas un avis médical.

**Nouveautés v10**
- **Nouvel onglet « Jeûne »** : chronomètre en anneau, durée au choix (12, 14, 16, 18, 20, 24, 36 h ou durée libre de 1 à 72 h par demi-heure), heure de début modifiable, fin du jeûne ou annulation, historique des jeûnes et petites stats. Les jeûnes sont sauvegardés avec le reste (export / import) mais n'influencent pas la série d'exercices.
- Notification locale à l'objectif atteint, en meilleur effort comme celle des repos (voir plus bas : limites sur téléphone verrouillé)
- Ce n'est pas un outil médical : un rappel de prudence figure sur la page

**Nouveautés v9**
- **Export CSV** de tout l'historique (réglages → Mes données) : une ligne par exercice et par jour, avec ressenti et note, lisible dans Excel / Google Sheets
- **Vibrations** réglables (réglages → Apparence) : désactive-les si elles te gênent

**Nouveautés v8**
- **Réordonner les exercices** : flèches ▲ ▼ dans les réglages, l'ordre s'applique à l'écran du jour
- **Tes habitudes** (onglet Stats) : moyenne de jours validés par semaine, meilleure semaine et jour de la semaine le plus réussi sur 12 mois

**Nouveautés v7**
- **Flammes à débloquer** : bleue à 7 jours de record, violette à 30, verte à 100 (réglages → Apparence). Le palier de série annonce la nouvelle flamme ; les flammes verrouillées restent visibles.
- **Notification de fin de repos / de chrono** : si tu as accepté les notifications et que tu quittes l'appli pendant un repos ou un temps chronométré, une notification locale te prévient. C'est du « meilleur effort » : téléphone verrouillé, surtout sur iPhone, le système peut suspendre la page et la notification peut arriver en retard ou pas du tout (une vraie alerte appli fermée demanderait un petit serveur).
- **Español et Deutsch** en plus du français et de l'anglais (langue de l'appareil, modifiable dans les réglages)

**Nouveautés v6**
- **« ↺ Comme hier »** : recopie en un clic les valeurs de la veille quand la journée est encore vide (annulable)
- **Raccourcis sur l'icône** (appui long sur l'appli installée) : Séance guidée, Tout valider, Statistiques
- **Ressenti dans le calendrier** : l'émoji du jour s'affiche dans la case
- **Messages d'encouragement variés** à chaque objectif et journée validés
- **Couleur au choix** (vert, bleu, violet, rose), contrastes vérifiés en clair et en sombre
- **Sons de célébration** facultatifs (désactivés par défaut, synthétisés : aucun fichier)

**Nouveautés v5**
- **Séance guidée** : enchaîne les exercices du jour pas encore faits (une étape par série pour les « séries × reps »), avec échauffement de 2 min facultatif et repos réglable entre chaque étape. Chronomètre intégré pour la planche ; écran maintenu allumé. Tout est enregistré en une fois à la fermeture (annulable), et seulement ce qui a vraiment été fait si tu t'arrêtes avant la fin.
- **Records personnels** : meilleur jour de chaque exercice dans l'onglet Stats, et message « 🏅 Record perso » quand tu le bats (le tout premier jour n'est pas un record)
- **Vue année** : grille de 53 semaines façon GitHub (validé, en cours, bouclier, pause)
- **Rappel de sauvegarde** : bandeau si tu n'as jamais exporté après 7 jours d'usage, ou si le dernier export a plus de 14 jours ; « Plus tard » le repousse de 7 jours

**Nouveautés v4**
- **Accueil guidé** au premier lancement : choix des exercices, niveau (débutant / intermédiaire / confirmé) et rappel
- **Annuler** : chaque saisie propose « ↩ Annuler » pendant quelques secondes
- **Programmes progressifs** : « 50 pompes en 8 semaines », 100 squats, planche 2 min, 5 km — la cible monte chaque semaine toute seule
- **Séries × répétitions** (3 × 12) : le bouton ajoute une série, la carte affiche « 2/3 séries »
- **Cible différente selon le jour** (lundi 50, mercredi 30…)
- **Pause** (vacances, blessure) : la série est protégée, aucun objectif n'est attendu ; reprise à tout moment
- **Paliers de série animés** (3, 7, 14, 30, 100 jours) avec écran de célébration
- **Sélecteur d'icônes** (grille + émoji libre)
- **Français / English / Español / Deutsch** : suit la langue de l'appareil, modifiable dans les réglages
- **Mise à jour de l'appli** : un bandeau « Nouvelle version disponible » apparaît ; la page ne se recharge jamais sans ton accord

**Motivation**
- Série de jours 🔥 : une journée est validée quand **tous** les objectifs quotidiens prévus sont atteints (jours de repos neutres)
- **Boucliers ❄️** : +1 tous les 7 jours de suite (2 max), ils sauvent la série un jour manqué
- **Objectifs évolutifs** : après 7 jours réussis, l'appli propose de relever la cible (30 → 35 pompes…)
- **Succès** 🏅 : séries (3, 7, 14, 30, 100 jours), cumuls par exercice (100 / 500 / 1 000 rép., 10 / 50 / 100 km…)
- **Niveaux et XP** : +10 XP par objectif, +20 par journée validée, +50 par défi ou objectif hebdo réussi
- **Défi de la semaine** (tourne chaque semaine) avec bonus d'XP
- Rappel du soir si la série est en danger (bannière dans l'appli + notification, voir limites)

**Suivi**
- Calendrier mensuel avec les flammes
- Stats : total à vie par exercice et graphique des 8 dernières semaines, record, jours validés
- **Récap de la semaine dernière** : jours validés et total par exercice, avec l'évolution (▲ ▼) par rapport à la semaine d'avant
- **Partage de ta série** : génère une image (partage natif sur mobile, sinon téléchargement)

**Technique**
- PWA : installable sur l'écran d'accueil, fonctionne hors-ligne
- Données dans le navigateur (`localStorage`) ; export / import JSON
- **Sauvegardes automatiques** : une copie par jour (7 jours) restaurable depuis les réglages, et rappel d'exporter régulièrement
- **Thème** clair, sombre ou automatique (suit l'appareil)
- Accessibilité : navigation clavier, contrastes, libellés ARIA, statuts non limités à la couleur, respect de `prefers-reduced-motion` ; **contrôlée automatiquement avec axe-core** (thèmes clair et sombre) dans les tests

## Lancer

```bash
npm start            # puis ouvrir http://localhost:8000  (le mode installable/hors-ligne demande http)
npm test             # tests de la logique, des dates (heure d'été) et de la traduction (Node ≥ 18, aucune dépendance)
npm install && npx playwright install chromium && npm run test:e2e   # tests dans un vrai navigateur (parcours + accessibilité)
```

## Structure

```
index.html · manifest.webmanifest · sw.js · icons/
src/logic.js   # logique pure (séries, boucliers, pauses, programmes, succès, stats) – testée
src/i18n.js    # traduction (la clé est le texte français) + anglais ; src/i18n-es.js et src/i18n-de.js : espagnol, allemand
src/app.js     # interface
src/style.css
scripts/i18n-keys.js # liste les textes à traduire (utilisé par le test de traduction)
test/logic.test.js   # tests unitaires
test/dates.test.js   # dates : changement d'heure, fin d'année (fuseau Europe/Paris forcé)
test/i18n.test.js    # chaque texte a sa traduction (EN, ES, DE)
test/e2e.test.js     # parcours complets, minuit, fuseaux, mise à jour, accessibilité (axe) avec Playwright
.github/workflows/   # CI (tests) + déploiement GitHub Pages
```

## Choix de conception

Tout ce qui est dérivé (série, record, boucliers) est **recalculé à partir de l'historique** : pas de compteur à synchroniser, corriger un jour passé met tout à jour. Chaque exercice garde un **historique de sa configuration** (cible, jours prévus) : relever un objectif aujourd'hui ne change pas le statut des jours passés. Supprimer un exercice l'archive : son passé est conservé.

## Déployer gratuitement

Settings → Pages → Source : **GitHub Actions**. Chaque fusion sur `main` met le site en ligne (workflow `pages.yml`).
Incrémente `CACHE` dans `sw.js` à chaque version : c'est ce changement qui déclenche le bandeau « Nouvelle version disponible » chez les utilisateurs. Ajoute aussi tout nouveau fichier à `FILES`.

**Ajouter un texte** : écris-le en français dans le code avec `t("…")`, puis ajoute sa version dans `src/i18n.js` (anglais), `src/i18n-es.js` et `src/i18n-de.js` ; `npm test` signale ce qui manque.

## Limites actuelles et idées

- **Rappel appli fermée** : une vraie notification push planifiée demande un petit serveur (Web Push). Aujourd'hui, le rappel part quand l'appli est ouverte ou en arrière-plan.
- **Synchronisation multi-appareils** : nécessite un compte et une base de données (Supabase, Firebase…). En attendant : export / import JSON.
- Défis entre amis / classement, import Strava ou Apple Santé : nécessitent un serveur et des comptes.

## Nouveautés v21

- **Mode simple** (réglages) : ne garde que le sport (masque Jeûne, Corps et le résumé). Les réglages sont maintenant en sections repliables.
- **Bilans** du mois et de l'année (onglet Stats), partageables en image.
- **Distance en km** sur les activités ponctuelles, avec records.
- **Objectifs du mois** (ex. « 100 km de vélo »), avec barre de progression.
- **Réparer la série** : une fois par mois, si elle s'est arrêtée il y a 3 jours ou moins.
- **Export chiffré** (AES-GCM 256, mot de passe jamais enregistré ; perdu, il est irrécupérable).

## Nouveautés v20

- **Longueurs de 25 m** pour les activités ponctuelles (natation) : champ facultatif avec conversion en mètres, record de longueurs et total dans les records. Les activités déjà saisies sont **modifiables** (bouton ✎).

## Nouveautés v19

- **Activités ponctuelles** : sur l'écran du jour (aujourd'hui ou un jour passé), ajoute une activité qui n'est ni quotidienne ni hebdomadaire (vélo, rando, match…). Elle valide la journée (série, boucliers, calendrier), rapporte 20 XP (3 par jour au plus), compte pour le badge « Touche-à-tout » et figure dans l'export CSV.
- **Records** : nombre total d'activités ponctuelles et temps cumulé, activité la plus longue ; le récap de la semaine les compte aussi.

## Nouveautés v18

- **Photos de progression** (onglet Corps) : ajout depuis l'appareil photo ou la galerie, réduites à 900 px, stockées uniquement sur l'appareil (IndexedDB, hors export et sauvegardes), comparaison avant / après, aperçu et suppression.
- **Page Nouveautés** : bandeau affiché une fois après une mise à jour, et bouton dans les réglages.
- **Récap de la semaine partageable** en image (Stats).

## Nouveautés v16

- **Résumé du jour** sur l'écran d'accueil : eau, sommeil, poids, jeûne en cours et défis, en un coup d'œil (touche une tuile pour ouvrir l'onglet). Désactivable dans les réglages.
- **Rappels santé** (en plus du rappel de journée) : boire de l'eau (plage horaire et fréquence au choix), pesée hebdomadaire (jour et heure), heure du coucher. Notifications locales, comme les autres : elles demandent que l'appli soit ouverte ou en arrière-plan.
- **Mesures du corps** : tour de taille, hanches, poitrine, bras, cuisse (cm, ou pouces si l'unité est en lb) avec courbe.
- **Habitudes** : cartes de chaleur eau et sommeil sur 12 semaines, et corrélations simples (« les jours où tu dors au moins 7 h, tu valides ta journée … % du temps »).
- **Défis** : pause et reprise (le temps de pause n'est pas compté), objectif sportif lié, récap de la semaine, partage d'une image du défi.
- **Personnalisation** : ordre et masquage des onglets, deux nouvelles couleurs (turquoise, rouge) et deux nouvelles flammes (rose dès 3 jours, dorée dès 14 jours).

