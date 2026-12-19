# Mission : améliorer le visuel de Cardfolio

Tu interviens comme **designer/intégrateur front-end** sur une application web existante. Ton travail : rendre l'interface plus belle, plus claire et plus agréable sur téléphone, **sans changer son fonctionnement**. Un autre développeur (Claude) relira et testera ton travail avant la mise en ligne.

## Le projet

- **Cardfolio** : une PWA pour recenser sa collection de cartes à collectionner (Pokémon TCG). On coche les cartes qu'on a, on voit leur prix (Cardmarket), on scanne des cartes avec la caméra, on échange ses doubles avec d'autres collectionneurs, et un compte permet de sauvegarder sa collection en ligne.
- Dépôt public : https://github.com/Gonatha/pokemon (branche `main`)
- Site en ligne : https://gonatha.github.io/pokemon/
- Public : collectionneurs, dont beaucoup de jeunes, **surtout sur téléphone** (iPhone/Safari en priorité, Android/Chrome ensuite).
- Langue de l'interface : français, avec tutoiement.

## Architecture (à respecter)

- **Aucun framework, aucune étape de build** : HTML, CSS et JavaScript « vanilla », servis tels quels par GitHub Pages.
- `index.html` contient **tout le CSS** (dans `<style>`, en tête de fichier) et le JS principal.
- `js/cloud.js` (compte, connexion, synchro), `js/trade.js` (échanges), `js/admin.js` (tableau de bord admin), `js/core.js` (logique pure), `js/track.js` (statistiques). Ces fichiers génèrent une partie du HTML par des gabarits (`` `...` ``).
- Système de design déjà en place, dans `:root` (début du `<style>`) :
  - couleurs : `--bg`, `--surface`, `--surface-2`, `--line`, `--fg`, `--muted`, `--accent` (rouge `#e3350d`), `--accent-ink`, `--gold`, `--ok`, `--slot`, `--shadow`
  - polices : `--f-display` (Rubik), `--f-body` (Inter), `--f-mono` (JetBrains Mono, pour les numéros et les prix)
  - **mode sombre** : automatique (`prefers-color-scheme`) et forcé (`:root[data-theme="dark"]`) ; les deux blocs doivent rester synchronisés.
  - composants existants : `.btn`, `.btn.primary`, `.pill` (`.ok`, `.warn`, `.bad`), `.note`, `.warnbox`, `.empty`, `.card`, `.tabs`, `.people`, `.trade`, dialogues `<dialog>` (`#dlg`, `#scanDlg`, `#composer`), `.toast`.
- Mise en page responsive : point de rupture principal `@media (max-width:860px)` (barre latérale des extensions repliée derrière « ☰ Extensions »).

## Ce que je te demande (par ordre de priorité)

