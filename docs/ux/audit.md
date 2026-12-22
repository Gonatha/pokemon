# Audit de l'application : ce qui gêne, et par quoi commencer

Audit du 22 décembre 2026, 13 écrans, sur téléphone (390 et 360 px) et ordinateur (1280 px).
Chaque preuve est qualifiée : **mesuré** (sonde dans l'app, données de démonstration), **vu** (capture),
**lu** (dans le code), **supposé** (à confirmer). Effort : **S** quelques lignes, **M** un écran, **L** plusieurs écrans.
Les numéros de ligne sont ceux du 22 décembre ; sans autre nom de fichier, il s'agit d'`index.html`.

> **Suivi, 22 décembre 2026** — lot 1 réalisé : C1 à C11, C13, C14 (prix cher), C16 à C18, C20, C23, C24 et la case de C19.
> Ses décisions sont dans `decisions.md` (section 5 : oui à 1, 2 et 4 ; non à 3) et réalisées avec C15.
> Restent : C12, C19 (repli), C21, C22, C25. Les numéros de ligne ci-dessous sont ceux d'**avant** le lot 1.

## 1. Verdict

- **Déjà bon** : l'identité « classeur » (vert, or, papier), le mode sombre, les contrastes (aucun défaut mesuré),
  la page d'un classeur ouvert, et des prix qui se chargent tout seuls.
- **Ce qui fait amateur** : des défauts de finition visibles partout (badges étirés, bouton Scanner qui mord sur son
  voisin, menu coupé) et trop de choses avant les cartes.
- **Plus grave que l'esthétique** : trois écrans disent faux ou perdent des données (C1, C2, C3).
- **Face aux concurrents** : d'après leurs fiches, nos fonctions sont comparables et gratuites. L'écart supposé est la
  finition ; nous n'avons pas manipulé leurs applications.
- **Conclusion** : pas besoin de tout redessiner. Réparer, ranger, puis choisir une direction sur quatre points.

## 2. Constats, du plus grave au moins grave

### Graves : l'app trompe ou perd quelque chose

| N° | Écran | Constat et preuve | Cause | Solution la plus simple | Effort |
|---|---|---|---|---|---|
| C1 | Extension, fiche | Décocher « Je l'ai » efface aussi le nombre d'exemplaires, l'état et l'offre d'échange, sans question ni annulation. **Mesuré** sur une carte en 3 exemplaires. | `setOwned`, 2218 ; appels 2230 et 2744 | Demander confirmation **seulement** si la carte a plusieurs exemplaires, un état ou une offre. | S |
| C2 | Mes doubles | « Valeur estimée 0,00 € » alors que les prix sont affichés dessous. **Mesuré** après 5 s, il ne se corrige pas. | 2299 et 2306 : calculé une fois, jamais rafraîchi | Afficher « — » sans prix, et mettre le chiffre à jour dans `updateGlobal` (2797). | S |
| C3 | Extension | Avec le filtre « Il me manque », une recherche sans résultat affiche « Bravo, l'extension est complète ! ». **Mesuré.** | 2185 : le message ignore la recherche | Si une recherche est saisie : « Aucune carte ne correspond », avec « Effacer la recherche ». | S |
| C4 | Extension | La recherche saisie dans une extension reste active dans la suivante, qui paraît presque vide. **Mesuré.** | `openSet`, 1723 : `query` n'est pas vidé (il l'est pour Explorer, 1791) | Vider `query` en changeant d'extension. | S |

### Forts : visibles par tous, tous les jours

