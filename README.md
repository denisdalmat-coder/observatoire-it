# Observatoire IT de la commande publique

Carte, tendances, radar des renouvellements et fiches acheteurs (avec coordonnées) des marchés publics
**Informatique & infrastructure** (France métropolitaine + DROM).

## 1. Utiliser l'observatoire sans rien installer

Ouvrir **`autonome/Observatoire-IT-commande-publique.html`** par double-clic (Edge, Chrome ou Firefox).

- Un seul fichier (≈ 1,4 Mo) : code, styles et contours géographiques intégrés.
- Ni Node.js, ni serveur, ni droits administrateur.
- Le jeu de démonstration fonctionne hors ligne ; la mise à jour depuis la source officielle demande un accès internet.
- Le fichier peut être copié sur une clé, un partage réseau ou envoyé par messagerie.

Pour une équipe, le plus simple est la **version publiée sur GitHub** (section 3) : une adresse web, des données mises à jour chaque nuit, un onglet et un résumé hebdomadaire dans Teams.

## 2. Mise à jour des données

| Source | Comment elle se met à jour |
|---|---|
| **Jeu de démonstration** (par défaut) | Figé : marchés **fictifs** (`src/data/demo.js`). Sert à montrer l'outil. |
| **DECP officielles** | Bouton **« Mettre à jour »** → **Télécharger les marchés IT** : l'outil interroge directement data.economie.gouv.fr (jeu `decp-2022-marches-valides`, ≈ 11 Mo filtrés côté serveur sur les CPV 30, 32, 48, 503, 642, 72). |
| **Fichier DECP** (secours) | Même fenêtre, « Ou importer un fichier » : CSV ou JSON téléchargé sur data.gouv.fr (fichiers consolidés). Utile si le réseau de l'organisation bloque l'API. |

Procédure :

1. Ouvrir l'observatoire → **Mettre à jour**. La fenêtre affiche la date de dernière publication et le nombre de marchés IT disponibles.
2. **Télécharger les marchés IT** → choisir « Remplacer » → **Charger**.
3. Le tri IT (CPV + mots-clés), la localisation, les dates d'échéance et les statuts du radar sont recalculés.

### Noms des acheteurs et titulaires

Le format DECP 2022 ne publie que les **numéros SIRET**, pas les noms. L'outil les complète **en tâche de fond** :

- **Communes et intercommunalités** : nommées et localisées immédiatement (référentiel geo.api.gouv.fr).
- **Autres acheteurs et entreprises** : API Recherche d'entreprises (annuaire SIRENE), qui limite à ≈ 30 requêtes par minute. Les plus gros marchés en cours passent en premier. Le compteur « Noms X / Y » de l'en-tête montre l'avancement ; ⏸ / ▶ pour suspendre ou reprendre.
- Les noms trouvés sont **mémorisés sur le poste** (stockage du navigateur, 180 jours) : la mise à jour suivante est quasi instantanée.
- La catégorie d'entreprise (PME, ETI, GE) et le type d'acheteur (commune, hôpital, État…) sont déduits au passage.

### Montants : ce que mesurent les totaux

Les DECP publient pour chaque marché un montant sur **toute sa durée**. Pour un **accord-cadre** (≈ 90 % des montants IT), c'est un **plafond** : la dépense réelle n'est pas publiée et reste souvent inférieure. L'outil en tient compte :

- **Volume annuel** (1ʳᵉ tuile) : chaque montant est ramené à 12 mois (montant × 12 / durée). La tuile indique la part de plafonds d'accords-cadres ; son infobulle rappelle la valeur totale sur la durée.
- **Marchés publiés plusieurs fois** (groupement de commandes où chaque membre déclare le marché, accord-cadre à plusieurs titulaires avec une ligne par titulaire) : les lignes restent visibles, mais le montant est **partagé** entre elles. Le marché n'est compté qu'une fois dans les totaux, la carte et les tendances.
- Rapprochement : même objet, même montant, même durée, notifié la même année.
- Dans le radar et les fiches, « max. » signale un plafond d'accord-cadre et « publié N fois » un marché partagé. L'export CSV contient le montant compté dans les totaux.

