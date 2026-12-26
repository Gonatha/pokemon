# Cardfolio

Application web (PWA) pour recenser ses cartes à collectionner : rangement par série et par extension, image de chaque carte, case « Je l'ai » et prix actuel du marché (Cardmarket en €, TCGplayer en $).

> **Application non officielle.** Non affiliée, approuvée ou sponsorisée par Nintendo, The Pokémon Company International ou Creatures Inc. « Pokémon » et les noms/visuels des cartes sont des marques et œuvres de leurs détenteurs respectifs. Données et images via [TCGdex](https://tcgdex.dev). Prix indicatifs. Voir le bouton **Mentions** dans l'application.

## Fonctionnalités

- Toutes les séries et extensions, avec une barre de progression par extension
- Grille des cartes avec image ; les cartes manquantes sont grisées
- Filtres « Toutes / Je l'ai / Il me manque », recherche par nom ou numéro, tri par prix
- Fiche détaillée : tendance, prix moyen, prix bas, moyenne 30 jours, version holo, prix TCGplayer. On passe d'une carte à l'autre sans revenir en arrière (glisser du doigt, flèches ‹ ›, flèches du clavier) — dans une extension, une recherche ou un **classeur** (dans l'ordre des pochettes, d'une page à l'autre ; en refermant, le classeur s'ouvre à la page de la dernière carte vue)
- Valeur de ta collection et coût des cartes manquantes
- Quantité, état et cartes à échanger
- Cartes en français ou en anglais
- Export / import de ta collection (fichier JSON)
- **Comptes et sauvegarde en ligne** : connexion par e-mail et mot de passe, collection sauvegardée automatiquement et en continu entre appareils (fusion carte par carte), copie automatique chaque jour (voir ci-dessous)
- **Échanges entre collectionneurs** : tes doubles et les cartes qu'il te manque partagés (lien, amis ou public), partenaires trouvés automatiquement, propositions d'échange à valeur équilibrée
- **Scanner de cartes** : vise une carte avec la caméra (ou choisis une photo), l'app la reconnaît et te propose de la cocher — tu confirmes avant l'ajout. **Mode continu** : les cartes défilent devant la caméra, chacune est reconnue avec son prix et un « gling », et tu peux filmer la séance en haute qualité (voir ci-dessous)
- **Impression des cartes manquantes** : bouton « Imprimer les manquantes » d'une extension ; chaque carte à taille réelle (63 × 88 mm, 9 par feuille A4), avec un filigrane au choix (« MANQUANTE » par défaut), noir et blanc en option, traits de coupe — PDF à télécharger ou impression directe depuis l'app, pour les ranger dans le classeur en attendant la vraie
- **Classeurs virtuels** (page « Classeurs ») : création en trois étapes (format choisi à la souris ou au doigt sur une grille, nombre de feuilles, recto-verso ; contenu : classeur vide, extension complète — possédées, complète avec les manquantes réservées ou Master Set —, toute sa collection ou des cartes choisies ; couverture, couleurs, nom), classeur ouvert avec deux pages sur ordinateur et une sur mobile, glisser-déposer (déplacer, intervertir, plusieurs cartes à la fois, d'une page à l'autre, réordonner les pages ; bac « Mis de côté » pour poser une carte le temps de tourner les pages, puis la glisser ou la toucher vers sa pochette), poignées pour changer le format sans perdre de carte, annulation, valeur de chaque classeur et de chaque page (prix inconnus jamais comptés à zéro), statistiques financières et évolution, conseils contextuels. Ranger une carte ne change jamais les quantités possédées. Synchronisés avec le compte
- **Installable** sur téléphone et ordinateur, **fonctionne hors-ligne** (voir ci-dessous)

## Application installable (PWA)

L'app peut s'installer comme une vraie application et s'ouvrir hors-ligne (les cartes et images déjà consultées restent disponibles).

- **Android / Chrome / Edge** : un bouton **« Installer l'app »** apparaît, ou via le menu du navigateur → « Installer l'application ».
- **iPhone / iPad (Safari)** : bouton **Partager** → **« Sur l'écran d'accueil »**.
- **Ordinateur (Chrome/Edge)** : icône d'installation dans la barre d'adresse, ou le bouton « Installer l'app ».

Fichiers qui rendent cela possible : `manifest.webmanifest`, `sw.js` (service worker), dossier `icons/`.
Le service worker ne s'active que sur un site servi en **HTTPS** (ou `localhost`) — il reste inactif si on ouvre simplement `index.html` depuis le disque.

## Hébergement (gratuit)

Le site est 100 % statique : aucun serveur ni base de données à gérer.

### Option A — GitHub Pages (automatique)

Un workflow `.github/workflows/deploy-pages.yml` publie le site à chaque mise à jour de `main`.

1. Dans le dépôt : **Settings → Pages → Source : GitHub Actions**.
2. Pousser sur `main` (ou fusionner une pull request) : le site se déploie tout seul.
3. L'URL publique s'affiche dans l'onglet **Actions** et dans **Settings → Pages**
   (de la forme `https://<utilisateur>.github.io/pokemon/`).

### Option B — Cloudflare Pages ou Netlify

1. Créer un projet et le connecter à ce dépôt GitHub.
2. **Build command** : *(laisser vide)* — **Output directory** : `/` (racine).
3. Déploiement automatique à chaque push, avec un domaine personnalisé possible.

### En local (test rapide)

Ouvrir `index.html` dans un navigateur suffit pour voir l'app (connexion internet nécessaire).
Pour tester la partie installable/hors-ligne, il faut servir le dossier en HTTP, par exemple :

```bash
python3 -m http.server 8000
```

puis ouvrir `http://localhost:8000`.

## Données & stockage

- Cartes, images et prix : API gratuite [TCGdex](https://tcgdex.dev).
- **Images de secours** : TCGdex référence certaines cartes sans image, ou avec une image déclarée mais introuvable (extensions très récentes, reprints, galeries, promos, Mew « RGB » du 30ᵉ Anniversaire…). L'app utilise alors `data/image-fallbacks.json`, par ordre de priorité :
  1. l'**image exacte** via [Pokémon TCG API](https://pokemontcg.io) (version anglaise, badge « EN »), retenue uniquement si le numéro et le nom concordent ;
  2. l'**image exacte** chez Scrydex pour les extensions absentes de cette API (ex. promos MEP), retenue uniquement si le **nom lu sur la carte** (OCR) correspond — une carte dont on lit le nom d'une autre n'est jamais retenue ;
  3. à défaut, le **visuel d'une impression équivalente** chez TCGdex (badge « ≈ »), retenu uniquement si nom, illustrateur, PV et attaques (ou texte d'effet) sont identiques — l'illustration peut différer (ex. promo en illustration alternative).
  - Pour régénérer ce fichier (à faire quand de nouvelles extensions sortent) :

    ```bash
    python3 scripts/build-image-fallbacks.py
    ```

    L'étape OCR (2) nécessite Tesseract, Pillow et RapidFuzz ; sans eux elle est simplement sautée :

    ```bash
    sudo apt-get install -y tesseract-ocr && pip install pillow rapidfuzz
    ```

- **Reprints regroupés** : les « Collection Classique » s'affichent dans leur anniversaire (30ᵉ Anniversaire, Célébrations) au lieu d'une entrée séparée, avec un intertitre et un badge « ★ Classique ». Réglable dans `SET_GROUPS` (`index.html`).
- Ta collection est enregistrée dans ton navigateur (**localStorage**) : pense à **Exporter** régulièrement une sauvegarde.
- **Synchronisation cloud (optionnelle)** : en configurant Supabase, ta collection est sauvegardée en ligne et synchronisée entre tes appareils — voir la section ci-dessous.

## Scanner de cartes (caméra)

Bouton **📷 Scanner** dans l'en-tête. Entièrement **gratuit**, sans compte ni clé d'API :

1. Place la carte dans le cadre (bien éclairée, à plat, sans reflet sur le numéro).
2. L'app lit en continu le **numéro** en bas de la carte (ex. `025/165`, `TG05/TG30`, `SWSH050`) et le **nom** en haut, grâce à [Tesseract.js](https://tesseract.projectnaptha.com/) — un moteur de reconnaissance de texte open source qui tourne **dans le navigateur** (l'image ne quitte pas l'appareil).
3. La carte est retrouvée via TCGdex : le numéro + le nombre de cartes de l'extension identifient l'extension, le nom sert à départager (et à rattraper un chiffre mal lu).
4. L'app affiche la carte trouvée avec son image : **« ✓ Oui, je l'ai »** la coche (ou ajoute un exemplaire si tu l'as déjà), sinon choisis parmi les autres possibilités ou rescanne. Le scan reprend automatiquement pour la carte suivante.

### Mode continu (et vidéo de ta séance)

Bouton **Mode continu** dans la fenêtre du scanner : la caméra reste ouverte et chaque carte présentée est reconnue **toute seule**, sans toucher l'écran — idéal pour une ouverture de boosters ou pour trier une pile.

- À chaque carte reconnue : un petit **« gling »** (désactivable), son **nom**, son **extension**, son **numéro**, sa **rareté**, son **prix** du marché et l'indication **« Nouvelle ! »** ou **« Déjà dans ta collection ×n »**.
- Une carte gardée devant la caméra n'est annoncée qu'une fois. La liste de la séance affiche toutes les cartes reconnues et leur **valeur totale** ; rien n'est ajouté à ta collection sans ton accord (**« ＋ Je l'ai »** carte par carte, ou **« Tout ajouter »**, et **×** pour retirer une erreur de lecture).
- **Filmer la séance** enregistre une vidéo en **haute qualité** (résolution de la caméra, jusqu'au 1080p et au-delà, ≈ 9 Mb/s en 1080p) avec le bandeau d'infos de chaque carte et le « gling ». Au format **MP4** quand le navigateur le permet (lisible partout), sinon **WebM**. À la fin : **Télécharger** (ordinateur, Android) ou **Partager ou enregistrer dans Photos** (iPhone). La vidéo reste sur ton appareil : elle n'est envoyée nulle part.
- L'enregistrement s'arrête tout seul vers 1,5 Go (≈ 20 min en 1080p) pour ne pas saturer la mémoire du téléphone. Fermer le scanner pendant un enregistrement l'arrête et te propose la vidéo — elle n'est jamais perdue sans prévenir.

Autres options dans la même fenêtre : **choisir une photo** (utile si la caméra n'est pas autorisée) ou **taper le numéro / le nom**.

- La caméra nécessite un site en **HTTPS** (c'est le cas sur GitHub Pages) ou `localhost`.
- Le moteur de lecture (~5 Mo) est téléchargé depuis jsDelivr à la **première** ouverture du scanner, puis gardé en cache.
- Limites : les cartes très anciennes sans numéro « x/y », les cartes japonaises ou très abîmées peuvent ne pas être reconnues — la recherche manuelle reste disponible.

## Comptes & synchronisation cloud (Supabase)

Fonctionnalité **optionnelle** : sans configuration, l'app reste 100 % locale. Une fois activée, chaque personne crée un compte (e-mail + mot de passe) et retrouve sa collection sauvegardée en ligne sur tous ses appareils.

1. Crée un projet gratuit sur [supabase.com](https://supabase.com).
2. **Settings → API** : copie « Project URL » et la clé « anon public » dans `config.js`.
3. **SQL Editor** : colle le contenu de `supabase-setup.sql` et clique **Run** (crée les tables et leur sécurité). Le script peut être relancé sans risque à chaque mise à jour de l'app : **relance-le à chaque fois que `supabase-setup.sql` change** — une fusion dans `main` ne met pas à jour la base. Dernier changement : les sauvegardes automatiques gardent désormais la version d'AVANT la modification (les copies déjà faites ne sont pas réparées).
4. **Authentication → URL Configuration** : mets l'adresse du site (ex. `https://gonatha.github.io/pokemon/`) en **Site URL** et ajoute-la dans **Redirect URLs** (utilisée par les liens de confirmation d'adresse et de mot de passe oublié).
5. **Authentication → Providers → Email** : laisse **Email** activé. « Confirm email » activé (conseillé) = un e-mail de confirmation est envoyé à l'inscription ; désactivé = connexion immédiate. Mets la longueur minimale du mot de passe à **8** (l'app l'exige déjà).
6. Pousse les changements : le bouton **« Se connecter »** apparaît dans l'app.

> La clé « anon public » est **publique** (prévue pour le navigateur) : aucun risque à la committer. Ne mets **jamais** la clé « service_role » (secrète) dans `config.js`.
>
### Compte et profil

- **Inscription** (« Se connecter » → « Créer un compte ») : prénom, nom, date de naissance, pseudo, e-mail et mot de passe, en une seule fois.
  - **Prénom, nom, date de naissance** : informations **privées** (table `account_details`, lisible par la personne seule), jamais montrées aux autres.
  - **Pseudo** : le **profil d'échange**, seul nom visible des autres collectionneurs.
  - Le serveur crée les deux à la création du compte, même si l'adresse doit d'abord être confirmée par e-mail.
- **Connexion** : e-mail + mot de passe. **Mot de passe oublié** envoie un lien pour en choisir un nouveau. Les comptes créés avant (lien magique, sans mot de passe) utilisent « Mot de passe oublié » une fois pour choisir le leur.
- **Compte incomplet** (créé avant, ou pseudo déjà pris à l'inscription) : à la connexion, une fenêtre « Complète ton profil » demande ce qui manque avant de continuer.
- **Mon compte** : modifier ses informations, son pseudo et sa visibilité, changer de mot de passe, se déconnecter.

### Synchronisation et sauvegardes

- **Automatique et continue**, sans bouton à cliquer : chaque modification est envoyée environ 1 s après ; toutes les 15 s (app ouverte) une petite requête vérifie si un autre appareil a modifié la collection ; synchro aussi au retour sur l'app, au retour du réseau et en quittant l'app. En cas d'échec, nouvel essai automatique (5 s, 10 s… jusqu'à 1 min).
- **État visible** à côté du pseudo : ✓ sauvegardée · ⟳ en cours · ⏸ hors connexion (les modifications restent sur l'appareil et partent au retour du réseau) · ⚠ échec momentané.
- **Fusion carte par carte** : chaque modification est datée carte par carte (et prix perso par prix perso). À la synchronisation, l'app récupère la version en ligne, garde pour chaque carte la modification la plus récente, puis renvoie le résultat. Deux appareils utilisés hors-ligne ne s'écrasent donc plus ; une carte décochée sur un appareil reste décochée si c'est la modification la plus récente.
- **Copie quotidienne** : avant une modification, le serveur garde une copie de la version précédente si la dernière a plus de 20 h (30 copies conservées). **Mon compte → Voir les sauvegardes → Restaurer**.
- **Effacer mes données en ligne** (Mon compte) supprime collection, sauvegardes, informations personnelles, profil, listes et échanges. Le compte de connexion lui-même se supprime depuis le tableau de bord Supabase (Authentication → Users).
- L'export/import JSON reste disponible.

## Échanges entre collectionneurs

Bouton **⇄ Échanges** dans l'en-tête, quatre onglets :

| Onglet | Contenu |
|---|---|
| **Mes doubles** | les cartes réglées « Prêt à échanger » sur leur fiche |
| **Ce qu'il me manque** | les cartes manquantes des extensions où tu as **au moins une carte**. Une extension peut être exclue (« ne pas chercher cette extension »), une carte marquée prioritaire (☆) |
| **Partenaires** | ton code ami, tes amis, et les utilisateurs qui ont des cartes qu'il te manque et cherchent tes doubles (classés : échanges possibles dans les deux sens d'abord) |
| **Propositions** | propositions reçues et envoyées, et leur suivi |

**Profil et confidentialité** (Mon compte → Profil d'échange) :

- un **pseudo**, choisi à l'inscription (l'e-mail, le nom et la date de naissance ne sont jamais montrés) ;
- **qui voit mes listes** : *Privé* (par défaut, personne), *Amis* (amis ajoutés par code), *Public* (tout utilisateur connecté, et tu apparais dans ses partenaires possibles) ;
- **lien de partage** (désactivé par défaut) : une page lisible même sans compte, qui compare les listes à la collection du visiteur. « Nouveau lien » invalide l'ancien ;
- « J'accepte les propositions d'échange » ; **bloquer** et **signaler** un utilisateur. Bloquer annule les propositions en cours et cache chacun à l'autre.

Il n'y a **pas de messagerie libre** entre utilisateurs (public potentiellement jeune) : l'app propose, suit et met à jour ; la remise des cartes se fait entre vous, de préférence en main propre.

**Valeur des cartes dans un échange** : prix du marché Cardmarket (moyenne 30 jours, puis 7 jours, moyenne, tendance), le même pour les deux personnes (les prix perso ne comptent pas), réduit selon l'état :

| Mint / Near Mint / non précisé | Excellent | Good | Light Played | Played | Poor |
|---|---|---|---|---|---|
| 100 % | 85 % | 70 % | 60 % | 45 % | 25 % |

**Proposition automatique** : parmi tes doubles qu'il cherche et ses doubles qu'il te manque, l'app choisit l'échange qui fait passer **le plus de cartes possible** (les cartes prioritaires comptent double) avec un **écart de valeur sous le seuil** — 10 % de la plus grosse part, et au moins 1 € toléré pour les petites cartes ; réglable à 5, 10, 20 ou 30 %. À égalité, le plus petit écart puis la plus grosse valeur l'emportent. Les cartes sans prix ne sont pas choisies automatiquement. Tu peux ensuite cocher/décocher : l'écart se met à jour en direct.

**Déroulé d'une proposition** : en attente → **acceptée** (ou refusée, annulée, remplacée par une **contre-proposition**) → chacun clique **« Échange fait »** → **terminée**. Les deux collections sont alors mises à jour automatiquement (cartes données retirées, cartes reçues cochées avec leur état), une seule fois même avec plusieurs appareils.

Le serveur vérifie tout (sécurité au niveau des lignes et fonctions dans `supabase-setup.sql`) : on ne voit que les listes autorisées, on ne propose que des cartes réellement dans ses doubles et ceux de l'autre, on ne fait avancer une proposition que si son statut le permet, 20 propositions en attente au maximum.

## Mode administrateur & statistiques d'utilisation

Un compte administrateur voit un bouton **📊 Tableau de bord** (page `#admin`) avec, sur 7, 30 ou 90 jours et comparé à la période précédente :

- **Audience** : appareils actifs, utilisateurs connectés, actifs par jour (moyenne), fidélité à une semaine, nouveaux comptes, courbe d'activité quotidienne ;
- **Échanges** : propositions envoyées, taux d'acceptation, taux de finalisation, délai médian, valeur échangée, parcours envoyées → acceptées → terminées ;
- **Partage** : visibilité des profils, liens de partage, amitiés, doubles proposés et cartes recherchées ;
- **Utilisation** : fonctions les plus utilisées, extensions les plus ouvertes, collections sauvegardées ;
- **Qualité et modération** : erreurs JavaScript les plus fréquentes, signalements à traiter (traité / rejeté), blocages ;
- **Journal** : les 100 derniers événements, filtrables.

Chaque graphique a une vue tableau (« Voir les données »).

**Devenir administrateur** — dans Supabase → *SQL Editor*, après avoir exécuté `supabase-setup.sql` :

```sql
insert into public.admin_emails (email) values ('ton@email.fr');
```

Le compte avec cette adresse devient administrateur (immédiatement s'il existe, sinon à sa création). Pour retirer le droit : `delete from public.admins where user_id = '…'; delete from public.admin_emails where email = '…';`.

**Vie privée** : les statistiques n'existent que si la synchro en ligne est configurée. Elles utilisent un identifiant d'appareil aléatoire, sans adresse e-mail ni adresse IP enregistrée ; seuls les noms d'événements prévus (ouverture d'une extension, carte cochée, scan, proposition…) et quelques détails courts sont acceptés. Les événements sont conservés 13 mois et limités à 600 par heure et par appareil. Chacun peut les désactiver dans **Mentions** (case « Partager ces statistiques anonymes »). Seuls les administrateurs peuvent les lire.

## Tests

Aucune dépendance à installer pour les deux premières séries (Node 18+ et PostgreSQL suffisent) :

```bash
npm test            # logique pure (js/core.js) : fusion, listes, valeur, proposition équilibrée, cycle de vie
npm run test:sql    # schéma Supabase sur un vrai PostgreSQL (sécurité, sauvegardes, amis, échanges)
npm run test:e2e    # bout en bout dans Chromium (Playwright) : deux utilisateurs font un échange complet
```

- `test:sql` lance un serveur PostgreSQL temporaire (ou utilise `DATABASE_URL`) avec une imitation du schéma `auth` de Supabase.
- `test:e2e` simule TCGdex et Supabase (faux serveur en mémoire qui reproduit les règles du schéma) : aucun accès réseau. Un test de contrat vérifie que `js/cloud.js` appelle bien les fonctions et paramètres SQL réels.
- Les trois séries tournent sur GitHub Actions à chaque push (`.github/workflows/tests.yml`).

## Pistes d'évolution

- **Publication sur les stores** : une fois PWA, l'app peut être empaquetée pour le Play Store (TWA / Bubblewrap) et l'App Store (Capacitor). ⚠️ Vérifier au préalable les contraintes liées à la marque (le nom « Cardfolio » a justement été choisi pour s'en éloigner).

## Structure du projet

```
index.html              L'application (HTML + CSS + JS, sans dépendance)
js/core.js              Logique pure : fusion des collections, listes d'échange, valeur, proposition équilibrée
js/cloud.js             Comptes, synchronisation, sauvegardes, profil (Supabase)
js/trade.js             Échanges : cartes manquantes, partenaires, page partagée, propositions
js/track.js             Statistiques d'utilisation anonymes (file locale, envoi par lots)
js/admin.js             Tableau de bord administrateur (indicateurs, graphiques, modération, journal)
js/calendar.js          Calendrier des sorties France / Japon (page #calendrier)
js/print.js             Impression des cartes manquantes : mise en page en mm, PDF écrit à la main, fenêtre d'options
config.js               Configuration de la synchro cloud (vide = app locale)
data/image-fallbacks.json  Images de secours (généré par scripts/build-image-fallbacks.py)
scripts/                Outils (génération des images de secours)
supabase-setup.sql      Schéma à exécuter dans Supabase (tables, sécurité, fonctions)
tests/                  Tests : logique (Node), SQL (PostgreSQL), bout en bout (Playwright)
package.json            Scripts de test uniquement (le site n'a pas de build)
manifest.webmanifest    Métadonnées PWA (nom, icônes, couleurs)
sw.js                   Service worker (hors-ligne + cache)
icons/                  Icônes de l'application
.github/workflows/      Déploiement automatique GitHub Pages
.nojekyll               Désactive le traitement Jekyll de GitHub Pages
```