| N° | Écran | Constat et preuve | Cause | Solution la plus simple | Effort |
|---|---|---|---|---|---|
| C5 | Extension, doubles | Les badges ×3 et NM font 70 px de haut au lieu de 18 et cachent la carte. **Mesuré.** | `.trade` (529, 680, 681), prévu pour les propositions d'échange, touche aussi `.tag.trade` | Écrire `.trade:not(.tag)` dans ces trois règles. | S |
| C6 | Barre du bas | Scanner déborde de 9 px sur Échanges (390 px), de 15 px (360 px). **Mesuré.** | `#scanBtn` (708) l'emporte sur la règle mobile (927) : marge **et** remplissage | Écrire `.sections>#scanBtn{margin-left:0;padding-inline:0}` dans le bloc mobile (917). Vérifié : 74 px, comme les autres. | S |
| C7 | Menu Plus, ordinateur | 192 px du menu sont hors écran ; environ 76 px quand « Se connecter » est affiché. **Mesuré.** | `.settings`, 712 : `left:0` | `left:auto;right:0`. Vérifié : plus de débordement. | S |
| C8 | Extension, téléphone | 586 px avant la première carte, sur 844. Quatre boutons de même poids, une ligne « prix chargés », un logo sur sa propre ligne. **Mesuré.** | 1999 à 2004 ; grille 955 ; logo 986 | Ranger les actions dans un bouton « ⋯ » à côté du tri, logo à côté du titre. Essayé : environ **400 px**. | M |
| C9 | Fiche, téléphone | Le prix est à 1 056 px, sous la limite de 827 px : il faut défiler, alors qu'il est la raison d'ouvrir la fiche. **Mesuré.** | Ordre de la fiche : 2627 à 2640 | Mettre la ligne « Prix compté » juste sous le titre ; le détail reste en bas. | S |
| C10 | Fiche, téléphone | Le bouton × part avec le défilement : il faut remonter pour fermer. **Mesuré.** | `.close`, 306 et 652 : position absolue | Le rendre collant en haut de la fenêtre. Essayé : il reste visible. | S |
| C11 | Mes classeurs, téléphone | Un résumé de 438 px passe avant les classeurs, qui commencent à 626 px. Il répète l'accueil. **Mesuré.** | `renderList`, `js/binder.js:1266` | Placer les classeurs d'abord. Essayé : le premier est à **166 px**. | S |
| C12 | Collection | Revenir d'une extension à une autre remet la page tout en haut : on perd sa place. **Mesuré.** | `scrollTo` à chaque ouverture : 1683, 1749 | Mémoriser la position par adresse, la rendre au retour seulement. | M |

### Moyens : confusion et manque de cohérence

| N° | Écran | Constat et preuve | Cause | Solution la plus simple | Effort |
|---|---|---|---|---|---|
| C13 | Scanner | Le × recouvre la fin de la première ligne d'explication. **Vu et mesuré.** | 450 : seul le titre réserve la place | Donner cette marge au bloc titre et texte (3533) ; raccourcir le texte à une phrase. | S |
| C14 | Partout | Le rouge a quatre sens : action, prix de 20 € et plus, baisse, lien. Une carte chère ressemble à une carte en baisse. **Lu et vu.** | `.price.hot`, 267 et 2094 ; `.drop`, 766 | Prix cher en gras, sans rouge. Le reste : décision 2. | S puis M |
| C15 | Partout | Quatre styles pour le même choix : noir (extension), vert (calendrier), encadré (échanges), rouge (connexion, où deux boutons rouges disent « Se connecter »). **Vu.** | 861 ; `js/calendar.js:479` ; 892 ; `js/cloud.js:443` | Un seul composant `.seg`, vert pâle quand il est choisi. | M |
| C16 | Navigation | Menu ouvert : « Collection » et « Plus » sont tous deux allumés. **Vu.** Aucun onglet n'est annoncé comme page courante aux lecteurs d'écran. **Lu.** | 705, et `route` 1673 | Menu ouvert : fond neutre. Poser `aria-current="page"`. | S |
| C17 | Calendrier | 94 liens de 20 px de haut (minimum conseillé : 24) et une page de 12 590 px. **Mesuré.** | `js/calendar.js:524` et 526 | 6 px d'espace en haut et en bas : 32 px de haut. Coût mesuré : page 5 % plus longue. | S |
| C18 | Calendrier | « Aujourd'hui » est coupé au bord droit. **Vu.** | `.cal-years`, défilement caché, `js/calendar.js:546` ; ordre 298 | Placer « Aujourd'hui » en premier. | S |
| C19 | Ce qu'il me manque | 84 cartes sur 15 258 px dans la démonstration (638 avec les vraies extensions). Case « ne pas chercher » de moins de 24 px. **Mesuré.** | Repli au-delà de 3 extensions seulement, `js/trade.js:123` ; case 526 | Replier dès 2 extensions, agrandir la case et sa zone. | S |
| C20 | Extension, ordinateur | « Imprimer les manquantes » passe seul à la ligne. **Vu.** | Six éléments sur une ligne, 867 à 872 | Réglé par C8. | — |
| C21 | Classeur ouvert, téléphone | La barre « Pages / Modifier » couvre le bas de la page tant qu'on n'a pas défilé. **Vu.** | `.bd-bar` collante, `js/binder.js:939` et 1060 | Regrouper les deux conseils en un (1711) pour remonter la page ; la barre ensuite. | M |
| C22 | Connexion, accueil | « Near Mint », « Light Played » en anglais ; conseils de 2 lignes un peu partout. **Vu.** | 1203 et 1204 | Garder les sigles, écrire « Quasi neuve », « Peu jouée ». | S |

### Légers