### Fiches acheteurs et coordonnées

**Où les trouver** :

- l'onglet **Acheteurs** liste les acheteurs selon les filtres en cours : marchés en cours, volume annuel, prochaine échéance, titulaire principal, coordonnées connues ;
- le bouton **« Fiche complète et coordonnées »** apparaît quand un acheteur est sélectionné sur la carte ;
- dans le radar, le **nom de l'acheteur** est cliquable.

**Ce que contient la fiche** :

- **Coordonnées de l'organisme** : adresse, téléphone du standard, courriel d'accueil ou formulaire de contact, site internet.
- Le **profil d'acheteur**, c'est-à-dire la plateforme où l'acheteur publie ses consultations.
- L'effectif et la date de création, avec des liens vers la fiche Service-Public (horaires, accès) et l'Annuaire des entreprises.
- **L'activité informatique** :
  - marchés en cours ;
  - volume annuel en cours et part de plafonds d'accords-cadres ;
  - prochaine échéance ;
  - répartition par segment ;
  - titulaires sortants.
- La liste de ses marchés (échus repliés).
- Les **avis BOAMP récents** :
  - les avis informatiques en tête ;
  - les rectificatifs d'une même consultation regroupés ;
  - mention « réponse jusqu'au … » tant qu'une consultation est ouverte.
- Trois actions :
  - **Copier les coordonnées** dans le presse-papiers ;
  - **Ses marchés (CSV)** ;
  - **Voir sur la carte**.

**Sources** (API publiques, sans compte) :

| Information | Source | Couverture |
|---|---|---|
| Adresse, téléphone, courriel, site | Annuaire de l'administration (Service-Public / DILA) | Mairies, départements, régions, intercommunalités, services et opérateurs de l'État. Environ 6 acheteurs sur 10 au total, 7 sur 10 pour les collectivités. |
| Profil d'acheteur, avis récents | BOAMP (DILA) | Tout acheteur qui publie au BOAMP, y compris les hôpitaux, les syndicats et les centrales d'achat. |
| Siège, effectif, création | Annuaire des entreprises (SIRENE) | Tous les acheteurs. Le siège sert d'adresse quand l'annuaire de l'administration ne connaît pas l'organisme. |

**Recherche groupée** : le bouton **« Compléter les coordonnées »** de l'onglet Acheteurs interroge l'annuaire par lots de 50.

- Comptez environ 30 secondes pour 1 500 acheteurs.
- On peut l'arrêter en cours de route.
- Les avis BOAMP et l'effectif sont cherchés à l'ouverture de chaque fiche.

**Mémorisation et export** :

- Tout est mémorisé **30 jours sur le poste**.
- **Exporter CSV** produit une ligne par acheteur : activité, prochaine échéance et coordonnées connues.

**Données personnelles** : seules les coordonnées des **organismes** sont reprises (standard, accueil, site).

- Les avis BOAMP nomment aussi l'agent chargé de chaque consultation (nom, courriel et téléphone directs).
- Ces données personnelles ne sont ni extraites, ni copiées, ni exportées. Le lien vers l'avis permet de les consulter à la source.

**Transparence** : quand l'annuaire ne connaît qu'un service rattaché, la fiche le nomme, par exemple « Service des ressources humaines » pour un ministère.

- Le service apparaît aussi dans la colonne « Service de l'annuaire » de l'export.
- On sait ainsi à qui correspondent le téléphone et le courriel.

### À savoir

- Le jeu officiel est réindexé après chaque publication : pendant quelques heures, l'API peut ne renvoyer qu'une partie des marchés. L'outil le détecte et le signale (« Revérifier » ou « Télécharger quand même »).
- Les seules données envoyées à l'extérieur sont des requêtes vers des API publiques :
  - data.economie.gouv.fr et geo.api.gouv.fr ;
  - recherche-entreprises.api.gouv.fr ;
  - api-lannuaire.service-public.fr et boamp-datadila.opendatasoft.com.

  Elles ne contiennent qu'un filtre CPV et des numéros SIREN publics.
