# Mon Classeur Pokémon

Application web (PWA) pour recenser ses cartes à collectionner : rangement par série et par extension, image de chaque carte, case « Je l'ai » et prix actuel du marché (Cardmarket en €, TCGplayer en $).

> **Application non officielle.** Non affiliée, approuvée ou sponsorisée par Nintendo, The Pokémon Company International ou Creatures Inc. « Pokémon » et les noms/visuels des cartes sont des marques et œuvres de leurs détenteurs respectifs. Données et images via [TCGdex](https://tcgdex.dev). Prix indicatifs. Voir le bouton **Mentions** dans l'application.

## Fonctionnalités

- Toutes les séries et extensions, avec une barre de progression par extension
- Grille des cartes avec image ; les cartes manquantes sont grisées
- Filtres « Toutes / Je l'ai / Il me manque », recherche par nom ou numéro, tri par prix
- Fiche détaillée : tendance, prix moyen, prix bas, moyenne 30 jours, version holo, prix TCGplayer
- Valeur de ta collection et coût des cartes manquantes
- Quantité, état et cartes à échanger
- Cartes en français ou en anglais
- Export / import de ta collection (fichier JSON)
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
- Ta collection est enregistrée dans ton navigateur (**localStorage**) : pense à **Exporter** régulièrement une sauvegarde.
- ⚠️ Les données ne sont **pas synchronisées** entre appareils. Une synchronisation cloud (comptes utilisateurs) nécessiterait un backend — voir « Pistes d'évolution ».

## Pistes d'évolution

- **Comptes & synchronisation cloud** (collection partagée entre appareils, sauvegarde en ligne) : nécessite un backend (ex. Supabase/Firebase).
- **Publication sur les stores** : une fois PWA, l'app peut être empaquetée pour le Play Store (TWA / Bubblewrap) et l'App Store (Capacitor). ⚠️ Vérifier au préalable les contraintes liées à la marque Pokémon.

## Structure du projet

```
index.html              L'application (HTML + CSS + JS, sans dépendance)
manifest.webmanifest    Métadonnées PWA (nom, icônes, couleurs)
sw.js                   Service worker (hors-ligne + cache)
icons/                  Icônes de l'application
.github/workflows/      Déploiement automatique GitHub Pages
.nojekyll               Désactive le traitement Jekyll de GitHub Pages
```