- **C23** Fiche sur ordinateur : 4 px de défilement horizontal dus à une infobulle invisible (108). Ne l'afficher qu'au survol. **S**
- **C24** Textes de 11 px et moins : barre du bas, badges, progression. Monter à 12 px (927, 181, 662, 984). **S**
- **C25** Une vingtaine de tailles de texte dans la feuille de style principale, et chaque règle importante est écrite
  deux ou trois fois : c'est la source de C5, C6 et C13. Réduire à 7 tailles au fil des lots. **L**

## 3. Parcours clés

Gestes comptés depuis l'accueil, sans compter le défilement ni la frappe. **Lu** dans le code et vu dans les écrans.

| Je veux… | Aujourd'hui | Frictions | Objectif |
|---|---|---|---|
| Ajouter une carte (extension commencée) | 2 : extension, « Je l'ai » | 586 px avant les cartes, place perdue au retour (C8, C12) | 2, sans défiler |
| Ajouter une carte (nouvelle extension) | 3 : série, extension, « Je l'ai » | Il faut connaître l'extension | 2, par la recherche |
| Ajouter en scannant | 2 : Scanner, « Oui, je l'ai » | Texte d'explication masqué (C13) | 2 |
| Voir un prix (extension connue) | 1 : le prix est sur la vignette | Dans la fiche, il est caché plus bas (C9) | 1 |
| Voir le prix d'une carte par son nom | 3 et plus : Plus, Explorer, « Voir ses cartes » | La recherche de l'accueil ne trouve que des extensions ; celle par nom est cachée dans le scanner | 1 |
| Savoir ce qu'il me manque | 2 : Échanges, « Ce qu'il me manque », ou extension puis filtre | Rangé sous « Échanges », page très longue (C19) | 1 ou 2 |
| Ranger en classeur | 3 : extension, « Ajouter au classeur », confirmer | Bouton noyé parmi quatre (C8), classeurs sous un résumé (C11) | 3, plus lisibles |

## 4. Refonte proposée

**Lot 1 : réparer et ranger, sans perdre une fonction.** À faire tout de suite.

- Justesse : C1, C2, C3, C4.
- Finition : C5, C6, C7, C10, C13, C16, C23, et le prix cher sans rouge (C14).
- Simplification : C8 (actions rangées sous « ⋯ », avec leur libellé complet), C9, C11, C17, C18.
- Ce qu'on perd : un geste de plus pour actualiser les prix, tout cocher, imprimer ou ranger une extension.
- Preuves attendues : débordement à 0 sur tous les écrans, extension mobile vers 400 px, liens sous 24 px du calendrier à 0,
  un test pour chacun des constats C1 à C4, captures avant et après.

**Lot 2 : un seul langage visuel.** C14, C15, C22, C24 : une couleur par sens, un seul style de choix, 7 tailles de texte.
Attend la décision 2.

**Lot 3 : retrouver vite.** Recherche unique de cartes et d'extensions, tolérante aux fautes ; retour à sa place (C12) ;
derniers ajouts. Attend la décision 1.

**Lot 4 : ce qui me manque et classeurs.** C19, C21, et la place de chaque chose dans la navigation. Attend les décisions 3 et 4.

## 5. Décisions pour le propriétaire

1. **La recherche de l'accueil doit-elle trouver aussi les cartes ?**
   Options : (a) extensions seulement, comme aujourd'hui ; (b) un seul champ pour cartes et extensions.
   **Recommandé : b.** On perd l'utilité de la page « Explorer » pour les Pokémon ; hors ligne, seules les extensions
   déjà ouvertes répondraient.
2. **Que veut dire le rouge ?**
   Options : (a) action et alertes, comme aujourd'hui ; (b) l'action principale seulement, le vert pour ce qui est choisi ou acquis.
   **Recommandé : b.** On perd un peu de contraste d'ambiance, notamment les filtres noirs.
3. **Où ranger « Ce qu'il me manque » ?**
   Options : (a) sous Échanges ; (b) dans Collection, avec un raccourci depuis Échanges.
   **Recommandé : b.** C'est d'abord une question de collection. On perd l'habitude des utilisateurs actuels.
4. **Faut-il garder le résumé dans « Mes classeurs » ?**
   Options : (a) le placer sous les classeurs (lot 1) ; (b) ne garder que « 58 cartes à ranger ».
   **Recommandé : b**, après le lot 1. On perd un double des chiffres de l'accueil.

## Limites

Les images du mode « captures » sont prises avant la fin du calcul automatique : le « — » et le bouton « Calculer la valeur »
de l'accueil disparaissent d'eux-mêmes (**mesuré**). Le titre « sv01 » vient des données de démonstration.
Le scanner a été vu avec une fausse caméra, sans lecture réelle. Le profil, l'échange avec un partenaire et l'impression
n'ont pas été audités. Aucun utilisateur n'a été observé.