- Un proxy d'entreprise peut bloquer ces API : utiliser alors l'import de fichier.
- Les échéances et statuts (J-180, publication imminente…) sont calculés **à la date du jour** à chaque ouverture : le radar avance tout seul.
- Les marchés chargés (source officielle ou fichier) sont **enregistrés sur le poste** (stockage IndexedDB du navigateur, ≈ 4 Mo) et **rouverts automatiquement** à l'ouverture suivante, en moins d'une seconde, même hors ligne. L'infobulle du badge de source indique la date d'enregistrement.
- À l'ouverture, l'outil vérifie si une publication plus récente des DECP est sortie : le bouton « Mettre à jour » porte alors la mention **NOUVEAU**.
- Le bouton ⟲ à côté du badge de source revient au jeu de démonstration **et efface** les données enregistrées.
- L'enregistrement est propre au navigateur et au poste : ouvrir le fichier dans Chrome après Edge, ou sur un autre poste, demande un nouveau téléchargement. Vider les données de navigation l'efface aussi.
- Après une évolution du format des données, une sauvegarde plus ancienne est ignorée et l'outil repart du jeu de démonstration. Il suffit alors de télécharger une fois les DECP. C'est le cas avec cette version, qui a corrigé le SIREN de l'UGAP (776 056 467) et ajouté le SIRET des services acheteurs.

## 3. Publier sur GitHub et dans Teams (mise à jour automatique)

Une fois publié, l'observatoire a une adresse web fixe (`https://<compte>.github.io/<dépôt>/`) :

- **chaque nuit**, GitHub télécharge les DECP, complète les noms et les coordonnées, puis republie le site avec les données du jour : les utilisateurs n'ont plus rien à télécharger ;
- **chaque lundi**, un résumé est publié dans le canal Teams : chiffres clés, renouvellements prioritaires, consultations informatiques ouvertes au BOAMP ;
- des **fichiers de données à adresse fixe** sont lisibles depuis Excel, Power BI ou tout autre outil (voir plus bas).

Tout se fait depuis le navigateur, sans rien installer sur le poste. Le service est gratuit pour un dépôt **public** (les données sont publiques).

### Étape 1 — Créer le dépôt et y déposer les fichiers

1. Sur github.com : **+** (en haut à droite) → **New repository**. Nom, par exemple `observatoire-it` ; visibilité **Public** ; ne cocher aucune option ; **Create repository**.
2. Sur la page du dépôt vide : lien **uploading an existing file**.
3. Ouvrir le dossier `depot-github` dans l'Explorateur, **tout sélectionner** (Ctrl+A), dont le dossier `.github`, et glisser la sélection dans la page. Attendre la fin du chargement puis **Commit changes**.
4. Vérifier que le dossier **`.github/workflows`** apparaît dans le dépôt. S'il manque :
   - **Add file → Create new file** ;
   - comme nom, taper `.github/workflows/mise-a-jour.yml` (les `/` créent les dossiers) ;
   - coller le contenu du fichier `mise-a-jour.yml`, puis **Commit changes**.

### Étape 2 — Activer la publication

1. Dépôt → **Settings → Pages**.
2. **Source** : choisir **GitHub Actions**.

### Étape 3 — Première mise à jour

1. Dépôt → onglet **Actions**. Si GitHub le demande, accepter l'activation des workflows.
2. Choisir **Mise à jour de l'observatoire** → **Run workflow** → **Run workflow**.
3. La première exécution dure **environ 1 h 40** :
   - ≈ 5 min pour les DECP, les coordonnées et la construction du site ;
   - 90 min au plus pour les noms, limitées par l'API SIRENE (≈ 60 par minute).

   Les noms restants sont complétés la nuit suivante, puis les nuits ne durent plus que quelques minutes. Une marque ✓ verte signale la fin de l'exécution.
4. L'adresse du site s'affiche dans **Settings → Pages** (« Your site is live at… »). Le badge de source du site indique **« Données partagées »**.

