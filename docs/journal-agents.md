# Journal des agents — montée en compétence

Les agents apprennent de leurs erreurs. Quand un cycle rate quelque chose, se trompe,
ou découvre une leçon utile, il **l'écrit ici** et, si besoin, met à jour l'instruction
de l'agent concerné dans `.claude/agents/` ou `CLAUDE.md`. But : que la même erreur ne se
reproduise pas.

## Comment écrire une leçon

Une entrée par leçon, la plus récente en haut :

```
### AAAA-MM-JJ — [agent concerné] titre court de la leçon
- Contexte : ce qui s'est passé (le rate, le piège, la surprise).
- Leçon : ce qu'on en retient.
- Action : ce qui a été modifié (fichier d'agent / CLAUDE.md / test ajouté), ou « rien ».
```

Garde-fou : une leçon peut **renforcer** la rigueur des agents, jamais **affaiblir** un
invariant de `CLAUDE.md`.

---

## Leçons

### 2026-12-21 — [avocat-utilisateur] Un choix posé sous la grille est un choix invisible
- Contexte : premier essai du scan de page sur une vraie photo par l'humain : 8 propositions justes sur 9,
  mais il n'a pas trouvé comment valider les 4 cases « à vérifier ». Le choix s'ouvrait sous toute la
  grille (hors de l'écran sur téléphone) et aucun bouton ne disait « c'est la bonne ». Les tests e2e
  passaient : ils cliquaient au bon endroit sans vérifier que c'était visible.
- Leçon : une action qui suit un geste doit apparaître à côté de ce geste, avec un verbe explicite ; une
  relecture en série doit enchaîner d'elle-même. Tester qu'un bouton est à l'écran, pas seulement qu'il existe.
- Action : panneau de vérification inséré sous la rangée touchée (photo / proposition côte à côte,
  « Oui, c'est … »), case suivante ouverte d'office, « Les N propositions sont bonnes » ; test e2e en 390 px
  qui vérifie que « Oui » est à l'écran et reçoit le focus.

### 2026-12-21 — [équipe] Un script de mise à jour a effacé le titre « ## Fait » du backlog
- Contexte : pour retirer une idée de `BACKLOG.md`, le script coupait « jusqu'à la puce suivante ».
  L'idée retirée étant la dernière de sa section (PR #47), la puce suivante était déjà sous « ## Fait » :
  le titre est parti avec. Les ajouts suivants, qui cherchaient ce titre, n'ont rien écrit, sans
  erreur (#47 et #48 absents du backlog). Repéré à la relecture de la passe suivante.
- Leçon : une édition automatique d'un fichier structuré doit échouer bruyamment quand son ancre
  manque, et ne jamais couper au-delà de sa section. La mémoire partagée mérite un test.
- Action : `tests/backlog.test.js` (sections présentes, uniques, dans l'ordre ; puces « [agent] »),
  rouge sur le backlog cassé ; backlog réparé, entrées #47 et #48 rétablies.

### 2026-12-21 — [équipe] Dans `js/binder.js`, `CSS` n'est pas l'objet du navigateur
- Contexte : `CSS.escape(...)` dans un nouveau dialogue a planté (« CSS.escape is not a function ») :
  `js/binder.js` déclare `const CSS = STYLES` (sa feuille de style), qui masque `window.CSS` dans
  tout le module. Vu par l'e2e grâce à `page.errors`.
- Leçon : dans `binder.js`, ne pas utiliser `CSS.*` ; comparer `dataset` en JS plutôt que de
  construire un sélecteur échappé. Toujours vérifier `page.errors` en e2e.
- Action : consigné ici.

### 2026-12-20 — [équipe] Un doublon de navigation est un défaut de modèle mental
- Contexte : l'humain trouvait l'onglet « Collection » de trop et « collection / classeurs » ambigus.
  Mesuré : 7 boutons en bas sur mobile, l'accueil « Collection » répétait le tiroir « Extensions ».
  L'avocat a contesté l'idée « l'accueil = Classeurs » (la plupart cochent sans jamais créer de classeur).
  Deux pièges en route : une classe CSS (`.cal-link`) déjà prise par le calendrier, attrapée par l'e2e ;
  un total calculé avant le chargement de `js/binder.js` (toujours 0), attrapé par le nouveau test.
- Leçon : avant d'ajouter un onglet, nommer l'objet qu'il montre (cartes possédées ≠ rangement) ; un
  nouveau nom de classe se cherche (`grep`) dans tous les modules ; tout total qui dépend d'un module chargé
  plus tard se recalcule au chargement de ce module.
- Action : « Mes cartes » → « Classeurs » ; barre mobile à 5 boutons ; `CardfolioBinder.shelved` testé ;
  e2e « navigation mobile » et passage a11y « Mes cartes ».

### 2026-12-20 — [testeur] Mesurer une cible tactile à l'écran, un nom avec le vrai calcul
- Contexte : le contrôle de zone tactile de l'étoile échouait alors que le correctif était bon :
  l'étoile était sous le bas de l'écran et `elementFromPoint` renvoie `null` hors de la vue. Et
  « Échanges00 », relevé par un audit précédent, venait de `textContent`, qui compte un compteur
  masqué que le nom accessible ignore.
- Leçon : faire défiler la cible au centre avant de viser des points ; juger un nom accessible par
  `ariaSnapshot()` ou `getByRole`, pas par `textContent`.
- Action : `cibleOk()` fait défiler chaque cible (`tests/e2e/a11y.test.js`).

### 2026-12-20 — [équipe] Ne pas modifier les fichiers pendant que le testeur tourne
- Contexte : le testeur stressait `binder.test.js` pendant que je corrigeais le NO-GO du relecteur
  dans ce même fichier. Sa série 1 a tourné sur une version intermédiaire (6/6 rouges), d'où un
  verdict ROUGE trompeur ; il a fallu tout refaire sur la version finale (0/18, 34/34 ×2).
- Leçon : un verdict ne vaut que pour l'état exact qu'il a vu. Quand le testeur ou le relecteur
  travaille, ne rien modifier ; sinon relancer la vérification sur la version finale.
- Action : consigné ici.

### 2026-12-20 — [testeur] Un redessin en arrière-plan rend les mesures e2e fragiles
- Contexte : en ajoutant le déplacement au toucher, la suite complète a échoué 1 fois sur 7 sur
  un test de glisser-déposer existant. Stress (6 exécutions en parallèle) : le défaut existait
  aussi sur `main` (2/6). Cause : le classeur se redessine pendant le chargement des prix en
  arrière-plan (`autoPrice` → `render`, toutes les 500 ms) ; une mesure `boundingBox()` qui tombe
  pendant un redessin renvoie `null`. Attendre la visibilité ne suffisait pas.
- Leçon : un test qui mesure des positions doit remesurer tant que l'élément est remplacé ; et
  pour juger un échec intermittent, le reproduire sous charge (exécutions parallèles), sur la
  branche **et** sur `main`, avant et après correctif (ici 4–5/18 → 0/18).
- Action : `boite()` dans `tests/e2e/binder.test.js` ; règle ajoutée à `.claude/agents/testeur.md`.

### 2026-12-20 — [testeur] Mesurer chaque état, pas seulement l'état affiché
- Contexte : l'audit de contraste n'avait vu qu'une pastille d'état **cochée** (celle par défaut).
  En cochant chaque pastille tour à tour, le test a révélé que, en thème sombre, une pastille
  cochée gardait le texte clair des non cochées : la règle du thème (`:root:not(...) .cpill span`,
  0,3,1) battait `.cpill input:checked+span` (0,2,2). Bug ancien, invisible tant qu'on ne mesurait
  qu'un état.
- Leçon : pour un composant à états (coché, ouvert, survolé…), mesurer chaque état dans chaque
  thème ; une surcharge de thème doit être plus faible que les règles d'état, ou celles-ci
  renforcées (`:root …`).
- Action : test `a11y.test.js` qui coche chaque pastille en clair et en sombre ; règle ajoutée
  à `.claude/agents/testeur.md`.

### 2026-12-20 — [relecteur] Un garde-fou par liste d'écrans oublie les écrans nouveaux
- Contexte : `a11y.test.js` (#30) parcourait 4 écrans. Les classeurs (#31, autre session) sont
  arrivés juste après, hors de sa liste, avec 7 boutons sans nom sur mobile (#33).
- Leçon : un garde-fou qui énumère des écrans doit être étendu à chaque nouvel écran ; le dire
  là où toutes les sessions le lisent, pas seulement dans les consignes de la boucle.
- Action : règle ajoutée à la section Tests de `CLAUDE.md` ; à vérifier par le relecteur sur
  toute PR qui ajoute un écran ou un dialogue.

### 2026-12-20 — [avocat-utilisateur] Mesurer la vraie cible, pas l'élément visible
- Contexte : l'audit d'accessibilité a signalé les cases « Je l'ai » à 19 × 19 px. Faux : elles
  sont dans un `<label>` de 162 × 44 px, qui est la vraie zone tactile. La case de la fiche
  semblait à 43 px : c'était l'animation d'ouverture (mise à l'échelle) qui faussait
  `getBoundingClientRect`. Et le premier garde-fou des noms laissait passer une icône sans
  `aria-label` en comptant le texte d'une infobulle `aria-hidden`.
- Leçon : mesurer la zone réellement cliquable (`label` parent, `elementFromPoint`, pseudo-
  éléments), hors transformations (`offsetHeight`, attendre la fin des animations) ; un nom
  accessible ignore ce qui est `aria-hidden`. Et contrôle négatif sur chaque garde-fou.
- Action : règle ajoutée à `.claude/agents/avocat-utilisateur.md` ; garde-fou `a11y.test.js`.

### 2026-12-20 — [testeur] Un test rouge « une fois sur deux » cachait un vrai bug
- Contexte : PR #29, le nouveau test e2e de recherche hors ligne passait en local et dans un
  run de CI, échouait dans l'autre. Tentation : « instable », relancer. Cause réelle : le
  démarrage de la caméra (asynchrone) écrivait son message d'échec dans `.scan-out` **sans
  condition**, effaçant le résultat d'une recherche faite entre-temps — ce qui arrive aussi
  sur un vrai téléphone qui demande l'autorisation de la caméra.
- Leçon : « instable » n'est pas une cause. Chercher la course, la rendre déterministe dans le
  test (ici une fausse caméra qui échoue après 1,5 s), corriger l'app, contrôle négatif.
- Action : correctif dans `startCamera` ; règle ajoutée à `.claude/agents/testeur.md`.

### 2026-12-20 — [architecte] Un report pour « conflit probable » se vérifie dans les hunks
- Contexte : à la passe de 2 h, la fiche carte plus courte a été reportée car la PR ouverte #22
  « touche aussi `index.html` ». À la passe de 4 h, la lecture de son `patch` a montré 3 lignes
  (un style `.btn.danger`, les mentions légales), à 2 000 lignes de la fiche : la PR #27 est
  passée sans conflit. Un cycle perdu pour rien.
- Leçon : avant d'écarter une évolution pour cause de conflit, lire les hunks de la PR ouverte
  (`pulls/<n>/files` → `patch`). Seule la ligne `VERSION` de `sw.js` est un conflit quasi certain,
  et trivial (garder la plus haute).
- Action : règle ajoutée à `.claude/agents/architecte.md`.

### 2026-12-19 — [relecteur] Un nom d'événement inconnu est jeté sans bruit
- Contexte : l'impression des cartes manquantes (PR #20) appelait `track("print_missing")`, mais ce
  nom n'était ni dans `EVENT_NAMES` (`js/core.js`) ni dans `log_events` (`supabase-setup.sql`) :
  `sanitizeEvent` renvoie `null`, rien n'est envoyé, aucun test ni la CI ne l'ont vu. Le relecteur
  l'a repéré après coup.
- Leçon : un nouvel événement d'usage s'ajoute à trois endroits : `EVENT_NAMES`, la liste de
  `log_events` en SQL (et donc la fonction à redéployer dans Supabase), le libellé dans `js/admin.js`.
- Action : test « chaque événement envoyé par l'app est un nom accepté » dans `tests/core.test.js`
  (vérifié rouge sans le correctif).

### 2026-12-19 — [testeur] Un test de non-régression doit échouer sans le correctif
- Contexte : le relecteur a signalé qu'une fiche rouverte avec un double différent repliait la
  liste sous le curseur. Le premier test écrit passait aussi **sans** le correctif : il dépliait
  la liste à la main au lieu de rouvrir la fiche. Deux pièges Playwright en plus : `selectOption`
  ne déplace pas le focus, et la fiche rouverte se remplit de façon asynchrone.
- Leçon : retirer le correctif et voir le test passer au rouge avant de le croire.
- Action : règle « contrôle négatif obligatoire » et pièges e2e ajoutés à `.claude/agents/testeur.md`.

### 2026-12-19 — [équipe] La branche fusionnée ne peut pas être supprimée d'ici
- Contexte : après la fusion de la PR #17, `gh api -X DELETE …/git/refs/heads/<branche>` est
  refusé par le proxy (403) et `git push origin --delete` est coupé par le serveur.
- Leçon : ne pas perdre de temps ni de budget à réessayer ; une branche fusionnée qui reste
  sur le dépôt est sans danger. La suppression reste à faire par un humain (ou via le réglage
  GitHub « Automatically delete head branches »).
- Action : rien d'autre ; signalé dans le résumé de la passe.

### 2026-12-19 — [avocat-utilisateur] Mettre en évidence plutôt que déplacer le focus
- Contexte : l'avocat proposait de mettre le focus sur le menu du nouvel exemplaire après « + ».
- Leçon : déplacer le focus après un bouton qu'on presse plusieurs fois casse la saisie au
  clavier et aux lecteurs d'écran ; on met l'élément en évidence (et on respecte
  `prefers-reduced-motion`), et on ne déplace le focus que sur une action explicite (« Préciser »).
- Action : consigné ici.

### 2026-12-19 — [équipe] Mise en route du système autonome
- Contexte : création de l'équipe d'agents et de la boucle qui ouvre des PR, les
  auto-valide et les auto-fusionne, se répare et monte en compétence toute seule.
- Leçon : `main` est en production (déploiement GitHub Pages à chaque fusion) ; ne
  fusionner qu'au vert (local + CI) et après GO du relecteur, et remettre `main` au vert
  en priorité absolue s'il casse.
- Action : invariants ajoutés dans `CLAUDE.md`, étape « santé de `main` » et étape
  « montée en compétence » ajoutées à `docs/amelioration-continue.md`.

### 2026-12-19 — [humain + testeur] Le cache d'images du service worker restait vide
- Contexte : les cartes se chargeaient lentement et rien ne marchait hors ligne. Les
  images, demandées par des balises `<img>` (mode « no-cors »), revenaient en réponses
  opaques que `cacheFirst` refusait (`res.ok` faux) : 0 image en cache, toujours. En plus,
  le nom du cache changeait à chaque version (tout effacé à chaque mise à jour) et le
  plafond de 600 images était trop bas. Aucun test ne lançait le service worker.
- Leçon : un cache se vérifie en le lisant (`caches.open(...).keys()`), pas en supposant
  qu'il marche ; les tests e2e bloquent le service worker, donc il faut un test dédié qui
  l'active.
- Action : `sw.js` redemande les images en CORS (`imageFirst`), cache au nom fixe
  `images-v2` plafonné à 3000 ; test `tests/e2e/offline.test.js` (vérifié : il échoue
  avec l'ancien `sw.js`).

### 2026-12-20 — [humain + relecteur] Le bac « Mis de côté » oublié par une partie du code
- Contexte : la PR #32 a ajouté un second endroit où ranger les cartes d'un classeur
  (`tray`, à côté de `slots`). L'écran ouvert le comptait, mais pas le préchargement des
  images et des prix, la liste des classeurs, le partage, l'impression des manquantes, la
  valorisation détaillée ni la détection « déjà dans un autre classeur ».
- Leçon : quand une PR ajoute un nouveau conteneur de cartes, lister toutes les lectures de
  l'ancien (`grep -n "b\.slots"`) et décider pour chacune s'il faut aussi lire le nouveau.
- Action : passage par `allCards(b)` partout où l'on parle des cartes du classeur (les pages
  restent sur `slots`) ; tests unitaires ; règle ajoutée à `.claude/agents/relecteur.md`.

### 2026-12-21 — [avocat-utilisateur + architecte] Une mesure tranche le débat
- Contexte : l'architecte proposait une extraction vers `js/core.js` ; l'avocat la contestait
  et soupçonnait la barre de sélection des classeurs sur mobile, sans l'avoir mesurée. Mesure
  à 390 × 844 : la barre apparaissait à 835 px, sous la navigation fixe — toucher une carte ne
  montrait aucune action. Les tests a11y passaient : ils font défiler jusqu'à la cible
  (`scrollIntoView`), donc ne voient pas ce qui naît hors de l'écran.
- Leçon : un élément qui apparaît **en réponse à un geste** (barre, bandeau, message) doit être
  visible à l'endroit où le geste a eu lieu, sans défiler ; un test qui défile vers sa cible ne
  le prouve pas. Quand deux agents divergent, mesurer avant d'arbitrer.
- Action : PR #50 (barre collée en bas, test « entière à l'écran et touchable » sans
  défilement, rouge sans le correctif) ; règle ajoutée à `.claude/agents/avocat-utilisateur.md`.

### 2026-12-21 — [relecteur + testeur] Un nœud déplacé dans une fenêtre meurt avec son `innerHTML`
- Contexte : PR #52. Pour passer devant une fenêtre modale sans être inerte, le message (toast)
  a été logé dans le `dialog[open]`. Mais la fiche se redessine par `dlg.innerHTML = …` : le
  toast était détruit, `$("#toast")` valait `null`, et tout message suivant levait une exception.
  Le premier test ne le voyait pas (aucune réécriture entre deux messages). NO-GO et ROUGE,
  indépendamment, au premier passage.
- Leçon : avant de déplacer un élément partagé dans un conteneur, chercher qui réécrit ce
  conteneur (`grep -n "innerHTML ="`) ; garder une référence plutôt qu'un `getElementById`, et
  tester le cycle complet (afficher → redessiner → fermer → rouvrir → réafficher).
  Autre piège : `elementFromPoint` ignore les éléments inertes (hors d'une fenêtre modale) —
  un test « au premier plan » le révèle, une capture d'écran non.
- Action : référence durable + `MutationObserver` qui reloge le toast ; test étendu à ce cycle.

### 2026-12-21 — [architecte + testeur] Quatre défauts « hors de l'écran », un seul garde-fou
- Contexte : PR #50, #52, #53, #54 ont corrigé, un par un, des réponses à un geste invisibles sur
  téléphone (barre, message, résumé, erreurs). `a11y.test.js` passait sur ces écrans : chaque clic
  Playwright fait d'abord défiler jusqu'à sa cible, donc l'écran mesuré n'était jamais celui de
  l'utilisateur. Le garde-fou générique a d'abord donné deux faux positifs (barre d'actions sous la
  barre de sélection, voulu ; page sous une fenêtre modale, normal).
- Leçon : corriger une famille de défauts en ajoutant le contrôle au garde-fou partagé, pas test par
  test ; atteindre l'écran comme un doigt (sans défilement artificiel) ; prouver le garde-fou par un
  contrôle négatif sur un défaut réel déjà corrigé (ici l'ancien `js/binder.js` de #50).
- Action : `defauts()` renvoie aussi `horsEcran` ; règle dans `CLAUDE.md` et `.claude/agents/testeur.md`.

### 2026-12-21 — [avocat-utilisateur] Une « nouvelle » fonction qui existait déjà
- Contexte : l'avocat proposait une liste de souhaits « Mes envies », vérifiée par `grep` de « wish »,
  « souhait », « favori » : rien. Elle existait pourtant sous un autre nom — l'étoile « prioritaire »
  de « Ce qu'il me manque » (`wantPrefs.priority`, synchronisée, utilisée par les échanges). Une 2e
  liste aurait fait doublon et dispersé les données. Le vrai manque : l'étoile n'était posable que
  depuis l'onglet Échanges (PR #56 : bouton dans la fiche carte, étoile sur la vignette).
- Leçon : chercher une fonction par son **concept** (libellés affichés, onglets, clés `pk.*`, noms
  de champs), pas par quelques mots-clés ; souvent le manque n'est pas la fonction mais son accès.
- Action : règle ajoutée à `.claude/agents/avocat-utilisateur.md`.

### 2026-12-21 — [architecte] Une écriture locale est une écriture sur tous les appareils
- Contexte : PR #58. L'import d'une sauvegarde faisait `Object.assign` sur `items` / `custom` /
  `ownedMeta`. Chaque `LS.set` d'une clé synchronisée déclenche `stampChanges` : les vieilles valeurs
  du fichier étaient tamponnées « maintenant », gagnaient la fusion et écrasaient les récentes sur
  tous les appareils. Le défaut existait depuis l'origine ; aucun test ne couvrait l'import.
- Leçon : tout chemin qui écrit en masse des données venues d'ailleurs (import, restauration,
  migration) passe par une fonction **pure** de `js/core.js`, testée **avec `stampChanges`** pour
  prouver que rien de local n'est retamponné ; et il calcule tout avant d'écrire.
- Action : `importBackup` ; règle ajoutée à `.claude/agents/architecte.md`.

### 2026-12-21 — [testeur] Un test « instable » qui mesurait des fantômes
- Contexte : le test e2e de la PR #50 échouait une fois sur 16 environ, sous charge, y compris sur
  `main`. Non reproduit en 28 essais. Plutôt que de deviner, le message d'assertion a été enrichi
  (position, défilement, élément au-dessus) : à la première occurrence, tous les boutons mesuraient
  0 × 0 — détachés. `locator.evaluateAll` résout les éléments, puis le redessin d'arrière-plan du
  classeur (prix) les remplace avant la mesure.
- Leçon : la géométrie se mesure dans un seul `page.evaluate` (recherche et mesure atomiques) ;
  un échec intermittent se traque en instrumentant l'assertion, pas en relançant.
- Action : PR #61 ; règle ajoutée à `.claude/agents/testeur.md`.

### 2026-12-21 — [avocat-utilisateur] Le garde-fou générique a un angle mort
- Contexte : PR #62. Le garde-fou « hors de l'écran » (#55) passait sur le composeur d'échange :
  la fenêtre était bien entière à l'écran… mais son action principale, au bas de son contenu qui
  défile, était coupée (823–867 px sur 844). De même « Échange fait », redessiné sous l'écran.
  Deux défauts notés au backlog depuis l'audit du matin, jamais remesurés depuis.
- Leçon : un garde-fou générique rassure à tort sur ce qu'il ne regarde pas — en écrire la limite
  à côté de lui, et remesurer un défaut connu avant de le croire couvert.
- Action : correctif + tests e2e (rouges sans chacun des deux correctifs) ; extension du
  garde-fou à l'action principale d'une fenêtre notée au backlog, à mesurer d'abord.

### 2026-12-21 — [testeur] Un sélecteur trop large : la page portait aussi `data-face`
- Contexte : PR #64. Les flèches du classeur reçu étaient trouvées par `[data-face]`, mais la page
  rendue par `pageHTML` porte aussi `data-face` (son numéro) : le focus était rendu à la page, et
  toucher la page 2 la tournait jusqu'à la 3. Le test du focus clavier l'a révélé ; un premier
  contrôle « toucher la page » sur la page 1 ne prouvait rien (numéro 0 = déplacement nul).
- Leçon : un sélecteur d'attribut `data-*` se qualifie par l'élément (`button[data-face]`) dès qu'il
  vit dans du HTML qu'on n'a pas écrit soi-même ; et un contrôle négatif se fait là où l'ancien code
  produirait vraiment un effet visible (ici la page 2, pas la 1).
- Action : sélecteurs qualifiés ; règle ajoutée à `.claude/agents/relecteur.md`.

### Un contrôle masqué par un état doit rester atteignable (scan de page, relecture PR #68)

Pour faire de la place, la relecture repliait la consigne, les formats et les boutons photo (classe `has-res`).
Le relecteur a trouvé trois culs-de-sac : un échec de la 2ᵉ photo laissait l'utilisateur sans « Réessayer »,
la galerie et le format étaient devenus inaccessibles, et « tout confirmer » validait une carte trouvée par
recherche qui n'avait jamais été montrée sur la tuile. **Point de contrôle** : quand un état cache des
contrôles, rejouer l'erreur, le deuxième passage et chaque message qui renvoie à un contrôle — il doit rester
atteignable. Une action groupée ne valide que ce que l'utilisateur a **vu**.
**Corollaire** : quand un réglage reste modifiable alors qu'un résultat calculé avec lui est affiché (format de la page),
l'affichage et l'enregistrement utilisent le réglage **du calcul** (`ms.pc/ms.pr`), le nouveau ne vaut que pour la suite.

### 2026-12-21 — [architecte] Un déploiement Pages ne se « relance » pas
- Contexte : le déploiement de `main` (#67, autre session) a échoué une première fois sur un incident
  passager de l'API GitHub ; le job a été relancé (« Re-run ») : nouvel échec, « Multiple artifacts
  named github-pages… count is 2 » — la relance ré-uploade l'artefact dans le même run. Un nouveau
  déclenchement (`workflow_dispatch`) a réussi. Les tests, eux, étaient verts.
- Leçon : un déploiement Pages en échec se relance par un NOUVEAU run
  (`gh api -X POST repos/Gonatha/pokemon/actions/workflows/deploy-pages.yml/dispatches -f ref=main`),
  jamais par « Re-run failed jobs ». Vérifier `main` = tests ET dernier déploiement verts.

### 2026-12-21 — [relecteur + testeur] Un geste qui redessine tout ramène en haut
- Contexte : PR #70 (« Mes priorités »). Pour faire apparaître le filtre à la 1re étoile, le gestionnaire
  relançait `renderWantsTab()` : retour en haut de page, extensions repliées, focus perdu — au milieu
  d'une liste de 20 000 px. Les tests étaient verts : une seule extension, une page qui ne défile pas.
  NO-GO et ROUGE indépendants, chiffres à l'appui (défilement 1583 → 0).
- Leçon : un geste met à jour SUR PLACE ce qu'il change (compteur, bouton masqué, carte retirée) ;
  un rendu complet est réservé aux changements de vue explicites, et y garde le focus. Le test qui le
  prouve replie une section et fait défiler avant le geste.
- Action : mise à jour sur place, test « on reste où on est » (rouge avant) ; règle au relecteur.
- Second NO-GO / ROUGE : la mise à jour sur place oubliait d'autres lecteurs des mêmes données —
  « Copier la liste » copiait encore la carte retirée, la pastille du groupe restait figée, et un
  anti-doublon des prix (ids « en cours » simplement ignorés) bloquait le total sur « inconnus » si
  l'on rebasculait le filtre pendant le chargement. Corrigé : promesses en cours partagées (Map),
  file arrêtée seulement en quittant l'onglet ; tests rouges sur la version précédente. Une assertion
  creuse (`|Δ| <= y`, vraie à 0) remplacée par un témoin posé sur le DOM.

### 2026-12-21 — [testeur] Vert en local, rouge en CI : la mesure regardait `scrollY`
- Contexte : PR #70, test « on reste où on est ». En CI, `scrollY` valait 459 au lieu de 450 après
  la 1re étoile ; structure et focus intacts. Le filtre apparu au-dessus gagnait quelques pixels
  avec les polices de la CI, et Chromium compensait le défilement (scroll anchoring) pour garder
  l'étoile en place. Rien n'avait bougé pour l'utilisateur ; le test mesurait un indicateur indirect.
- Leçon : mesurer ce que voit l'utilisateur (position à l'écran de l'élément touché), à égalité
  stricte ; vérifier la nouvelle mesure par un contrôle négatif (ancienne version : 404 → 1519 px)
  et le diagnostic par une expérience (avec `overflow-anchor:none`, le test redevient rouge).
- Action : mesure corrigée ; règle ajoutée à `.claude/agents/testeur.md`.

### 2026-12-22 — [architecte + testeur] Purger pour sauver la collection… sans casser le hors-ligne
- Contexte : PR « stockage plein ». L'architecte a prouvé qu'après ~35 extensions parcourues, le
  localStorage saturé n'enregistrait plus la collection (LS.set avalait l'erreur). Premier correctif :
  purger les caches réseau. Le testeur (ROUGE) a mesuré ce que la purge cassait : les séries purgées,
  la liste des collections ne s'affichait plus hors ligne ; un cache non écrit lançait une fausse
  alerte ; le message (2,2 s) était illisible ; et un tampon de synchro pouvait s'écrire sans sa
  donnée (perte propagée au cloud). Un de mes contrôles était non discriminant (mesuré après un
  rechargement qui retéléchargeait les séries).
- Leçon : un remède qui supprime des données doit être testé sur ce qu'il casse (hors-ligne surtout),
  pas seulement sur ce qu'il sauve ; mesurer l'état juste après le geste, avant tout rechargement.
- Action : séries jamais purgées, message pour les seules données de la collection (9 s), pas de
  synchro sur un échec d'écriture ; défaut résiduel de `stampNow` au backlog.

### 2026-12-22 — [relecteur + testeur] Une confirmation ne vaut que pour ce qu'elle annonce
- Contexte : PR « Tout décocher ». Le 1er correctif ajoutait une confirmation au décochage en lot,
  mais l'action était recalculée au 2e toucher : annoncé « Confirmer (18 cartes) » (cocher), un
  changement de filtre, et le toucher suivant DÉCOCHAIT. Liste vide : « décocher 0 carte ». Double
  toucher : confirmé et exécuté d'un coup. NO-GO et ROUGE indépendants, scénarios à l'appui.
- Leçon : une confirmation mémorise ce qu'elle a annoncé (action ET liste) ; tout ce qui change la
  liste la désarme ; un double toucher ne la valide pas ; une liste vide ne propose rien.
- Action : confirmation liée (sens + identifiants), désarmée au rendu, garde de 400 ms ; « Annuler »
  ne touche pas une carte recochée entre-temps ; test e2e de ces cas (rouge avant).

### 2026-12-22 — [relecteur + testeur] Une mémoire de restauration qui oublie un chemin ressuscite le passé
- Contexte : PR #74 (recocher une carte rend ses exemplaires). Deux chemins ne mettaient pas la
  mémoire de session à jour : « Annuler » de « Tout décocher », et décocher une carte SANS détails
  (l'ancienne entrée restait). Scénario reproduit par les deux, indépendamment : carte ×3 NM, 1 à
  l'échange → tout décocher → annuler → ramenée à 1 exemplaire → décochée → recochée : de nouveau ×3
  et reproposée à l'échange.
- Leçon : pour toute mémoire d'annulation, faire la liste de chaque chemin qui touche la donnée et
  tester le pire enchaînement (annuler, modifier, re-retirer), pas seulement l'aller-retour.
- Action : purge sur ces deux chemins, test « jamais de détails périmés » (rouge avant) ; règle au
  relecteur. Message : « pendant cette séance » (la mémoire ne survit pas au rechargement).

### 2026-12-22 — [architecte] Un tampon de synchro ne s'enregistre jamais sans sa donnée
- Contexte : PR #75. Le défaut résiduel noté par la PR stockage plein avait DEUX chemins, pas un :
  `stampNow` (une écriture réussie plus tard datait aussi la clé en échec) et `applyLocal` (carte
  reçue d'un autre appareil). L'architecte les a trouvés en relisant tous les écrivains de
  `pk.stamps`. Le relecteur a ajouté un 3e cas (la donnée finit par s'écrire sans autre changement :
  son tampon restait ancien) et la forme de collection recopiée à la main entre mémoire et disque.
- Leçon : pour un invariant « A jamais sans B », lister TOUS les écrivains de A (grep), pas seulement
  celui qui a révélé le défaut ; et vérifier le chemin de retour (B finit par réussir).
- Action : `stampsToPersist` (pur), `LS.failed`/`healed`, forme commune `collectionOf` ; 3 e2e
  rouges avant le correctif sur « toujours dans le cloud après la fusion ».

### 2026-12-22 — [moi] Deux outils de mesure qui mentaient
- Boucle d'attente de la CI : `--jq '[.check_runs|length, (…)]'` se lit `.check_runs | (length, …)` en
  jq → erreur à chaque tour, boucle jusqu'au délai (10 min perdues). Écrire `[(.check_runs|length), …]`
  et tester la boucle une fois à blanc.
- Visibilité d'une pastille arrondie : sonder ses COINS avec `elementFromPoint` touche le fond
  (`border-radius` compte au toucher) → faux « recouvert ». Sonder les milieux des bords.
- Un test de visibilité qui reste vert quand on retire le correctif ne prouve rien : le `click()` de
  Playwright amène déjà l'élément à l'écran. Mesurer ce que le code garantit (le champ monte en haut
  au toucher, pour le clavier du téléphone, que Playwright ne simule pas).

### 2026-12-22 — [relecteur + testeur] Remplacer la collection, c'est purger les mémoires de TOUS les modules
- Contexte : PR « deux onglets ». La relecture de la collection écrite par l'autre onglet purgeait
  les mémoires d'`index.html` mais pas celles de `js/binder.js` : « Annuler » d'un classeur
  restaurait un instantané d'avant et effaçait la carte rangée dans l'autre onglet. Classeur supprimé
  ailleurs : page morte et erreurs JS. Fiche d'un partenaire remplacée par la liste. NO-GO et ROUGE
  indépendants ; la synchro (`applyLocal`) avait les mêmes trous depuis longtemps.
- Leçon : un remplacement de la collection a UN point d'entrée (`collectionReplaced`) qui purge
  toutes les mémoires, modules compris ; tout nouveau chemin de remplacement l'appelle.
- Action : règle ajoutée au relecteur ; e2e à deux onglets (classeur, fiche, partenaire), chacun rouge
  sans son correctif.

### 2026-12-22 — [testeur] Deux tests qui ne prouvaient rien, un filtre qui bloquait
- Le test « deux onglets avec un compte » restait vert sans le correctif : la vérification du cloud
  toutes les 15 s rattrapait la carte avant les 30 s d'attente. Attente ramenée à 5 s. Règle : quand
  un mécanisme de secours existe (synchro périodique), l'attente du test doit être plus courte que lui.
- « La fiche affiche 5 » vérifié par `/5/` sur tout le texte de la fiche : vrai sans le correctif. Viser
  l'élément exact (`#mQ`).
- `node --test --test-name-pattern` avec « » et un `.` dans le motif a bloqué le processus (sans
  sortie, sans fin), correctif en place ou non : écrire des motifs en texte simple.

### 2026-12-22 — [designer-ux] Ni les chiffres ni les tests ne voient ce que voit l'œil (et l'inverse)
- Contexte : 65 tests e2e verts, et pourtant des badges étirés sur chaque carte en double (`.trade` s'appliquait à
  `.tag.trade`), un bouton Scanner posé sur son voisin et un menu coupé. Puis, pendant la correction, l'onglet courant a
  perdu sa couleur : le test vérifiait `aria-current`, pas le fond, qu'une règle plus spécifique annulait.
- Leçon : pour un changement visuel, regarder les captures (`npm run ux:captures`) même quand tout est vert ; tester
  l'effet visible (couleur calculée, hauteur, position), pas seulement l'attribut qui devrait le produire.
- Action : harnais UX (budget, captures, accord), `tests/e2e/ux.test.js`, pièges dans `.claude/agents/designer-ux.md`.

### 2026-12-22 — [designer-ux] Deux équipes, un même défaut
- Contexte : pendant l'audit, la boucle livrait 9 PR dans `main`, dont trois sur les mêmes points (décocher une carte, tout
  décocher, Pokémon dans la recherche). Sa solution (tout rendre en recochant) valait mieux que ma fenêtre de confirmation.
- Leçon : relire `origin/main` avant de commencer un lot ET avant de le livrer ; en cas de doublon, garder la solution
  qui interrompt le moins l'utilisateur et retirer l'autre, plutôt que d'empiler les deux.
- Action : confirmation retirée, menu « Actions » gardé ouvert pour que « Annuler » reste visible (test e2e).

### 2026-12-22 — [relecteur] Un contrôle CI ne doit pas s'exécuter depuis le code qu'il juge
- Contexte : « Accord design » lançait le script de la PR elle-même : une PR pouvait changer le style **et** neutraliser la
  règle, puis passer au vert. De même, débrancher le budget dans `package.json` ne demandait aucun accord.
- Leçon : pour tout garde-fou, essayer de le contourner avant de le livrer ; exécuter la version de la base ; signaler
  une mesure qui disparaît comme un échec, pas comme un silence.
- Action : `design.yml` exécute la version de `main`, tests de contournement dans `tests/accord.test.js`.

### 2026-12-22 — [avocat-utilisateur] Un message rassurant peut couvrir une perte
- Contexte : import d'une sauvegarde. Le menu promet « sans rien retirer ni modifier », le message
  final disait « Rien de nouveau » — et pendant ce temps un classeur local était remplacé par sa
  vieille version (mesuré par l'avocat, reproduit sous Node par l'architecte). Le défaut est venu
  d'une remarque non bloquante du relecteur à la passe précédente, consignée au backlog.
- Leçon : vérifier qu'un message dit ce qui s'est VRAIMENT passé (compter ce qui est gardé, pas
  seulement ce qui est ajouté) ; et les remarques non bloquantes consignées sont une vraie source
  d'évolutions.
- Action : classeur local jamais écrasé (`kept`), message qui le dit, e2e et unitaire rouges sans le
  correctif.
- Coordination : une autre session avait une PR de refonte ouverte (#78) sur les mêmes fichiers ;
  l'évolution prévue sur l'en-tête d'extension a été reportée, et le diff limité à des lignes que
  #78 ne touche pas (vérifié sur son diff).

### 2026-12-22 — [relecteur + testeur] Hors ligne d'abord : ce qu'on garde plus longtemps, on peut le servir à tort
- Contexte : PR hors ligne. `getJSON` sert désormais la copie de l'appareil quand le réseau manque. Pour
  aller plus loin, le cache API du service worker avait pris un nom fixe ; NO-GO du relecteur : en ligne,
  sa stratégie « cache d'abord » servait des réponses (prix) vieilles de mois, que `getJSON` retamponnait
  comme fraîches. Les e2e ne le voyaient pas : ils bloquent le service worker. Retour au nom versionné.
- Le testeur a trouvé le cas « réseau qui ne répond jamais » (ni réponse ni refus) : attente infinie
  malgré la copie. Délai de 5 s quand une copie existe, et pour un complément facultatif (l'anglais
  d'une extension déjà chargée) — sinon c'est lui qui bloquait.
- Deux de mes tests ne discriminaient pas : un borné trop large (4 appels enchaînés × délai), un « 404 »
  vérifié par une clé écrite dans les deux cas. Corrigés, chacun rouge sans son correctif.
- Leçon : allonger la vie d'une donnée → vérifier qui la relit EN LIGNE et comme quoi ; tester le réseau
  « pendu », pas seulement « coupé » ; un contrôle négatif par branche du correctif.

### 2026-12-22 — [testeur] Un test vert « 5 fois sur 6 » est un test rouge
- Contexte : renommage d'un classeur (Entrée levait une erreur, Échap enregistrait). Corrigé, test vert
  chez moi ; le testeur l'a lancé 36 fois : 3 rouges. Cause : un rendu d'arrière-plan (prix qui arrivent
  juste après l'ouverture) retirait le champ en pleine saisie → `blur` → fin relancée dans le rendu →
  erreur DOM, nom à moitié tapé enregistré. Le relecteur l'avait reproduit en parallèle (défaut antérieur).
- Leçon : un champ éditable en place se teste aussi contre un rendu de fond pendant la saisie ; et la
  stabilité d'un nouveau e2e se prouve par des dizaines de runs, pas par un seul.
- Action : le rendu de fond attend la fin de la saisie ; le test appelle `BinderUI.refresh()` pendant la
  saisie (rouge sans le correctif) ; 12 runs parallèles verts ; règle ajoutée au relecteur.

### 2026-12-22 — [testeur + relecteur] Une pierre tombale se teste après DEUX synchros
- Contexte : dater un classeur importé « jamais vu ici » de sa propre date reposait sur l'idée qu'un
  classeur supprimé garde son tampon. Faux après la 2e synchro : `mergeCollections` ne parcourait que les
  VALEURS des préférences, et la pierre tombale disparaissait dès qu'aucun côté n'avait plus le classeur.
  Le testeur (ROUGE, parcours à deux appareils) et le relecteur (sous Node) l'ont trouvé séparément ;
  défaut antérieur qui faisait déjà ressusciter un classeur supprimé au retour d'un appareil hors ligne.
- Leçon : une hypothèse sur l'état du système (« il a un tampon ») se vérifie sur la durée — après
  plusieurs synchros, pas une ; les cartes et les prix parcouraient déjà leurs tampons, les préférences non :
  comparer les boucles sœurs.
- Action : pierres tombales des préférences gardées, unitaire et e2e rouges avant ; règle au relecteur.

### 2026-12-22 — [testeur] Un module chargé après un autre, c'est une course
- Contexte : en stressant un test (passe 14 h), le testeur a vu qu'une synchro pouvait finir avant le
  chargement de `js/binder.js` (chargé après `js/cloud.js`) ; il a transformé l'intermittence en
  reproduction (binder.js retardé de 1,5 s) et découvert une perte de données (classeur supprimé du cloud).
- Leçon : un test intermittent n'est pas « juste instable » : chercher la course qu'il révèle ; tout code
  qui lit l'état d'un autre module (`if(window.X)`) doit savoir s'il a fini de charger.
- Action : la synchro démarre après `DOMContentLoaded`, et pas du tout sans le module des classeurs ;
  e2e « lent à charger » et « ne charge pas », chacun rouge sans son correctif.

### 2026-12-22 — [testeur] « Redemander plus tard » ne veut pas dire « à chaque geste »
- Contexte : ne plus mémoriser une extension incomplète (pour la redemander) a fait réattendre le réseau
  à chaque toucher d'un filtre de « Ce qu'il me manque » (55 ms → 5,4 s, mesuré par le testeur, qui a
  comparé avec `main` via `git archive`). Le relecteur l'avait vu à la lecture.
- Leçon : retirer une mémoire de session, c'est mesurer TOUS les rendus qui la relisaient (filtres,
  exclure/inclure), pas seulement la visite ; préférer une mémoire courte à pas de mémoire.
- Action : mémoire de 2 min pour une extension incomplète (échanges et scanner), e2e « un filtre ne
  réattend pas le réseau » rouge sans elle.

### 2026-12-22 — [moi] J'ai modifié un fichier pendant que la suite tournait
- Contexte : PR « Annuler et réglages ». Le testeur avait rendu son verdict ; j'ai corrigé `js/binder.js`
  alors que ma propre suite e2e tournait encore en arrière-plan. Ce passage mélangeait deux versions du
  code : son vert ne prouvait rien. Repéré à temps (`pgrep`), suite relancée proprement avant le commit.
- Leçon (déjà écrite pour le testeur, valable pour moi) : jamais d'édition pendant qu'une suite tourne ;
  avant de modifier, vérifier qu'aucun `node --test` n'est actif, sinon attendre ou l'arrêter.
- Aussi : une règle « garder l'état d'aujourd'hui si l'apparence a changé » était trop large (la seule
  couverture ne touche pas aux couleurs de page) — testeur et relecteur l'ont vue séparément ; la bonne
  condition porte sur l'EFFET (plus aucune couleur de page), pas sur un indice indirect.

### 2026-12-23 — [architecte] Une copie partielle de la collection est une bombe à retardement
- Contexte : `js/trade.js` construisait sa propre « collection » (cartes, prix, fiches, `wantPrefs`) — sans
  les classeurs, ajoutés plus tard au modèle. Tant qu'elle servait à calculer doubles et manques, rien ;
  mais l'échange terminé la passait à `replaceCollection` : tous les classeurs étaient datés « supprimés »
  et la suppression partait au cloud, chez les deux participants. Trouvé en relisant une zone peu revue.
- Leçon : tout ce qui REMPLACE la collection part de la source unique (`Cloud.collection()` /
  `currentCollection`) ; quand on ajoute un champ au modèle, chercher toutes les copies partielles
  (`grep "owned, items"`). Relire régulièrement les zones peu revues (échanges, impression).
- Action : échange appliqué sur la collection entière ; e2e d'échange avec classeurs ; règle au relecteur.

### 2026-12-23 — [architecte] Un test qui n'emprunte pas le chemin de l'app ne protège pas l'app
- Contexte : le test SQL des sauvegardes faisait un `update` nu ; l'app enregistre par `upsert`
  (insert … on conflict do update), qui déclenche BEFORE INSERT puis BEFORE UPDATE. La copie du jour
  contenait donc la NOUVELLE version : les sauvegardes ne protégeaient pas de la dernière modification,
  depuis le début, sans qu'aucun test ne rougisse.
- Leçon : un test d'infrastructure (SQL, RPC) reproduit l'appel EXACT de l'app (voir `js/cloud.js`), pas une
  version simplifiée ; et un correctif SQL n'arrive en production que si le propriétaire réexécute le script.
- Action : garde dans `backup_collection`, test SQL par `upsert` rouge avant ; consigne au propriétaire.

### 2026-12-23 — [architecte] Toute écriture calculée sur la copie locale doit d'abord la mettre à jour
- Contexte : un échange terminé était appliqué sur la collection de l'appareil, puis datée « maintenant » et
  envoyée. Ce que mes autres appareils avaient envoyé entre-temps (5 exemplaires saisis sur le téléphone)
  était écrasé : 1 après l'échange au lieu de 4, sans message. Un `Cloud.sync()` déjà en cours ne suffit
  pas : il a pu lire le cloud avant.
- Leçon : avant d'écrire un état CALCULÉ à partir de la collection entière (échange, restauration, import),
  synchroniser, et exiger une lecture postérieure au début de l'opération (`Cloud.lastSyncFrom`) ; sinon ne
  rien marquer comme fait et réessayer. Un bouton qui attend une synchro qui échoue doit le dire.
- Action : `autoApply` synchronise d'abord ; e2e avec lecture en échec puis collection en retard (rouge avant).

### 2026-12-23 — [relecteur] Un déploiement rouge pour cause d'infrastructure : nouveau passage, pas relance
- Contexte : après #91, `deploy` a échoué (« Fetching artifact metadata failed… re-run later », incident
  GitHub). Relancer le même passage a empilé les artefacts (« Multiple artifacts named github-pages…
  count is 3 ») : il ne pouvait plus réussir. Un nouveau passage (`workflow_dispatch` sur `main`, même
  commit) a réussi du premier coup ; la production servait bien la nouvelle `VERSION`.
- Leçon : si l'étape de déploiement échoue sans lien avec le code, ne relancer qu'UNE fois ; ensuite
  `gh api -X POST repos/Gonatha/pokemon/actions/workflows/deploy-pages.yml/dispatches -f ref=main`, puis
  vérifier la `VERSION` servie (`curl …/sw.js`). Le dispatch déploie la TÊTE actuelle de `main` : vérifier
  d'abord que sa CI est verte. Le commit garde la coche rouge du premier passage.

### 2026-12-23 — [testeur] Le faux serveur n'est pas PostgreSQL : jsonb réordonne les clés
- Contexte : `sameContent` comparait les clés imbriquées dans leur ordre ; jsonb les rend triées par longueur
  puis octets. Un exemplaire `{ q, c, t }` relu du cloud paraissait différent : chaque synchro renvoyait la
  collection, et deux appareils ouverts se la renvoyaient en boucle — en production depuis longtemps, invisible
  aux e2e (le faux serveur garde l'ordre). Trouvé parce que la fusion des étoiles triait sa sortie.
- Leçon : toute comparaison de contenu qui décide d'un envoi est CANONIQUE (ordre des clés ignoré à toute
  profondeur) ; un test qui simule l'ordre de jsonb l'exerce. Quand le fake diverge du vrai service, l'écrire
  dans le test plutôt que le supposer.
- Action : `sameContent` canonique ; test de convergence « comme jsonb » ; proposition au propriétaire de
  faire réordonner le faux serveur (harnais).

### 2026-12-23 — [relecteur + testeur] Un marqueur de synchro se pose sur un GESTE et au plus tôt
- Contexte : « céder au compte à la 1re synchro » (appareil neuf). 1re version : marqueur posé après l'envoi,
  et « session retrouvée = appareil connu ». NO-GO : un appareil en service dont le jeton expire hors ligne
  cédait ses saisies ; un envoi raté annulait une saisie faite après la fusion ; une 1re synchro interrompue
  faisait revenir le défaut. 2e version : testeur ROUGE — abaisser le tampon du BLOC `#wantPrefs` effaçait
  les étoiles anciennes (sans tampon propre), car la fusion par élément s'appuie sur la date du bloc.
- Leçon : un comportement exceptionnel de la synchro se déclenche sur un geste explicite de l'utilisateur
  (le formulaire), jamais sur un état déduit (session, événement d'auth) ; un marqueur « c'est fait » se pose
  dès que l'effet est acquis (fusion appliquée), pas en fin de chaîne. Quand on manipule des tampons, lister
  qui LIT chacun (ici `mergeWants` lit le bloc) avant d'en changer un.
- Action : drapeau `cede` posé par le formulaire, `syncedWith` après la fusion ; trois e2e (appareil neuf,
  1re synchro interrompue + envoi raté, appareil déjà en service) et un test des étoiles anciennes.

### 2026-12-23 — [relecteur] « Fermer à la navigation » : seulement ce qui se consulte, jamais un travail en cours
- Contexte : pour le bouton Précédent, une 1re version fermait TOUTES les fenêtres quand l'adresse change. Le
  relecteur a vu que Précédent pendant la relecture d'une page scannée ou dans une proposition d'échange perdait
  alors le travail sans prévenir — pire qu'avant (la fenêtre restait). Restreint à la fiche et à la vue en grand.
- Leçon : un comportement global sur les fenêtres se décide par liste BLANCHE (ce qui ne contient que de la
  consultation), pas par liste noire d'exceptions. Et ne jamais modifier les fichiers pendant qu'un testeur
  tourne : sa preuve ne vaut plus — l'arrêter et relancer (fait cette passe).

### 2026-12-24 — [relecteur + testeur] Tronquer un texte synchronisé : jamais au milieu d'un emoji
- Contexte : « Nom (2) » était construit avec `slice(0, n)` ; un nom plein d'emojis donnait une moitié de paire
  de substitution (`\ud83d`). PostgreSQL refuse ce JSON (`jsonb`) : toute la collection ne serait plus partie.
  La même faille existait déjà dans `normalize`/`create` (nom > 60), atteignable par un lien de partage.
- Leçon : toute troncature d'un texte qui va dans le cloud passe par `CardfolioBinder.cutText` (ou équivalent),
  testée avec des emojis ; et un test de synchro qui saisit du texte devrait essayer « 😀 » en bordure.
- Action : `cutText` (js/binder.js) pour tous les noms de classeur ; test rouge avant.

### 2026-12-24 — [relecteur] Une syntaxe JavaScript récente casse TOUT le fichier sur un vieux téléphone
- Contexte : `wellFormed` utilisait un « lookbehind » d'expression régulière ; Safari iOS < 16.4 (iPhone 6s, 7,
  bloqués à iOS 15) le refuse à la lecture : `js/core.js` entier ne se chargeait plus, l'app cassait, hors ligne
  compris, dès la mise à jour du service worker. Aucun test ne le voyait (Chromium récent).
- Leçon : dans `js/*.js`, rester sur une syntaxe connue de Safari 15 (pas de lookbehind, pas de `?.=`, pas de
  méthodes trop récentes comme `toWellFormed` sans repli). Un test lit le fichier et refuse le lookbehind.
- Action : expression sans lookbehind (paire capturée) ; test de garde sur `js/core.js`.

### 2026-12-24 — [testeur + relecteur] Une borne calculée sur une longueur compte aussi le vide
- Contexte : pour qu'un classeur puisse dépasser 200 feuilles, la borne suivait `slots.length`. Un lien de partage
  forgé (475 octets : 1×1, 57 600 `null`) faisait un classeur de 28 800 feuilles ; la vue des pages gelait. Et
  les feuilles stockées pouvaient différer de celles que la capacité retenait (225 annoncées, 200 réelles).
- Leçon : une limite qui s'élargit selon le contenu se calcule sur le contenu RÉEL (dernière case occupée), et
  la valeur stockée doit être celle que le reste du code relit (`out.sheets = dims(out).sheets`).
- Action : `occupied(slots)` dans `js/binder.js` ; test du lien forgé et de la cohérence feuilles/capacité.

### 2026-12-24 — [architecte + e2e] Une erreur réseau n'est pas un refus, et deux passages parallèles se marchent dessus
- Contexte : `autoApply` traitait toute erreur de `respondTrade` comme « déjà appliqué ailleurs ». Une réponse
  perdue APRÈS validation par le serveur laissait l'échange marqué appliqué sans que la collection le soit, pour
  toujours. En écrivant l'e2e, la note de reprise disparaissait : deux chargements au démarrage lançaient le même
  passage en parallèle, le 2e recevait le refus et effaçait la note du 1er.
- Leçon : dans un `catch` d'appel serveur, distinguer le refus explicite (message du serveur) de l'inconnu
  (coupure) ; et toute routine asynchrone déclenchée par plusieurs événements (ready, auth, visibilité, minuteur)
  doit être sérialisée — chercher ses appelants avant de lui ajouter un état.
- Action : note `pk.tradePending` + `CardfolioCore.tradeRecovery` (testée) ; `autoApply` partage le passage en
  cours ; e2e « réponse perdue » (rouge avant). Relecteur, deux NO-GO : les gestes faits sur la liste locale
  PÉRIMÉE (bouton encore affiché) effaçaient la note, puis notaient un état déjà échangé par un autre appareil
  (double application). Leçon : un état serveur qui décide d'une écriture se RELIT juste avant (après la
  synchro), jamais sur la liste affichée → `myTrades()` relu dans le passage ; e2e « liste périmée » et
  « déjà appliqué par mon autre appareil ».

### 2026-12-24 — [relecteur] « L'utilisateur a-t-il défilé ? » ne se lit pas dans scrollY
- Contexte : pour rendre la position de l'accueil au retour, on la rendait une fois les cartes trouvées
  affichées, « sauf si scrollY a bougé ». Mais Chromium décale scrollY tout seul quand du contenu naît au-dessus
  de la vue (ancrage de défilement) : on concluait à un geste et la vue restait décalée de la hauteur des cartes.
  Le premier e2e ne le voyait pas (une recherche sans extension trouvée, rien au-dessus de la vue).
- Leçon : l'intention de l'utilisateur se lit dans ses gestes (touchstart, wheel, keydown, pointerdown), pas
  dans un état que le navigateur modifie aussi. Un e2e de défilement doit faire naître du contenu AU-DESSUS.
- Action : annulation sur vrai geste ; e2e « ancrage du navigateur » (cale, cartes retardées).

### 2026-12-24 — [testeur] Un e2e qui appelle le vrai réseau, et une course révélée par un test intermittent
- Contexte : pour simuler une carte sans image, l'e2e faisait `route.fetch()`, qui contourne les données de test
  et appelle le vrai TCGdex. Corrigé (`tcgdex()` des fixtures), le test échouait 5 fois sur 30 : un classeur
  quitté pendant le chargement de ses prix se redessinait par-dessus la page suivante (bug présent sur main).
- Leçon : dans un e2e, ne jamais `route.fetch()` vers une API externe ; partir des fixtures. Et un test
  intermittent n'est pas « instable » par défaut : le rejouer 30 fois et chercher la course (ici un état
  « page affichée » qui survivait au départ de la page) avant tout.
- Action : `affiche(id)` dans js/binder.js (identifiant ET adresse) ; e2e à réponses retardées.
  Relecteur : chercher TOUT `render` après un `await` (pas seulement les rappels) — « Actualiser les prix » aussi.

### 2026-12-25 — [testeur] Rendre une position : une carte repère, pas un nombre de pixels
- Contexte : pour rendre la position du calendrier au retour, on rendait le scrollY d'avant. Les logos
  introuvables (hors ligne) réapparaissent au redessin puis disparaissent : même scrollY, autre contenu à l'écran,
  jusqu'à 782 px d'écart. Notre premier e2e ne descendait pas assez loin pour le voir et passait sur l'ancienne
  version : le contrôle négatif l'a révélé.
- Leçon : une position se rend par un élément repère et sa hauteur à l'écran, recalée tant que la page bouge ;
  et un e2e de position doit se placer là où le contenu au-dessus peut changer de hauteur. Toujours faire le
  contrôle négatif : un test qui passe sur l'ancien code ne prouve rien.
- Action : `rendrePosition` (js/calendar.js) ; e2e aux deux tiers de la frise, logos absents.

### 2026-12-25 — [relecteur] Enregistrer « tout seul » : seulement ce que l'utilisateur a tapé
- Contexte : pour que le prix tapé dans la fiche ne se perde plus, il s'enregistrait à la sortie du champ et à
  la fermeture. Le champ, pré-rempli, était réécrit même sans saisie : un prix changé entre-temps sur un autre
  onglet ou appareil était écrasé (ou un prix retiré ressuscité), puis synchronisé.
- Leçon : un enregistrement implicite (blur, fermeture) ne part que si l'utilisateur a modifié le champ (événement
  `input`) ; la valeur affichée n'est pas une intention. Et un champ numérique rend `""` pour une saisie illisible :
  regarder `validity.badInput`.
- Action : drapeau `tape` dans `openCard` ; e2e « fermer sans rien taper n'écrase pas un prix changé ailleurs ».
  Piège de test : l'événement `close` d'un `<dialog>` arrive APRÈS coup (tâche) ; l'e2e lisait le stockage juste
  avant et passait aussi sur la version fautive — le contrôle négatif l'a révélé (attente ajoutée).

### 2026-12-25 — [relecteur ×3] Un garde-fou qui déconnecte : penser à tous les chemins d'entrée
- Contexte : pour qu'un appareil ne renvoie pas une collection effacée ailleurs, un repère local refuse l'envoi et
  déconnecte. Trois relectures : (1) le repère était oublié à la déconnexion — une session survivante (autre onglet,
  déconnexion ratée) aurait tout renvoyé ; (2) rien ne verrouillait l'effacement contre une synchro concurrente ;
  (3) le lien « mot de passe oublié » relançait la synchro et déconnectait aussitôt, en boucle.
- Leçon : un mécanisme qui coupe ou déconnecte se teste contre CHAQUE porte d'entrée (formulaire, session
  retrouvée, lien de confirmation, lien de récupération, autre onglet) ; et un état qui protège (le repère) ne
  s'efface que sur un geste explicite de l'utilisateur, jamais sur un effet de bord (déconnexion).
- Action : repère `enLigne` (js/cloud.js), oublié seulement par le formulaire et le lien de récupération ; drapeau
  `effacement` ; e2e à deux appareils, lecture vide sans session, lien de récupération.

### 2026-12-25 — [relecteur] Un cache mémoire devant un chargement existant : clé, péremption, fraîcheur
- Contexte : PR #127 (passer d'une fiche à l'autre). Pour un passage immédiat, les cartes voisines étaient
  préchargées dans une Map… que `openCard` consultait aussi pour TOUTE ouverture, sans langue dans la clé ni durée.
  Une fiche rouverte des jours plus tard resservait l'ancienne réponse : `priceFromCard` réécrivait un vieux prix
  avec la date du jour (il passait pour frais, KPI compris), et la fiche française revenait après passage en anglais.
- Leçon : un cache ajouté pour UN chemin (préchargement) ne doit pas changer le chemin normal. Clé complète
  (langue…), durée courte, entrée consommée à l'usage ; et chercher qui retamponne la donnée comme fraîche.
- Action : `prechargerFiche`/`chargerFiche` (clé `langue:id`, 2 min, consommée) ; e2e « une voisine préchargée
  n'est jamais resservie périmée » ; point ajouté à la liste du relecteur.

### 2026-12-25 — [architecte] Deux ouvertures d'une même fenêtre : la plus récente gagne
- Contexte : même famille que les rendus d'échange périmés (#124) et la fiche (#127) : le compositeur d'échange
  attend le calcul des prix ; fermé puis rouvert pour un autre partenaire, le premier rendu, plus lent, écrasait le
  second. Trouvé en relisant le code pour une autre évolution (sélection gardée).
- Leçon : toute fenêtre réutilisée (`#dlg`, `#composer`) qui attend avant de se dessiner porte un compteur
  d'ouverture vérifié après chaque `await`, et ne se dessine pas si elle a été fermée entre-temps.
- Action : `compSeq` dans `openComposer` ; `ficheSeq` dans `openCard`.

### 2026-12-26 — [testeur] Un geste qui change d'adresse « plus tard » : l'attendre avant de naviguer
- Contexte : l'e2e du compositeur (#128) a échoué une fois en CI (PR #129), vert en local. Après « Envoyer », l'app
  ferme la fenêtre, relit les échanges (`await loadTrades()`) PUIS passe à `#echanges/propositions`. Le test,
  voyant la fenêtre fermée, ouvrait aussitôt la page de Bob : quand la relecture traînait, le changement
  d'adresse tardif la recouvrait, et le bouton attendu n'apparaissait jamais.
- Leçon : « la fenêtre est fermée » n'est pas « l'action est finie ». Après un geste qui navigue de lui-même,
  attendre la page d'arrivée (ce que voit l'utilisateur) avant toute navigation du test.
- Action : l'e2e attend « En attente de réponse » sur la page Propositions avant d'ouvrir la page de Bob.

### 2026-12-26 — [testeur] Une fonction qui se met à lever une erreur : tout ce que l'appelant saute
- Contexte : pour qu'une panne de toutes les séries ne donne plus « Aucune extension trouvée » sans un mot,
  `seriesFor` s'est mise à lever une erreur là où elle rendait une liste vide. Suites vertes ; mais la sonde du
  testeur a ouvert chaque page par son adresse : `loadSeries` sautait désormais `route()`, et une extension, les
  échanges ou Explorer ouverts par lien ne montraient plus que le message (avant : la page, liste vide).
- Leçon : quand un chemin « vide » devient un chemin « erreur », relire tout ce que l'appelant fait après l'appel
  (ici l'affichage de la page demandée) et ouvrir chaque page par son adresse. Et un message affiché à la place
  d'un contenu doit survivre aux redessins de ce contenu (`renderSide` remettait « Aucune extension »).
- Action : `route()` aussi après la panne ; message gardé (`seriesPanne`) et remontré par la barre latérale et
  l'accueil tant que la liste est vide ; e2e « extension ouverte par son adresse » pendant la panne.

### 2026-12-26 — [testeur] Un état qui alterne ne se lit pas à un instant donné
- Contexte : `tests/e2e/live.test.js` (« mode continu… une seule fois ») a fait rougir `main` deux fois (après
  #129 et #131), vert à la relance et en local. Carte gardée devant la caméra : à chaque relecture, l'app écrit
  « N° lu : 001/165 — recherche… » PUIS « Pikachu déjà reconnue » ; le test lisait le message 1,5 s après, et
  tombait parfois sur le premier.
- Leçon : un échec intermittent qui revient a une cause ; la chercher dès la deuxième fois au lieu de relancer.
  Un état qui alterne par conception (statut, bandeau, toast) s'attend (`waitFor` avec le texte voulu) ; ne le
  lire instantanément que s'il est stable.
- Action : le test attend « Pikachu déjà reconnue » (5 s) ; la garde « pas de 2e gling » est inchangée.

### 2026-12-26 — [relecteur] Rendre « vide » ou lever : tester la panne PARTIELLE dans chaque `Promise.all`
- Contexte : pour qu'une panne du service ne passe plus pour « rien trouvé », `searchCardsNet` levait une erreur
  quand la liste était vide et qu'une langue était injoignable. Suites vertes ; mais le scanner cherche plusieurs
  numéros en parallèle (`Promise.all`) et l'OCR lit souvent un numéro parasite : pendant une panne PARTIELLE,
  sa recherche vide levait et faisait échouer toute la recherche, alors que la bonne carte était trouvable. La
  page de classeur, d'une autre session, aurait jeté un résultat déjà trouvé. Même famille que la leçon d'hier
  (« une fonction qui se met à lever ») — elle n'avait pas suffi.
- Leçon : avant de faire lever une fonction partagée, chercher chaque `Promise.all` et chaque repli qui l'appelle,
  et les essayer avec UNE requête en panne sur plusieurs. Souvent mieux : garder le contrat et NOTER l'état sur
  le résultat (`list.panne`, `list.incomplet`), que seuls les écrans finaux lisent.
- Action : liste annotée au lieu d'une erreur ; e2e « numéro parasite pendant une panne partielle » ; point
  ajouté à la liste du relecteur.

### 2026-12-26 — [relecteur] Un message d'état vide ajouté sur place : tester le geste INVERSE
- Contexte : sous « Il me manque », la dernière carte cochée laissait une grille blanche → `refreshCardEl` redessine
  la grille vide (« Bravo, l'extension est complète ! »). Mais une carte sortie de la grille n'y revient jamais par
  `refreshCardEl` (sortie si l'élément est absent) : cocher la dernière dans sa FICHE puis la décocher laissait
  « Bravo » affiché avec une carte manquante — avant, la grille était seulement blanche ; le message la rendait fausse.
- Leçon : un message d'état (vide, complet, « aucune ») posé par une mise à jour sur place doit être testé avec le
  geste inverse et par un autre chemin (fiche, « + »/« − », synchro) : ce qui le pose doit aussi savoir le retirer.
- Action : `refreshCardEl` redessine la grille quand une carte doit y revenir et que la grille affiche son message
  vide ; e2e « geste inverse depuis la fiche » ; point ajouté à la liste du relecteur.

### 2026-12-27 — [relecteur] Un retour de focus cherché « dans la page » peut atterrir dans une autre liste
- Contexte : défilement d'une fiche à l'autre étendu aux échanges et aux classeurs (#145, demande du propriétaire).
  À la fermeture, le focus était cherché par identifiant dans tout `#main` ; sur la page d'un collectionneur, la
  même carte est dans deux listes → la page remontait d'un coup en haut, l'utilisateur perdait sa place.
- Leçon : un retour (focus, défilement) se fait dans la liste D'ORIGINE, retenue à l'ouverture ; le test met la
  même carte dans deux listes. Et l'événement « close » d'un `<dialog>` est asynchrone : un test de focus ATTEND
  l'état (le dialogue rend d'abord le focus à l'élément d'ouverture).
- Aussi : la production est désormais servie par pokeclat.fr (redirection 301 depuis gonatha.github.io) : vérifier
  la version déployée avec `curl -sL`.
- Action : `ficheDepuis` ; e2e « même carte dans deux listes » ; point ajouté à la liste du relecteur.

### 2026-12-27 — [testeur] Un correctif sur trois chemins, un test sur un seul ; un redessin qui perd la place
- Contexte : #148, la fiche ouverte suit le prix perso et la priorité synchronisés. Le correctif touchait les trois
  appelants de `collectionReplaced` (autre onglet, synchro cloud, import), mais les e2e ne passaient que par
  « autre onglet » : en retirant le correctif cloud et import, ils restaient verts. Et le redessin (`openCard`)
  remettait la fiche en haut et le focus sur BODY — les flèches du clavier, écoutées sur la fiche, devenaient muettes.
- Leçon : un test par chemin d'entrée, chacun rougissant quand on retire SON correctif (contrôles négatifs un par
  un). Un redessin déclenché par autre chose que l'utilisateur garde sa place (défilement, focus, avec repli sur un
  élément focalisable). Et « en saisie » = une valeur TAPÉE, pas un champ seulement touché (relecteur).
- Action : e2e cloud + import ajoutés ; `openCard(id, { garder })` ; point ajouté aux règles du testeur.

### 2026-12-27 — [relecteur] Une nouvelle porte vers un geste existant révèle un défaut latent
- Contexte : #150, la recherche de l'accueil hors ligne trouve mes cartes et ouvre leur fiche sur place. Avant, la
  vignette menait à l'extension ; la fiche s'ouvrait désormais HORS extension et HORS ligne. Décocher puis recocher
  y effaçait le nom de la carte (`retireCard` retire la fiche, rien ne la réécrivait : carte non chargée) — défaut
  latent, rendu fréquent par la nouvelle porte. Et la liste affichée mentait après le geste inverse.
- Leçon : quand un geste existant gagne une porte d'entrée, rejouer par cette porte le geste ET son inverse, dans
  les conditions de la porte (hors ligne), puis lire les données qui partent à la synchro. Une liste « ce que j'ai »
  affichée sur place doit suivre la collection (fiche fermée, synchro, autre onglet).
- Action : `openCard` reprend la fiche connue ; `rafraichirRepliAccueil` ; point ajouté à la liste du relecteur.

### 2026-12-27 — [testeur] Une réparation à moitié faite, invisible à un test qui ne lit que le nom
- Contexte : #152, une fiche de carte écrite en anglais pendant une panne du français est marquée `en` puis réécrite
  au retour du français. Le test d'Explorer ne vérifiait que `name` et `en` : il passait alors que, la liste des
  séries étant encore celle de la panne (pas de rechargement), la réparation écrivait le nom français de la carte
  avec le nom ANGLAIS de l'extension et retirait la marque — donc figé pour toujours. Le relecteur l'avait signalé
  en « à améliorer » ; le testeur l'a prouvé par une sonde.
- Leçon : une donnée réparée se vérifie champ par champ ; une marque « à réparer » ne se retire que si TOUTES ses
  sources sont saines (carte ET extension) ; et la réparation se teste dans l'état réel où elle arrive (service
  revenu sans recharger). Une remarque « à améliorer » sur une donnée synchronisée et permanente mérite d'être
  traitée avant la fusion.
- Action : `ficheDe` marque aussi l'extension anglaise, `ficheIncomplete` attend carte et extension françaises ;
  e2e « sans recharger » ; point ajouté aux règles du testeur.

### 2026-12-27 — [testeur] Retirer le focus change le sens de tout ce qui teste le focus
- Contexte : #154, la touche « Rechercher » du clavier range le clavier (`blur()`). Sur l'accueil, le champ ne
  remontait à l'arrivée des cartes que s'il avait encore le focus : touché avant elles, elles naissaient hors de vue
  (tablette). Le marqueur de remplacement, posé à chaque Entrée, restait armé quand les cartes étaient déjà là et
  faisait sauter la page au rendu suivant (changement de langue). Deux ROUGE du testeur, mesurés en positions.
- Leçon : un changement de focus se relit avec toutes les conditions sur `document.activeElement` ; un marqueur
  ne s'arme que si l'événement attendu est en route, se consomme une fois, et le test couvre aussi « déjà arrivé ».
  Un attribut ajouté au HTML statique déclenche « Accord design » même sans effet visible : PR laissée au propriétaire.
- Action : `homeRange` + `homeAttente` ; tests 3 et 4 de recherche-clavier ; deux points à la liste du relecteur.

### 2026-12-27 — [testeur] Un test de non-régression révèle un défaut voisin ; une PR de design en attente se rebase
- Contexte : #156, chaque classeur se rouvre à sa page. Le test « ajout d'une extension à un classeur feuilleté
  ailleurs » a montré un défaut PRÉEXISTANT : après un ajout depuis une extension, le classeur s'ouvrait en page 1,
  loin des cartes ajoutées (la page n'était posée que si ce classeur était déjà affiché). Corrigé avec la page
  retenue. Le relecteur : un marque-page écrit par `LS.set` pouvait, mémoire pleine, purger les caches hors ligne
  (`safeSet` fait de la place pour les données de l'utilisateur) → écriture directe, sans purge. Le testeur : un
  chemin d'ajout (« Les ranger ») sans test → ajouté ; la phrase « chaque correctif rougit » était fausse.
- Aussi : #154 (design, en attente du propriétaire) entrait en conflit avec #156 (`VERSION` de `sw.js`,
  `BACKLOG.md`) → rebasée et repoussée aussitôt, `VERSION` plus haute, tests relancés.
- Leçon : une donnée d'agrément (marque-page, préférence d'affichage) ne s'écrit pas par le chemin des données
  de l'utilisateur quand celui-ci purge des caches ; une affirmation « chaque correctif rougit » se vérifie chemin
  par chemin ; une PR en attente d'accord se garde fusionnable (docs/amelioration-continue.md).
- Action : `retenirPage` en écriture directe ; test « cartes à ranger » ; règle ajoutée à la boucle.

### 2026-12-27 — [relecteur] Un garde-fou recommandé rouvre le défaut voisin par un autre chemin
- Contexte : #158, les photos de classeur suivent la sauvegarde. Le relecteur fait corriger un toast « Rien de
  nouveau » mensonger quand des photos échouent, et recommande en plus de sauter les photos quand la collection
  n'a pas pu s'écrire. Appliqué tel quel, ce saut ne comptait pas les photos sautées : le même « Rien de nouveau »
  revenait par ce chemin. Le relecteur l'a vu à la relecture de confirmation ; corrigé en comptant chaque photo
  sautée. Aussi : une photo remplacée par une couleur partait dans un fichier qu'on peut transmettre (export
  aligné sur la règle de l'import), et un plafond par image contre un fichier fabriqué.
- Leçon : une recommandation appliquée se relit comme un diff neuf ; chaque « sauter / ignorer » se demande ce
  que dit alors le message à l'utilisateur. Une donnée qu'on croit remplacée ne doit pas partir dans un export.
- Action : point ajouté à la liste du relecteur.

### 2026-12-27 — [testeur] Même leçon, troisième porte : la page d'origine redessinée sous la fiche
- Contexte : #160, les cartes d'une proposition d'échange s'ouvrent en grand. Cocher ou décocher depuis cette fiche
  passait par `refreshCardEl` → `renderTrades` : l'historique dépliée se repliait, la page remontait en haut, le focus
  tombait sur BODY. Même famille que #150 (accueil hors ligne) et #145 (retour de focus) : une nouvelle porte vers un
  geste existant rend fréquent un redessin global jusque-là rare.
- Leçon : pour toute nouvelle porte vers la fiche, le testeur rejoue « ouvrir → cocher/décocher → fermer » et mesure
  la page d'origine (défilement, dépliés, focus) ; un redessin global n'est pas une réponse à un changement d'une carte
  quand la page n'en dépend pas — mettre à jour sur place ce qui en dépend (ici : le compteur « Mes doubles »).
- Action : point ajouté aux règles du testeur. Restent au backlog : synchro / prix de référence / scan sur l'onglet
  Propositions, et « Ce qu'il me manque » / page d'un partenaire passent encore par `renderTrades()`.

### 2026-12-27 — [avocat + relecteur] Une page remplacée par une autre ; un redessin retiré dont dépendait un autre état
- Contexte : #163. L'avocat a MESURÉ ce que le backlog décrivait comme un simple retour en haut : sur la page d'un
  partenaire, « Je l'ai » depuis la fiche remplaçait la page par la liste des partenaires (`renderTrades()` redessine
  l'ONGLET, pas la page affichée). Le correctif (`majEchanges()`) retirait ce redessin partout où la page n'en dépend
  pas ; le relecteur a reproduit qu'un échange appliqué en arrière-plan ne se rafraîchissait plus — ce chemin passait
  par le redessin retiré. Le testeur a trouvé une branche sans garde-fou (images de secours tardives) et un compteur
  périmé.
- Leçon : une entrée du backlog se vérifie avant d'être classée « mineure » (l'avocat mesure). Retirer un redessin,
  c'est lister ses appelants et ce que chacun change d'autre que la collection.
- Action : point ajouté à la liste du relecteur.

### 2026-12-27 — [relecteur] Une confirmation déjà consommée protège mal l'objet suivant
- Contexte : PR #167 (suivi du scanner en continu). L'avertissement « ta vidéo n'est pas enregistrée » reposait
  sur un drapeau `warned` armé au premier essai de fermeture et jamais désarmé quand une NOUVELLE vidéo
  remplaçait l'ancienne : la vidéo 2 se perdait au premier clic. Le défaut datait de #66 ; le relecteur l'avait
  laissé passer en ne testant que la première occurrence. Même PR : un double toucher sur « Nouvelle vidéo »
  valait avertissement + confirmation.
- Leçon : un drapeau de confirmation se désarme dès que l'objet protégé change, et se teste sur la DEUXIÈME
  occurrence ; un « appuie encore pour confirmer » ignore le 2e toucher d'un double toucher (#73).
- Action : `warn.close` / `warn.rec` horodatés, réarmés par `discardVideo()` ; test e2e de la suite de gestes et
  des doubles clics ; point ajouté à la liste du relecteur.


### 2026-12-27 — [relecteur + testeur] Un rendu différé : l'adresse, l'état après l'attente, la fiche ouverte entre-temps
- Contexte : #169, « Ce qu'il me manque » redessiné en place quand une carte est cochée. Trois défauts du même geste
  « rendre plus tard » : l'écouteur de fermeture de la fiche recouvrait la page atteinte par « retour » (`view` et
  `Trade.tab` inchangés — reproduit par le relecteur) ; focus et dépliés lus AVANT le chargement, rendus périmés ; une
  fiche ouverte PENDANT un chargement lent voyait la page redessinée sous elle (testeur, avec un chargement retenu par
  une porte plutôt qu'un délai).
- Leçon : tout rendu différé revérifie l'adresse, lit l'état à restituer après l'attente, et se reporte si une fiche
  s'est ouverte ; un test de « pendant le chargement » retient la réponse (porte) au lieu d'attendre au hasard.
- Action : point ajouté à la liste du relecteur.

### 2026-12-27 — [relecteur + testeur] Un test qui passe pour une mauvaise raison ; le geste inverse oublié
- Contexte : #171, après « Déplacer » ou un scan de page, le classeur cible s'ouvre sur les cartes ajoutées. Les
  premiers tests vérifiaient qu'une carte était « à l'écran » alors que la cible la contenait déjà : ils rougissaient
  bien sans le correctif, mais pour la page, pas pour la carte (relecteur). Le testeur a trouvé que « Annuler » un
  déplacement laissait la cible sur une page vidée.
- Leçon : viser la page exacte, avec des données absentes avant le geste ; tester le geste qui défait.
- Action : point ajouté aux règles du testeur.

### 2026-12-27 — [relecteur + testeur] Un focus rendu par rang de liste ; le focus hors carte oublié
- Contexte : #173, la page d'un collectionneur (`#p/`) redessinée en place quand la collection change. Le focus
  était rendu par le rang de la liste parmi les `.grid` : une liste vidée devient un message, les rangs glissent et le
  focus partait dans une autre liste, ou dans un volet replié (perdu). Un focus sur un titre de volet ou un onglet
  (sans `id`) sautait sur « Proposer un échange » — Entrée ouvrait alors le compositeur. Un redessin sous le
  compositeur ouvert retirait le bouton qui l'avait ouvert. Trouvé par le relecteur ET le testeur, séparément.
- Leçon : une clé stable par liste (`data-liste`), tous les types d'éléments focusables, un repli vers une cible
  atteignable ; « fenêtre ouverte » veut dire toutes les fenêtres, pas seulement la fiche.
- Action : point ajouté à la liste du relecteur.


### 2026-12-28 — [relecteur] Un cache rempli en arrière-plan garde aussi les réponses dégradées
- Contexte : #175, la carte lue pour son prix sert à sa fiche. Le relecteur a reproduit après la fusion qu'une carte
  reçue en anglais pendant une panne du français était resservie au retour du français ; de même pour un prix en
  panne, et pour une demande restée sans réponse, dont la fiche héritait.
- Leçon : avant de partager une réponse ou une demande en cours, se demander ce qu'elle vaut si elle est un repli, un
  échec partiel, ou si elle n'arrive jamais. La relecture se fait avant la fusion, pas après.
- Action : réponses de secours non gardées, prix en panne redemandé, demande muette relancée après 3 s ; tests e2e.
- Suite (#177, relecteur) : dans une course entre deux demandes, un résultat dégradé (repli, panne avalée) ne doit pas
  battre le bon résultat encore en route.

### 2026-12-28 — [architecte + testeur + relecteur] Une perte de données hors liste, puis sa sœur ; un test qui contourne l'app
- Contexte : passe de 0 h. L'architecte, en vérifiant les candidats, a trouvé plus grave qu'eux : « Retirer l'image »
  d'un classeur effaçait couverture, fond et page quelle que soit la portée choisie (#176). En vérifiant ce correctif,
  le testeur ET le relecteur ont trouvé la même famille ailleurs : une page déplacée laissait sa photo au vieux numéro
  (#178). Point commun : les photos vivent HORS de l'état du classeur (localStorage, non synchronisées) et des gestes
  sur l'état (retrait, déplacement, « Annuler ») les oubliaient. Ensuite, « Annuler » restaurait l'instantané des
  couleurs et masquait une photo posée depuis (relecteur) : on inverse désormais à partir de l'état actuel.
- Surprise de test : un test qui écrivait `pk.binders` directement dans localStorage passait pour rien — l'app garde
  `binders` en mémoire et ne le relit pas.
- Leçon : relire la zone des candidats, pas seulement les classer ; une donnée gardée hors de l'état se vérifie sur
  CHAQUE geste qui bouge ou défait l'état ; un état préparé en test passe par les globales de l'app.
- Action : règles ajoutées à l'architecte et au testeur.

### 2026-12-28 — [relecteur + testeur] Un libellé d'affichage devenu donnée : ses replis aussi
- Contexte : #180, une carte cochée hors ligne depuis une proposition, un partenaire ou un classeur enregistre une
  fiche provisoire avec le nom que montrait la liste. Le relecteur ET le testeur, séparément : le classeur passait
  `cardMeta(x).name`, dont le repli d'affichage « Carte n° 003 » devenait le NOM enregistré, synchronisé et publié
  aux partenaires. Le relecteur a ajouté : le repli `|| sid` aurait enregistré « sv01 » comme nom d'extension, et un
  nom de liste anglais, non marqué, aurait été figé par une extension chargée en anglais pendant une panne.
- Leçon : quand une valeur faite pour l'écran devient une donnée, chacune de ses valeurs de repli devient une donnée
  aussi ; ne passer que des valeurs réelles, et marquer le provisoire (`prov`) pour que la vraie donnée le remplace.
  Côté synchro, une donnée provisoire ne doit jamais écraser une donnée complète venue d'ailleurs (architecte).
- Action : point ajouté à la liste du relecteur.

### 2026-12-28 — [avocat + architecte + relecteur] Un candidat retourné ; un « inchangé » qui ne prouvait rien
- Contexte : passe de 4 h. Le backlog notait « une palette ne retire pas la photo de couverture » ; en relisant la
  zone, l'avocat ET l'architecte ont retourné le candidat : l'envers était la vraie perte (une pastille touchée « pour
  voir » effaçait la photo sans question). Appliquer le candidat tel qu'il était écrit aurait ajouté une 2e perte
  silencieuse (#182). Puis le relecteur : le test « refusé → couleur inchangée » touchait la 1re pastille, qui EST la
  couleur par défaut — il passait même si le code faisait l'inverse ; le test palette ne lisait pas les couleurs.
- Leçon : un intitulé du backlog est une hypothèse, pas une spécification — vérifier dans quel sens est la perte avant
  de l'appliquer ; un test « rien n'a changé » choisit une entrée différente de l'état de départ et lit chaque effet.
- Action : règle ajoutée au testeur.

### 2026-12-28 — [testeur + relecteur] « Annuler » restaurait des marques qui pointent hors de l'instantané
- Contexte : #185, une couleur ne masque plus sans question les photos de fond et de page. Le testeur a montré par un
  test un défaut voisin, déjà sur main : poser une photo de page (geste sans instantané), puis « Annuler » un geste
  antérieur → `popUndo` remettait le `pageBg` de l'instantané et la marque « img » disparaissait : photo masquée,
  sortie de l'export, sans question. Corrigé : les marques suivent le classeur actuel. Le relecteur a ensuite trouvé
  le cas inverse (photo dans l'instantané, couleur acceptée depuis → la couleur actuelle doit rester). Même famille
  que #178 (couleurs inversées à partir de l'état actuel).
- Leçon : un champ restauré par « Annuler » qui DÉSIGNE une donnée gardée ailleurs (photo locale) ne se restaure pas
  aveuglément ; ce qui ne prend pas d'instantané suit l'état actuel.
- Action : règle ajoutée à l'architecte.

### 2026-12-28 — [relecteur + testeur] Un fichier importé qui bloque le démarrage ; deux onglets qui se relancent
- Contexte : passe de 8 h. #187 (« Supprimer le classeur » annonce ses photos) sans accroc. #189 (historique de la
  valeur dans la sauvegarde) : deux NO-GO et un ROUGE. Un identifiant de carte « constructor » dans un fichier trafiqué
  passait le filtre ; `valueChange` lisait `cards[id] || défaut` → une fonction héritée → l'app plantait à chaque
  démarrage, l'historique étant déjà enregistré. Puis la correction « un autre onglet relit l'historique » passait par
  `reloadFromStorage`, qui redessine et RÉÉCRIT : deux onglets dans des modes de prix différents se relançaient sans
  fin (7 écritures en 4 s, au repos). Aussi : le jour même compté « récupéré » (un test existant l'a vu), de fausses
  « baisses » avec un point de comparaison d'un autre mode de prix.
- Leçon : une donnée venue d'un fichier se filtre ET se lit par `hasOwn` (la lecture protège aussi ce qui est déjà
  enregistré) ; un écouteur `storage` ne réécrit jamais ce qu'il relit — tester deux onglets au repos.
- Action : deux points ajoutés à la liste du relecteur.

### 2026-12-28 — [humain + architecte] Des cases vides pendant le chargement d'une extension
- Contexte : capture du propriétaire (iPhone, réseau faible), une carte sur deux vide. `srcset` + `46vw` faisait
  télécharger la version HD (≈ 80 Ko) de chaque vignette, sans rien montrer avant ; pour les extensions de secours
  (sm3.5, swsh4.5sv…), un PNG de 600 à 800 Ko. Et les prix (une requête par carte, 6 à la fois) prenaient le débit.
- Mesuré (réseau simulé, téléphone 3x, premier écran visible) : 3 Mb/s 5,8 → 2,0 s ; 1,2 Mb/s 13,9 → 3,9 s ;
  extension de secours à 5 Mb/s 24 → 2,5 s. À 1,2 Mb/s, après un défilement rapide : visible 13,6 → 2,9 s, mais net
  en 19 s au lieu de 13,6 (les petites images déjà demandées passent d'abord).
- Leçon : le test « ça se charge » ne dit rien du temps ; mesurer avec un débit PARTAGÉ (images et prix ensemble),
  sur un écran 3x. Une file qui cède le passage ne doit attendre qu'avec un travail en main (sinon elle finit en retard).
- Action : `js/images.js` (petite d'abord, nette à l'écran, reste d'avance), `sw.js` rend la meilleure taille rangée,
  Scrydex pour les vignettes de secours (1 043 images vérifiées) ; tests/images.test.js, tests/sw.test.js,
  tests/e2e/images-fluides.test.js.

### 2026-12-28 — [avocat + relecteur + testeur] Un geste de sortie hors liste ; un test qui comptait les requêtes
- Contexte : passe de 10 h. L'avocat, en relisant les gestes de sortie, a trouvé plus grave que la liste :
  `supa.auth.signOut()` sans portée = globale — se déconnecter du téléphone déconnectait l'ordinateur, et sans réseau
  la session restait alors que l'écran disait « Déconnecté » (#191 ; vérifié dans le code d'auth-js, que le faux
  serveur e2e ne voit pas — test sur l'adaptateur extrait). Puis #192 (réimpression après une préparation hors
  ligne) : l'assertion « ne redemande que lui » comptait les requêtes ; elle restait verte sans la reprise, les images
  déjà chargées venant du cache mémoire (relecteur, par un mutant). Le testeur a trouvé qu'un rendu d'une ouverture
  précédente écrivait dans la fenêtre rouverte (préexistant).
- Leçon : auditer les gestes de sortie avec deux appareils et sans réseau, en lisant la bibliothèque réelle ; compter
  le travail, pas les requêtes ; une fenêtre réutilisée appartient à sa dernière ouverture.
- Action : règles ajoutées au testeur et à l'avocat de l'utilisateur.

### 2026-12-28 — [testeur] Un filtre de sécurité trop étroit : de vraies cartes écartées en silence
- Contexte : #195, historique des classeurs dans la sauvegarde. Le filtre d'identifiants posé contre les clés
  hostiles (#189) n'admettait que `[\w.-]` : le testeur a vu que les Zarbi « exu-! » et « exu-? », de vraies cartes
  (présentes dans `data/image-fallbacks.json`), disparaissaient du point de comparaison importé — leur valeur aurait
  compté en « cartes ajoutées » au lieu de « marché ». Le même filtre de #189 avait le défaut, passé inaperçu à deux
  relectures.
- Leçon : un filtre de sécurité se teste aussi dans l'autre sens — sur les vraies données, pas seulement sur les clés
  hostiles. Ici : premier caractère alphanumérique (écarte `__proto__`), puis `[\w.!?%-]`, et `in Object.prototype`.
- Action : point ajouté à la liste du relecteur.

### 2026-12-28 — [relecteur + testeur] Échanges : un champ oublié, une référence « avant » piégée par un 2e échange
- Contexte : passe de 14 h, deux défauts d'échange trouvés en relisant le parcours entier. #197 (valeurs reçues
  filtrées) : le relecteur a vu que l'état `cond` restait recopié brut ; le testeur, qu'un `card_id` « constructor »
  bloquait la page des propositions (`fbImg` lisait le prototype — préexistant). #198 (carte retirée à la main pas
  retirée une 2e fois) : la quantité notée à l'accord ne savait pas qu'un AUTRE échange donnant la même carte avait
  retiré un exemplaire depuis — relecteur et testeur l'ont trouvé séparément ; la note était aussi prise avant la
  synchro (copie en retard) ; puis la correction par l'heure du serveur ratait sur un appareil en avance → liste des
  échanges déjà appliqués, sans horloge.
- Leçon : énumérer chaque champ d'une donnée venue d'ailleurs ; une référence « avant » se teste avec deux opérations
  en attente et une copie en retard ; ne jamais comparer deux horloges.
- Action : deux points ajoutés à la liste du relecteur.

### 2026-12-28 — [humain + relecteur] Une carte à l'image anglaise ne s'ouvrait plus
- Contexte : suites de #188 (fiche hors ligne d'une carte sans image française ; « Garder hors ligne » réapparu sur les
  extensions de secours déjà gardées). Le test de la première a montré un défaut plus ancien : `imgFail` marquait
  l'image `data-f` (repli anglais), la marque des boutons de filtre → toucher la carte relançait un filtre au lieu
  d'ouvrir sa fiche. Aucun test ne touchait une carte APRÈS un repli d'image.
- De #188 : une écriture en cache passée en tâche de fond peut faire annoncer un succès faux (essayer un `put` qui lève),
  et un préchargement remplit un cache plafonné (compter ce qu'il évince, surtout les extensions gardées).
- Leçon : un attribut `data-*` posé par le code sur un élément cliquable ne doit être le sélecteur d'aucun écouteur
  délégué (`closest("[data-…]")`) ; un état de repli se teste aussi au toucher, pas seulement à l'œil.
- Relecteur NO-GO sur la première version de #194 : la fiche passait à l'anglais avant d'essayer la petite française, et
  n'affichait plus rien hors ligne pour une carte ordinaire ; le test ne vérifiait que la largeur. Un repli qui change
  d'adresse se teste avec SEULEMENT l'ancienne en cache, et en vérifiant l'adresse affichée.

### 2026-12-28 — [boucle + testeur + relecteur] Un déploiement relancé échoue ; un message qui en efface un autre
- Contexte : passe de 16 h. Le déploiement de main après #194 (autre session) avait échoué : « Multiple artifacts
  named github-pages » — la RELANCE d'une exécution (tentative 2) téléverse un 2e artefact du même nom. Un NOUVEAU
  lancement (`workflow_dispatch`) l'a réussi ; aucun code en cause. Puis #200 (carte reçue déjà cochée : signalée,
  jamais sautée) : le testeur a vu que deux échanges appliqués dans le même passage s'affichaient chacun dans un
  message, le 2e effaçant le 1er et son avertissement (déjà vrai pour « déjà retirée », #198) ; et que deux échanges
  TERMINÉS ensemble s'annulaient la protection — « terminé » n'est pas « appliqué ici ».
- Leçon : un déploiement Pages en échec se relance par un nouveau lancement, pas par « re-run » ; un avertissement
  dans une boucle se cumule en un message ; une référence « avant » ne compte que ce qui est déjà APPLIQUÉ.
- Action : point ajouté à `docs/amelioration-continue.md` (santé de main) et à la liste du relecteur.

### 2026-12-28 — [architecte + relecteur + testeur] Une garde qui saute la reprise fige l'état
- Contexte : passes de 18 h et 20 h. Déploiement Pages en échec de 17 h à 19 h, même sur relance manuelle (artefact
  téléversé, métadonnées introuvables une seconde après — panne GitHub) : fusions suspendues, relance réussie à 20 h.
  #202 (classeurs suivent le prix de référence) : le testeur a vu que la liste redessinée remontait en haut. #203
  (scanner : reprise après une recherche ratée) : les trois agents ont trouvé, séparément, qu'une garde `!scan.stream`
  sautait la reprise quand la caméra n'était pas encore prête — la pause restait pour toujours — et qu'une proposition
  précédente laissait la vidéo réduite.
- Leçon : une garde qui SAUTE une remise à zéro (au lieu de la différer) fige l'état dès que la ressource arrive plus
  tard ; lever le drapeau et laisser la ressource lancer le travail. Un redessin « sur place » garde la position.
  Pendant une panne de déploiement, ne pas empiler les fusions.
- Action : point ajouté à la liste du relecteur.


### 2026-12-28 — [architecte + avocat + relecteur + testeur] Une protection d'un module manquait à son jumeau ; un travail en vol
- Contexte : passe de 22 h. #205 : `CardfolioCore.recordValue` neutralisait déjà un changement de « Prix de référence »,
  mais l'historique des classeurs (`B.record`), écrit sur le même modèle, ne le faisait pas : passer au prix le plus bas
  inscrivait une baisse « marché » inventée. Désaccord utile : l'architecte ne corrigeait que « marché » ; l'avocat a vu
  que le total resterait faux et qu'il ne fallait pas réécrire le relevé de la veille (2e relevé du même jour). #206 :
  une lecture caméra en vol pendant une recherche ratée proposait, après la relance, une carte d'une image antérieure.
  Le relecteur a vu que le 1er test libérait la lecture AVANT la relance de 900 ms : il ne protégeait pas la relance
  gardée dans le `finally` (une mutation `if(!caduque()) scheduleScan()` restait verte).
- Leçon : quand deux modules tiennent un historique ou un calcul jumeau, chercher dans l'un les protections absentes de
  l'autre (mode, clés hostiles, mêmes jours). Un travail asynchrone retient au départ le numéro de demande et
  s'abandonne s'il a changé ; son test le retient en vol au-delà de tous les minuteurs concurrents.
- Action : points ajoutés aux listes de l'architecte et du testeur.

### 2026-12-29 — [avocat + architecte + relecteur + testeur] Le jour UTC n'est pas le jour du téléphone ; un réglage propre à l'appareil, et les onglets
- Contexte : passe de 0 h. #208 : le fichier de sauvegarde était daté du jour UTC (`toISOString().slice(0,10)`) — en
  France, une sauvegarde peu après minuit portait la date de la veille ; le maximum de la date de naissance avait le
  même défaut. Le relecteur a vu que le serveur compare encore à SON jour (`current_date`) : le commentaire promettait
  plus que le correctif. #209 : `pk.priceMode`, réglage propre à l'appareil (hors `SYNC_KEYS`), n'était pas écouté
  entre onglets — l'onglet en retard réécrivait l'historique avec l'ancien mode (#205 l'a rendu visible).
- Leçon : tout « aujourd'hui » montré à l'utilisateur (nom de fichier, borne de date, historique) passe par
  `CardfolioCore.localDay()` ; une borne vérifiée des deux côtés (client et SQL) se compare au même jour, ou la
  différence est dite. Une clé locale qui pilote un calcul écrit (mode de prix) s'écoute dans l'écouteur `storage`
  comme une clé synchronisée, relue sans écrire. Technique de test : fuseau émulé par CDP
  (`Emulation.setTimezoneOverride`) + `context.clock.setFixedTime` dans `prepare`, et deux onglets par
  `page.context().newPage()` — sans toucher `helpers.js`.
- Action : points ajoutés aux listes du relecteur et du testeur.

### 2026-12-29 — [architecte + avocat + testeur] Une leçon appliquée en grand : le jour lu en UTC, cette fois à l'affichage
- Contexte : passe de 2 h. La leçon de #208 (jour UTC ≠ jour du téléphone) a guidé l'architecte et l'avocat vers le
  défaut miroir : `new Date("2026-12-01")` vaut minuit UTC, affiché la veille à l'ouest de Greenwich (#211). Remède
  discuté : un réglage à chaque site (`timeZone: "UTC"`) contre une fonction pure testée — la fonction gagne : un seul
  endroit, testable sous plusieurs `TZ`, et juste quel que soit le format. Le testeur a vu qu'elle rendait « 2026-13-01 »
  plausible (1er janvier 2027) là où `new Date` disait « invalide ».
- Leçon : une leçon d'un cycle se cherche aussitôt dans son MIROIR (écrire un jour / lire un jour). Une fonction de
  date se teste avec `TZ=America/Montreal` et `TZ=Pacific/Kiritimati npm test`, et avec des jours impossibles.
- Action : point ajouté à la liste du testeur.

### 2026-12-29 — [boucle + testeur] Un contrôle négatif a failli effacer le correctif
- Contexte : passe de 4 h (#212, recherche « dracaufeu ex »). Pour le contrôle négatif, la boucle a remplacé `js/core.js`
  par sa version de main via `git show origin/main:js/core.js > js/core.js`, puis l'a « restauré » depuis une copie
  prise PLUS TÔT, avant une correction de la regex : la correction a disparu sans bruit. Repérée seulement parce
  qu'un compteur (`grep -c`) a été relu ; réappliquée avant le commit.
- Leçon : un contrôle négatif copie la version COURANTE juste avant l'échange (une copie par contrôle, jamais une
  ancienne), et vérifie après restauration que `git diff --stat` est identique à avant. Ou, plus sûr : commit d'abord,
  puis `git stash` / `git checkout origin/main -- fichier` et `git checkout HEAD -- fichier` pour revenir.
- Action : point ajouté à la liste du testeur.

### 2026-12-29 — [testeur + relecteur + boucle] Tester un vrai service worker ; et encore une restauration ratée
- Contexte : passe de 6 h (#213, fiches de cartes et date des prix). Le testeur a monté le VRAI `sw.js` dans Chromium
  (contexte à lui, sans les helpers) et trouvé trois pièges de Playwright : `context.route` voit les requêtes du SW
  mais `setOffline` ne les coupe pas (la route doit simuler la coupure) ; une route coupe le cache HTTP, donc le SW
  reçoit TOUTE demande en `cache: "reload"` (forcée) — une voie « copie récente » n'y est jamais prise ; un
  `waitForFunction` à prédicat asynchrone n'attend pas l'écriture du cache (boucle à la place). Le relecteur a, lui
  aussi, vérifié en vrai Chromium qu'une Response construite par le SW est lisible par la page (en-tête compris).
- La boucle a encore perdu une modification non committée : une commande de « nettoyage » (`git checkout HEAD -- sw.js`)
  lancée en fin de ligne a annulé le durcissement qu'elle venait d'écrire. Repéré par un `grep -c` à 0, réappliqué.
- Leçon : une modification se COMMITE avant tout contrôle négatif ou commande git de restauration (même leçon que
  #212, appliquée trop tard) ; jamais de `checkout -- fichier` en fin d'une commande qui vient d'écrire ce fichier.
- Action : pièges Playwright du SW ajoutés à la liste du testeur.

### 2026-12-29 — [boucle] Un bouton introuvable dans le test : il était dans un menu replié
- Contexte : passe de 8 h (#214). Le test e2e attendait 15 s `#loadPrices` « visible » : le bouton existe, porte le bon
  texte, mais vit dans `<details class="acts">` (« Actions ») replié. Le débogage par `offsetParent` disait « visible »
  à tort ; vingt minutes perdues.
- Leçon : un bouton d'action d'extension s'atteint comme un doigt : ouvrir `details.acts > summary` d'abord. Avant de
  chercher une cause compliquée, regarder les ancêtres de l'élément (`closest("details:not([open])")`).
- Action : point ajouté à la liste du testeur.
