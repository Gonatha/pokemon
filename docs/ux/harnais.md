# Le harnais UX : garder la maîtrise du design

Trois barrières, de la plus automatique à la plus humaine.

| Barrière | Question | Commande | Qui tranche |
|---|---|---|---|
| **1. Budget** | L'écran est-il devenu moins lisible, moins touchable, plus chargé ? | `npm run test:ux` (CI : « Budget UX ») | La machine |
| **2. Captures** | Est-ce plus beau et plus clair ? | `npm run ux:captures` | L'œil, avant / après |
| **3. Accord** | Est-ce ce que je veux pour mon app ? | étiquette `design-validé` sur la PR (CI : « Accord design ») | **Le propriétaire, lui seul** |

## 1. Le budget

14 écrans × 3 tailles (téléphone 390 px, petit téléphone 360 px, ordinateur 1280 px), avec une collection de
démonstration et un faux catalogue (polices du système : les hauteurs diffèrent un peu des captures) : mêmes chiffres à chaque passage, sans réseau. On mesure le débordement horizontal,
les cibles tactiles sous 24 et 44 px, les textes sous 12 px, les contrastes insuffisants, le nombre de tailles
de police, et la hauteur à parcourir avant le premier contenu utile.

`tests/ux/budget.json` contient les plafonds. **Ils ne font que baisser** : `npm run ux:budget` abaisse ce qui
s'est amélioré et refuse de relever quoi que ce soit (`-- --details` montre les éléments fautifs). Relever un plafond
se fait à la main, avec l'accord du propriétaire et une ligne dans `decisions.md`.

## 2. Les captures

`npm run ux:captures` compare `origin/main` au dossier de travail, avec les vraies cartes, et écrit une galerie dans
`scripts/.cache/ux-galerie/index.html`. Options : `-- --avant <ref>`, `--ecrans accueil,fiche`, `--sans-avant`, `--fige`.

## 3. L'accord

Sur une PR, le contrôle « Accord design » passe au rouge si l'apparence change (styles, structure de la page, icônes),
si un plafond est relevé ou si le harnais est modifié. Le juge est la version déjà dans `main` : une PR ne peut pas
réécrire la règle qui la juge. Pour accepter : regarder les captures, puis poser
l'étiquette `design-validé`. Un nouvel envoi de code, ou une réouverture, retire l'étiquette : l'accord vaut pour ce qui a été vu.
Les changements sans effet visuel ne sont pas concernés, la boucle autonome continue de les livrer seule.

## À activer une fois par le propriétaire

`main` n'est pas protégée (vérifié le 22 décembre 2026) : un contrôle rouge **n'empêche pas** GitHub de fusionner, seules
les consignes retiennent les agents. Pour en faire un vrai verrou : GitHub → Settings → Branches → règle sur `main` →
« Require status checks to pass », et cocher « Accord design », « Budget UX (Chromium) » et les autres tests.

## Ce que le harnais ne garantit pas

- La hauteur avant le contenu a 40 px de tolérance (une ligne de texte, selon les polices de la machine) : un recul
  plus petit passe inaperçu.
- Le script qui juge vient de `main`, mais le fichier `design.yml` exécuté est celui de la PR : une PR qui le modifierait pour ne
  rien vérifier passerait au vert. Un tel changement se voit dans le diff ; le relecteur le refuse.
- Les agents utilisent le compte GitHub du propriétaire : techniquement, l'un d'eux **pourrait** poser l'étiquette.
  C'est interdit par `CLAUDE.md`, et l'historique de la PR le montrerait, mais ce n'est pas un verrou.
- Le HTML fabriqué par le JavaScript n'est pas repéré par « Accord design ». Le budget et les captures le couvrent.
- Les textes posés sur une image ne sont pas mesurés en contraste : à juger sur les captures.
- Un écran absent de `ECRANS` (`scripts/ux/ecrans.js`) n'est pas surveillé. Pas encore couverts : compositeur
  d'échange, partenaires, scan en continu, admin, assistant de classeur.