Ensuite, la mise à jour tourne seule chaque nuit vers 4 h 30. La DILA réindexe parfois les DECP pendant la nuit. Dans ce cas, le script attend jusqu'à une heure, puis garde les données de la veille plutôt que de publier un jeu incomplet.

### Étape 4 — Ajouter l'observatoire dans Teams

**A. Application Teams « Observatoire IT »** : l'observatoire s'affiche dans Teams.

Le paquet de l'application est régénéré chaque nuit, déjà réglé sur l'adresse de votre site : `https://<compte>.github.io/<dépôt>/observatoire-teams.zip`.

1. Télécharger ce fichier, **sans le décompresser**.
2. Dans Teams : **Applications** → **Gérer vos applications** → **Charger une application**. Selon les droits accordés par votre organisation :
   - **Charger une application personnalisée** : l'application est installée tout de suite ;
   - sinon, **Soumettre une application à votre organisation**. L'administrateur Teams l'approuve dans le centre d'administration (*Applications Teams → Gérer les applications*). Elle apparaît ensuite dans **Applications → Créé pour votre organisation**.
3. Dans le canal :
   - cliquer sur **+** (à côté des onglets) et chercher **Observatoire IT** ;
   - choisir la vue d'ouverture : Carte, Radar des renouvellements, Acheteurs ou Tendances ;
   - cliquer sur **Enregistrer**.

   On peut ajouter plusieurs onglets, par exemple « Radar IT » et « Acheteurs IT ». L'onglet marche aussi dans une conversation de groupe.
4. L'application s'ouvre aussi seule dans la barre latérale de Teams. Clic droit → **Épingler** pour la garder.

Pour l'administrateur :

- l'application ne demande **aucune permission** et ne lit aucune donnée Teams (ni bot, ni accès au compte) ;
- elle affiche le site public dans un onglet ;
- dans Teams uniquement, le site charge la bibliothèque officielle de Microsoft (res.cdn.office.net), avec une empreinte de vérification.

Si un téléchargement (export CSV) ou une copie est bloqué dans Teams, ouvrir l'onglet dans le navigateur (menu **⋯** de l'onglet).

**B. Onglet « Site web »** : sans installation ni approbation.

1. Dans le canal : **+** → application **Site web**.
2. Nom de l'onglet : `Observatoire IT`. Adresse : celle du site GitHub Pages.

Selon la version de Teams, cet onglet affiche le site ou l'ouvre dans le navigateur.

### Étape 5 — Résumé hebdomadaire dans le canal

**Dans Teams** :

1. Sur le canal : **⋯ → Workflows**.
2. Choisir le modèle **« Publier dans un canal lorsqu'une requête webhook est reçue »** (en anglais : *Post to a channel when a webhook request is received*).
3. Valider l'équipe et le canal.
4. Copier l'**adresse** affichée à la fin.

**Dans GitHub** :

1. Dépôt → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name : `TEAMS_WEBHOOK_URL`. Secret : coller l'adresse copiée.
3. **Add secret**.

Pour tester sans attendre le lundi : **Actions → Mise à jour de l'observatoire → Run workflow**, cocher **« Publier aussi le résumé dans le canal Teams »**.

Cette adresse permet à n'importe qui de publier dans le canal : elle ne doit être collée nulle part ailleurs que dans ce secret. Le message est publié par le compte qui a créé le workflow Teams, avec la mention « via Workflows ». Un canal **privé** demande de choisir « Publier en tant que : Utilisateur » dans le workflow.

### Réglages facultatifs

Dans **Settings → Secrets and variables → Actions → onglet Variables** :

| Variable | Effet | Défaut |
|---|---|---|
| `JOURS_TEAMS` | Jours d'envoi du résumé, 1 = lundi … 7 = dimanche (`1,4` = lundi et jeudi, `1,2,3,4,5` = chaque jour ouvré) | `1` |
| `BUDGET_MINUTES` | Minutes consacrées aux noms SIRENE par nuit | `90` |

L'heure de la mise à jour se change dans `.github/workflows/mise-a-jour.yml` (ligne `cron`, heure UTC).

