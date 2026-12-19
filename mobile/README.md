# Cardfolio — applications iOS et Android

Ce dossier contient la **coque native** de Cardfolio, faite avec
[Capacitor](https://capacitorjs.com). Elle embarque les fichiers du site et les affiche
dans une vraie application, publiable sur l'App Store et Google Play.

Le **site reste 100 % statique** : rien ici n'est nécessaire pour l'ouvrir ou le déployer.
`mobile/` ne sert qu'à produire les applications des stores.

```
mobile/
├── capacitor.config.json   identifiant (io.github.gonatha.cardfolio), nom, dossier web
├── copier-site.js          copie le site dans www/ (refait à chaque build)
├── assets/                 icône 1024 px et écrans de démarrage (sources)
├── android/                projet Android Studio (permission caméra déjà ajoutée)
└── ios/                    projet Xcode (texte d'autorisation caméra déjà ajouté)
```

> ⚠️ **Mises à jour** : l'application embarque une copie du site. Une modification du site
> n'arrive dans l'application qu'après un **nouveau build envoyé aux stores**.

## 1. Préparer le poste (une seule fois)

- **Node.js 24** ou plus récent.
- **Android** : [Android Studio](https://developer.android.com/studio), sur Windows, macOS ou Linux.
- **iOS** : un **Mac avec Xcode**. Sans Mac, utilise un service de build dans le cloud
  (Codemagic, Ionic Appflow…).

```bash
cd mobile
```

```bash
npm install
```

## 2. Construire et tester

```bash
npm run android     # copie le site, synchronise, ouvre Android Studio
```

```bash
npm run ios         # copie le site, synchronise, ouvre Xcode (sur Mac)
```

Lance ensuite l'application sur un émulateur ou un téléphone branché (bouton ▶).
Vérifie au minimum : ouverture hors ligne, scanner (autorisation caméra), connexion,
lien de partage (il doit pointer vers `https://gonatha.github.io/pokemon/`).

Les icônes et écrans de démarrage sont déjà générés. Pour les refaire après avoir changé
`assets/icon-only.png` : `npm run icones`.

## 3. Comptes développeur

| | Google Play | App Store |
|---|---|---|
| Inscription | [Play Console](https://play.google.com/console), 25 $ une fois | [Apple Developer Program](https://developer.apple.com/programs/), 99 $/an |
| Délai | Vérification d'identité : quelques jours | Validation : 1 à 2 jours |
| Particularité | Compte personnel récent : **test fermé avec 12 testeurs pendant 14 jours** avant la mise en production | Relecture humaine de chaque version |

## 4. Publier sur Google Play

1. Android Studio → **Build → Generate Signed App Bundle** → crée une **clé d'envoi**
   (fichier `.jks`). **Garde-la en lieu sûr, hors du dépôt** : sans elle, plus de mises à jour.
2. Play Console → **Créer une application** → nom « Cardfolio », langue français, application gratuite.
3. Active la **signature d'application par Google Play** (proposée par défaut).
4. Remplis la fiche et les questionnaires avec [`docs/publication-stores.md`](../docs/publication-stores.md)
   (textes, sécurité des données, classification, public cible).
5. **Tests → Test fermé** : envoie le `.aab`, invite 12 testeurs, attends 14 jours.
6. **Production** : envoie la version et demande la publication.

## 5. Publier sur l'App Store

1. Dans Xcode : **Signing & Capabilities** → choisis ton équipe Apple Developer.
2. [App Store Connect](https://appstoreconnect.apple.com) → **Nouvelle app** →
   identifiant de lot `io.github.gonatha.cardfolio`, nom « Cardfolio ».
3. Xcode → **Product → Archive** → **Distribute App → App Store Connect**.
4. Teste avec **TestFlight** sur ton iPhone.
5. Remplis la fiche, la **confidentialité de l'app** et les **notes pour la relecture**
   (avec un **compte de démonstration** : Apple doit pouvoir tester les échanges) avec
   [`docs/publication-stores.md`](../docs/publication-stores.md), puis soumets la version.

## 6. À chaque nouvelle version

1. Augmente le numéro de version :
   - Android : `versionCode` (+1) et `versionName` dans `android/app/build.gradle` ;
   - iOS : **Version** et **Build** dans Xcode (cible App → General).
2. `npm run android` / `npm run ios`, puis recommence l'envoi (étapes 4 ou 5).

## Réglages Supabase à vérifier

Supabase → **Authentication → URL Configuration** : la *Site URL* et les *Redirect URLs*
doivent contenir `https://gonatha.github.io/pokemon/` (déjà le cas pour le site). Dans
l'application, les e-mails de confirmation et de mot de passe renvoient vers le site : c'est
`SITE_URL` dans `config.js` qui le décide.