1. **Mobile d'abord (largeur 375–430 px)** : l'en-tête et la barre d'outils (Scanner, Se connecter, langue, prix, Exporter, Importer, Mentions…) sont chargés et défilent horizontalement. Propose une organisation plus claire (actions secondaires regroupées, boutons tactiles d'au moins 44 px, rien de caché « au bout du défilement »).
2. **Grille des cartes** et **en-tête d'extension** (progression, valeur, coût des manquantes) : hiérarchie visuelle, lisibilité des noms, numéros et prix, différence nette entre cartes possédées et manquantes (grisées), case « Je l'ai » bien visible.
3. **Fiche d'une carte** (dialogue ouvert au clic) : mise en page de l'image, des prix et des réglages (quantité, état, à échanger).
4. **Fenêtres de compte** (dans `js/cloud.js`) : connexion, création de compte, « Complète ton profil », « Mon compte ». Formulaires plus lisibles, champs bien espacés, messages d'erreur visibles.
5. **Pages Échanges** (onglets Mes doubles, Ce qu'il me manque, Partenaires, Propositions) et fenêtre de proposition d'échange.
6. Cohérence générale : espacements, rayons, ombres, états survol/focus/désactivé, états vides, petites animations discrètes.

### Demande phare : fiche immersive pour les cartes spéciales

Quand on ouvre la fiche d'une **carte spéciale**, le décor de la fiche doit **prolonger l'illustration de la carte derrière elle**. La carte paraît alors intégrée dans une grande image, au lieu d'être un rectangle posé sur un fond neutre.

- **Cartes concernées** : la rareté vient de TCGdex (`card.rarity`, voir `openCard()` dans `index.html`, section « Fiche détaillée »). Il faut au moins les valeurs contenant « Illustration rare », « Illustration spéciale rare », « Hyper rare », « Ultra Rare », « Secret », « Double rare », « Rare Holo », « Shiny », « Brillant » et « Gold ». Regroupe ces règles dans une seule fonction facile à ajuster, et accepte les variantes en français comme en anglais (l'app peut afficher les cartes dans les deux langues).
- **Décor** : réutilise l'image de la carte déjà chargée (`…/high.webp`) en arrière-plan de la fiche, très agrandie, floutée, légèrement assombrie ou éclaircie selon le thème, avec un dégradé vers la couleur de fond pour que le texte (prix, réglages) reste lisible (contraste AA). Ne passe **pas** par un `<canvas>` pour lire les pixels : les images viennent d'un autre domaine, et un simple CSS (`background-image`, `filter: blur()`, `transform: scale()`) suffit.
- **Animations** :
  - à l'ouverture, la carte apparaît avec un léger zoom et le décor se dévoile en fondu, en moins de 600 ms ;
  - un **reflet holographique** discret passe sur la carte : dégradé animé, et sur ordinateur il suit la souris avec une légère inclinaison 3D ;
  - sur téléphone, l'inclinaison peut suivre le toucher. N'utilise pas le gyroscope : il demande une autorisation sur iPhone.
- **Cartes normales** : fiche sobre comme aujourd'hui, éventuellement un décor très léger. L'effet doit rester un « moment spécial » réservé aux cartes rares.
- **Contraintes** :
  - tout désactiver si `prefers-reduced-motion` est activé (décor fixe, sans animation) ;
  - garder 60 images/s sur un téléphone moyen : n'animer que `transform` et `opacity`, et retirer les effets quand la fiche se ferme ;
  - fonctionner en mode clair et en mode sombre ;
  - si l'image est absente ou en erreur, revenir à la fiche normale ;
  - ne rien changer au contenu ni aux contrôles de la fiche (`#mine`, `[data-step]`, prix…).
- Si c'est concluant, le même reflet holographique, plus léger, peut s'appliquer au survol des cartes spéciales dans la grille. C'est facultatif.

Le tableau de bord administrateur (`js/admin.js`, page `#admin`) n'est **pas** prioritaire.

## Règles impératives

- **Ne change pas le comportement.** Pas de modification de logique JS, de noms de fonctions, d'appels serveur, de clés `localStorage`, ni de `supabase-setup.sql` / `config.js` / `sw.js`.
- **Garde tous les `id`, classes et attributs `data-*` / `name` existants**, que les tests automatisés et le JS utilisent. Tu peux ajouter des classes ou des éléments décoratifs, mais pas renommer ni supprimer. En particulier, sans s'y limiter : `#accountBtn`, `.syncstate`, `#tradeBtn`, `#gInbox`, `#adminBtn`, `#legalBtn`, `#dlg` et `.close`, `#authForm`, `#cpForm`, `#acMsg`, `#acOut`, `#acSyncState`, `#composer`, `#propose`, `#sendBtn`, `#bal`, `#mine`, `.card[data-id]`, `input[data-own]`, `[data-open]`, `[data-step]`, `[data-prio]`, `[data-exclude]`, `[data-include]`, `[data-act]`, `[data-mode]`, `.tabs a`, `.setgroup .card`, `.people li`, `.trade`, `.empty`, `.note`, `.pill`, `.kpi`, `.stat.hero`.
- **Accessibilité** : contraste WCAG AA (4,5:1 pour le texte) en clair **et** en sombre ; focus clavier visible ; respecter `prefers-reduced-motion` ; pas d'information portée par la couleur seule.
- **Pas de nouvelle dépendance** (ni framework CSS, ni bibliothèque d'icônes externe). Préfère les emoji déjà utilisés ou des SVG intégrés.
- **Application non officielle** : n'utilise aucun logo, Poké Ball, personnage, police ou élément graphique officiel Pokémon/Nintendo. Le style doit rester propre à « Cardfolio ».
- Performances : pas d'images lourdes ; le site doit rester rapide sur un téléphone moyen.
- Tous les textes restent en français, avec tutoiement.

## Comment livrer ton travail

Choisis l'option qui correspond à tes outils :

- **Si tu as accès au dépôt GitHub** (Codex, connecteur GitHub) : crée une branche `chatgpt/visuel` à partir de `main`, fais des commits petits et thématiques (« Mobile : barre d'outils regroupée », « Grille des cartes : … »), puis ouvre une **pull request vers `main`**. Ne fusionne pas toi-même.
- **Sinon** : donne, pour chaque fichier modifié, soit un **diff unifié** (`git diff`), soit les **blocs complets à remplacer**, avec le texte exact avant/après pour les retrouver. Ne donne pas de fichiers tronqués avec « … reste inchangé ».

Dans les deux cas, joins un **court récapitulatif** : ce qui a changé, pourquoi, et ce que tu n'as pas pu vérifier. Si possible, ajoute des captures **avant/après** en 390 px et 1280 px de large, en mode clair et en mode sombre.

## Pour tester en local

```bash
git clone https://github.com/Gonatha/pokemon.git && cd pokemon
python3 -m http.server 8000      # puis ouvrir http://localhost:8000
npm run test:e2e                 # tests de bout en bout (Node 18+ et Playwright requis)
```

Sans configuration Supabase locale, les fonctions de compte et d'échange sont masquées. Les tests de bout en bout simulent le serveur et vérifient que les sélecteurs listés ci-dessus existent toujours.

Commence par me proposer **3 à 5 orientations visuelles concrètes** (avec une courte justification) avant de coder. Attaque ensuite la **demande phare (fiche immersive des cartes spéciales)**, puis la priorité 1.
