# Prix en direct — méthode et mesures

Scanner → « Prix en direct » : la caméra survole des cartes (une seule, une page de classeur, une table) et le
prix de chacune s'affiche dessus et la suit. Demande de l'humain (2026-12-27), d'après une vidéo montrant ce geste.
Code : `js/vision.js` (reconnaissance, Web Worker), `js/direct.js` (affichage) ; tests : `tests/vision.test.js`,
`tests/direct.test.js`, `tests/e2e/direct.test.js` ; outils : `scripts/prix-direct/`.

## Pourquoi pas le lecteur de texte du scanner

Lire un numéro demande une carte grande et nette, et plusieurs secondes par page. Ici on reconnaît
**l'illustration** : chaque carte du catalogue est résumée en 64 nombres (`data/card-prints.bin`, 1,6 Mo,
20 840 cartes, téléchargé au premier usage puis gardé hors ligne). Tout se passe sur l'appareil, sans service
payant ni image envoyée ; seuls les prix viennent de TCGdex (Cardmarket).

1. contours droits → rectangles aux proportions d'une carte, même de biais ;
2. empreinte de chaque rectangle, comparée au catalogue ; cadrage affiné ; puis pochettes voisines ;
3. à chaque image de la caméra, mesure du mouvement : les étiquettes suivent sans attendre l'analyse.

## Règles de confiance

- Ressemblance ≥ 0,75 et ressemblance + avance sur une autre illustration ≥ 0,90, et assez de détail fin.
- Deux reconnaissances concordantes avant d'afficher un prix (une seule si ≥ 0,85 et total ≥ 1,05).
- **Même illustration dans plusieurs extensions** (Set de Base / Évolutions…) : l'image ne tranche pas, or les prix
  vont de 0,26 € à 5 €. On affiche « dès 0,26 € » et la fiche demande l'édition. Jamais un prix au hasard.
- Fiche ouverte : la carte affichée ne change jamais seule ; si l'image hésite, la fiche demande l'édition. Un choix de
  l'utilisateur tient toute la séance, même si la carte sort du champ (`session()` dans `js/direct.js`).
- Rien n'entre dans la collection sans un geste : « ＋ Je l'ai » par carte, ou « Ajouter les N nouvelles cartes », qui
  laisse de côté les éditions à choisir et les cartes déjà possédées (revoir une carte n'en fait pas un double).

## Mesures (2026-12-27, une seule image, serveur de test)

Pages simulées à partir de vraies cartes tirées au hasard ; graine 4242, jamais utilisée pour régler les seuils :

| Scénario | Bonne carte | Édition parmi les proposées | Fausses |
|---|---|---|---|
| 20 pages 3 × 3 (180 cartes) | 92 % | + 2 % | 1 |
| 12 pages à gros reflets (108 cartes) | 92 % | + 2 % | 0 |
| 40 cartes seules | 98 % | + 2 % | 0 |
| 40 images d'objets sans aucune carte | — | — | 2 |

Sur l'extrait vidéo réel fourni par l'humain (classeur filmé à main levée, cartes en partie couvertes par des
étiquettes incrustées) : dans la vraie app, 5 cartes en 1 s environ, 8 en 2 s. Une analyse :
0,1 à 0,4 s en tâche de fond ; suivi : moins de 10 ms par image.

**Limites** : deux éditions de même illustration posées côte à côte ne font qu'une ligne, et le choix vaut pour les deux ;
pas encore essayé sur un vrai téléphone. Dos de cartes, cartes très penchées (plus de 30° environ),
cartes absentes du catalogue ou sans image chez TCGdex : non reconnues. La langue, l'état et la version (holo,
reverse, 1re édition) ne se voient pas : le prix est la référence habituelle de l'app.

## Mettre le catalogue à jour (nouvelle extension)

```bash
pip install numpy opencv-python-headless
python3 scripts/prix-direct/build.py                      # catalogue + nom du cache dans sw.js
python3 scripts/prix-direct/pages.py /tmp/pages 4242 && node scripts/prix-direct/mesure.js /tmp/pages
```
