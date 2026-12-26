# Scan d'une page de classeur — méthode et mesures

Le scanner sait lire une **page de classeur entière** (2 × 2, 3 × 3 ou 4 × 3 pochettes) sur une seule
photo, puis ajouter les cartes à la collection et, au choix, les ranger telles quelles dans un classeur
virtuel (pochettes vides comprises). Code : `js/multiscan.js` ; tests : `tests/multiscan.test.js`,
`tests/e2e/multiscan.test.js` ; banc d'essai : `scripts/banc-scan-page/`.

## Condition posée avant d'embarquer

« Efficace, avec un taux élevé de réussite — sinon ne pas l'embarquer. » La fonction n'a été intégrée
qu'après mesure sur des cartes **jamais vues pendant le réglage**, et seulement pour ce qui passait.

## Fonctionnement

1. **Repérage de la grille** (pur, testé) : photo réduite à 900 px, inclinaison mesurée (−10° à 10°),
   photo redressée en pleine résolution, puis recherche du « peigne » de rangées et de colonnes qui
   colle le mieux aux **contours longs** (le texte des cartes, fait de traits courts, est ignoré).
   Les colonnes sont cherchées rangée par rangée : l'effet trapèze d'une photo prise de biais passe.
2. **Lecture de chaque case**, trois indices :
   - le **numéro** (« 025/165 ») : coins bas gauche et droit lus séparément, droits et **redressés de
     leur italique** (sinon Tesseract lit « 046/185 » comme « oserras ») ;
   - le **nom**, en gros en haut de la carte, corrigé par le dictionnaire local des 1025 Pokémon
     (« gMorpeko Vix » → Morpeko, « Magneti » → Magnéti : la recherche TCGdex est sensible aux accents) ;
   - la **ressemblance visuelle** avec l'image TCGdex de **toutes** les impressions du nom.
   Une 2ᵉ lecture plus poussée n'a lieu que pour les cases douteuses.
3. **Confiance** (pure, testée) — une case n'est « sûre » que si les indices concordent :
   numéro + total de l'extension + image ressemblante ; ou nom confirmé + image nettement plus
   ressemblante que la 2ᵉ, toutes impressions comparées, hors promos/kits/McDonald's. À égalité visuelle
   (réimpression à l'identique), une extension déjà dans la collection, puis une principale, passe devant.
4. **Relecture en grille** : les cases sûres sont cochées ; les autres montrent **la photo** (pas la carte
   proposée, qui ferait croire d'un coup d'œil qu'elle est juste) et attendent un choix ou une recherche.
   Une carte déjà possédée ne reçoit pas d'exemplaire de plus, sauf demande.

Tout se fait sur l'appareil (aucune photo envoyée), avec le moteur OCR déjà utilisé par le scanner.

## Mesures (banc d'essai, 2026-12-21)

Pages simulées à partir de vraies images TCGdex (XY → Écarlate et Violet, toutes raretés) : pochettes,
inclinaison, trapèze, reflets de pochette, éclairage inégal, flou, bruit, JPEG, photo de 12 Mpx.
Réglage sur un 1ᵉʳ jeu de 120 cartes ; contrôle sur un 2ᵉ ; **verdict sur un 3ᵉ jeu intouché**
(107 cartes de 18 autres extensions), règles figées :

| Scénario (8 pages) | Cartes justes | Confirmées d'office | Erreurs présentées comme sûres |
|---|---|---|---|
| Une page, photo propre | 94,4 % | 89 % | 0 / 65 |
| Une page, photo réaliste (4°, reflets, flou) | 86,1 % | 75 % | 0 / 54 |
| Une page, conditions difficiles (7°, gros reflets) | 66,7 % | 54 % | 0 / 39 |
| Pochettes vides sur la page | aucune carte inventée | — | 0 |
| Deux pages sur une même photo | 78,5 % | 67 % | 1 / 98 |

Environ 7 s par page sur le serveur de test (2 moteurs OCR) ; compter le double sur un téléphone modeste.

**Décisions** : une page par photo (deux pages : résolution par carte divisée par deux, et seule erreur
« sûre » observée) ; formats 2 × 2, 3 × 3 et 4 × 3 seulement (4 × 4 et plus : cartes trop petites).

**Limites connues** : pages simulées (le flou des images TCGdex de 600 px est plutôt pessimiste, les
reflets de vraies pochettes et les pages gondolées plutôt optimistes) — à confirmer sur de vraies photos.
Cartes full art / GX aux noms stylisés : souvent « à identifier ». Une piste d'amélioration : comparer
visuellement une case illisible aux cartes de l'extension majoritaire de la page.

## Rejouer le banc

```bash
node scripts/banc-scan-page/fetch.js /tmp/banc controle 4242 sv01,sv04.5,swsh2,sm2,xy2 6
node scripts/banc-scan-page/run.js /tmp/banc controle real 8     # clean | real | hard | low | two | vide
```