### Données à adresse fixe (Excel, Power BI, autres outils)

| Fichier | Contenu |
|---|---|
| `…/radar.csv` | Marchés en cours triés par urgence de renouvellement (mêmes colonnes que l'export du radar) |
| `…/acheteurs.csv` | Un acheteur par ligne : activité, prochaine échéance, coordonnées |
| `…/resume.json` | Chiffres clés et renouvellements prioritaires (ceux du message Teams) |
| `…/donnees.json` | Jeu complet lu par l'observatoire |
| `…/observatoire-hors-ligne.html` | Fichier autonome du jour, à télécharger pour un usage hors ligne |
| `…/observatoire-teams.zip` | Application Teams (étape 4 A) |

Une vue précise s'ouvre directement en ajoutant `?vue=radar` à l'adresse (ou `acheteurs`, `tendances`, `cadre`). C'est pratique pour un favori ou un lien dans un message.

Dans Excel : **Données → À partir du web**, coller l'adresse du CSV. **Actualiser tout** recharge les données du jour.

### Bon à savoir

- Après **60 jours sans modification du dépôt**, GitHub suspend les tâches planifiées et prévient par courriel. Un clic sur **Enable workflow** (onglet Actions) les relance ; modifier un fichier du dépôt remet aussi le compteur à zéro.
- Le site est **public** : quiconque a l'adresse peut le consulter. Il ne contient que des données publiques (DECP, annuaires officiels, BOAMP).
- Chaque utilisateur peut toujours lancer **Mettre à jour** dans le site. Ses données restent alors propres à son navigateur, jusqu'à la publication partagée suivante.
- **En cas d'échec**, une croix rouge apparaît dans l'onglet Actions et GitHub envoie un courriel. Le site garde alors la version précédente. Le détail de chaque étape s'affiche en cliquant sur l'exécution.

## 4. Développement (nécessite Node.js)

```
npm install
npm run dev        # serveur local http://localhost:5173
npm run build      # version web classique dans dist/ (à héberger sur un serveur)
npm run autonome   # régénère le fichier HTML autonome dans autonome/
npm run geo        # régénère les contours (public/geo) depuis les fichiers Etalab
```

Node.js peut s'installer **sans droits administrateur** depuis l'archive ZIP officielle (nodejs.org → « Windows Binary (.zip) »), extraite dans le dossier utilisateur — si la politique informatique du poste l'autorise.

## Structure

```
src/
  data/        référentiels (seuils 2026-27, segments, CPV, statuts) + jeu de démonstration
  lib/         règles métier (échéance, tranche, statut radar, score), import DECP, export CSV,
               source officielle (dataEconomie.js), noms SIRENE (sirene.js), sauvegarde locale (stockage.js),
               coordonnées des acheteurs : annuaire Service-Public, BOAMP, SIRENE (coordonnees.js),
               lecture des données partagées publiées chaque nuit (partage.js)
  hooks/       chargement des contours géographiques, résolution des noms en tâche de fond
  components/  carte D3, filtres, tendances (Recharts), radar, acheteurs et fiche acheteur,
               cadre réglementaire, import
scripts/       préparation des contours, génération du fichier autonome,
               mise à jour nocturne (maj-donnees.mjs), résumé Teams (notifier-teams.mjs),
               paquet de l'application Teams : manifeste et icônes (app-teams.mjs)
public/teams-config.html            page de configuration de l'onglet Teams (choix de la vue)
.github/workflows/mise-a-jour.yml   tâche planifiée GitHub : mise à jour, publication, message Teams
```

Après une modification du manifeste Teams, augmenter `VERSION` dans `scripts/app-teams.mjs` : Teams ne met à jour une application déjà installée que si son numéro de version augmente.

Essai local de la mise à jour nocturne (les fichiers sont écrits dans `public/`, ignorés par le dépôt) :

```
node scripts/maj-donnees.mjs                      # BUDGET_MINUTES=5 pour un essai court
$env:APERCU="true"; node scripts/notifier-teams.mjs   # affiche la carte Teams sans l'envoyer
```
