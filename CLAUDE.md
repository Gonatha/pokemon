# CLAUDE.md — Cardfolio

Contexte du projet pour Claude Code et les sous-agents. **Lis ce fichier en premier.**

## Ce qu'est le projet

**Pokéclat** (nom affiché ; « Cardfolio » reste le nom interne : modules `Cardfolio*`, paquet npm) : application web (PWA) pour recenser ses cartes à collectionner
(Pokémon, via l'API TCGdex). Rangement par série/extension, image de chaque carte,
case « Je l'ai », prix du marché, échanges entre collectionneurs, scanner par caméra,
comptes et synchronisation cloud optionnelle.

Application **non officielle**, non affiliée à Nintendo / The Pokémon Company.

## Principes à respecter (non négociables)

1. **Site 100 % statique.** Aucun build, aucun bundler, aucun framework. On ouvre
   `index.html` et ça marche. N'ajoute **jamais** d'étape de compilation ni de
   dépendance d'exécution côté navigateur.
2. **JavaScript vanilla**, style UMD : chaque module `js/*.js` s'exécute dans le
   navigateur **et** sous Node (pour les tests). Garde ce double usage.
3. **Tout en français** : interface, commentaires, messages de commit, noms de
   branches exceptés.
4. **La clé `anon` Supabase est publique** (dans `config.js`) — c'est voulu. Ne mets
   **jamais** la clé `service_role` dans le dépôt. Toute la sécurité des données passe
   par les politiques RLS définies dans `supabase-setup.sql`.
5. **Hors-ligne d'abord** : la PWA doit continuer à fonctionner sans réseau. Si tu
   touches aux fichiers mis en cache, mets `sw.js` à jour en conséquence.
6. **Vie privée** : le journal d'usage (`js/track.js`) est anonyme. N'y ajoute
   aucune donnée personnelle identifiante.

## Carte du code

| Fichier / dossier        | Rôle |
|--------------------------|------|
| `index.html`             | Toute l'UI et l'orchestration (gros fichier, ~127 Ko) |
| `js/core.js`             | **Logique pure** : fusion de collections, prix, offres d'échange, profils. Testée à fond. |
| `js/images.js`           | Chargement fluide des vignettes : petite image d'abord, version nette pour les cartes à l'écran, reste de l'extension pris d'avance (règles pures testées + observateurs) |
| `js/cloud.js`            | Client Supabase : auth, sauvegarde, synchro, amis, échanges |
| `js/trade.js`            | Logique et UI des échanges entre collectionneurs |
| `js/admin.js`            | Mode admin : KPIs, tableau de bord anonyme |
| `js/calendar.js`         | Calendrier des sorties France / Japon (données + logique pure testée + page `#calendrier`) |
| `js/print.js`            | Impression des cartes manquantes à taille réelle (mise en page + PDF purs et testés, fenêtre d'options) |
| `js/binder.js`           | Classeurs virtuels : logique pure testée (format, rangement, redimensionnement sans perte, valorisation, conseils) + pages `#classeurs` / `#classeur-<id>` |
| `js/multiscan.js`        | Scan d'une page de classeur entière : repérage de la grille, règles de confiance (pur, testé) + relecture en grille et rangement en classeur. Mesures : `docs/scan-page.md` |
| `js/live.js`             | Scanner en continu : logique pure testée (format/débit/nom de la vidéo, verdict, anti-répétition, bandeau) + mode continu du scanner (son, liste de séance, enregistrement vidéo sur l'appareil) |
| `js/vision.js`, `js/direct.js` | « Prix en direct » : cartes reconnues à l'illustration (pur, testé, Web Worker) et prix posés sur l'image de la caméra. Catalogue `data/card-prints.bin`, à régénérer à chaque nouvelle extension : `docs/prix-direct.md` |
| `js/track.js`            | Journal d'usage anonyme |
| `config.js`              | Config Supabase (URL + clé anon publique) |
| `supabase-setup.sql`     | Schéma, fonctions RPC et politiques RLS |
| `data/`                  | Données statiques (fallbacks d'images) |
| `scripts/`               | Outils hors-ligne (ex. génération de fallbacks, banc d'essai du scan de page) |
| `scripts/ux/`, `docs/ux/` | Harnais UX (écrans, mesures, captures avant/après, accord) et connaissances design : `docs/ux/harnais.md` |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA (hors-ligne, installation) |
| `tests/`                 | Voir ci-dessous |

## Tests — toujours faire tourner avant de livrer

```bash
npm test            # logique pure (node --test tests/*.test.js)
npm run test:sql    # schéma Supabase — nécessite PostgreSQL local
npm run test:e2e    # bout en bout, Chromium/Playwright
npm run test:ux     # budget UX : aucun écran ne régresse (docs/ux/harnais.md)
npm run test:all    # les quatre
npm run ux:captures # galerie avant/après, à regarder pour tout changement visuel
```

- `tests/core.test.js` — logique pure (`js/core.js`) ; `tests/binder.test.js` — classeurs (`js/binder.js`) ;
  `tests/multiscan.test.js` — scan de page (`js/multiscan.js`).
  `tests/live.test.js` — scanner en continu (`js/live.js`).
- Caméra en e2e : `setup(FAKE_CAMERA)` lance Chromium avec une fausse caméra, et `fakeScanner(page)`
  remplace Tesseract.js par un faux moteur qui « lit » `window.__ocrText` (voir `tests/e2e/live.test.js`).
- `tests/contract.test.js` — **garde-fou** : vérifie que `js/cloud.js` appelle bien
  les fonctions/tables/paramètres du schéma SQL. Si tu changes un appel RPC ou le SQL,
  ce test doit rester vert.
- `tests/sql/` — teste le schéma sur un vrai PostgreSQL (RLS comprise).
  `tests/sql/security.test.sql` lit le catalogue : RLS sur toute table, `search_path` figé
  pour toute fonction `security definer`, aucune vue, et **aucune fonction ouverte à `anon`**
  hors liste blanche. Toute nouvelle table ou fonction SQL doit y passer sans retoucher la
  liste blanche ; l'élargir est une décision de sécurité à justifier dans la PR.
- `tests/e2e/` — parcours utilisateur réels avec un faux serveur Supabase.
  `tests/e2e/a11y.test.js` vérifie noms accessibles, `alt`, et que fenêtres, messages et barres
  d'action sont **entiers à l'écran et non couverts**, écran par écran : **tout nouvel écran ou
  dialogue y ajoute son passage** (en 390 px, atteint comme un doigt, sans défilement artificiel),
  sinon il échappe au garde-fou.

Règle : **toute nouvelle logique dans `js/core.js` vient avec un test**. Si
PostgreSQL n'est pas disponible localement pour `test:sql`, c'est la CI GitHub
Actions (`.github/workflows/tests.yml`) qui tranche.

## Flux de livraison

- `main` se déploie tout seul sur GitHub Pages (`.github/workflows/deploy-pages.yml`) :
  **toute fusion dans `main` part en production.**
- La boucle d'amélioration continue autonome travaille sur une branche `claude/...`,
  ouvre une **Pull Request**, puis **la valide et la fusionne elle-même** (squash),
  sans attendre d'humain — c'est son mandat explicite. Elle ne fusionne **que** si
  (a) la suite de tests est verte en local, (b) la CI de la PR est verte, et (c) le
  relecteur a dit GO. Jamais de fusion au rouge. **Exception : le design** (invariant 6) attend
  l'accord du propriétaire ; la boucle laisse la PR ouverte et passe à autre chose.
- En session interactive avec un humain, travaille sur une branche `claude/...` sauf
  demande contraire.

## Invariants — ne jamais les affaiblir, même en autonomie

Ces règles sont **sacrées**. La montée en compétence des agents peut faire évoluer
leurs instructions, mais **jamais** retirer ou adoucir ces garde-fous :

1. On ne fusionne dans `main` que si **toute la suite de tests est verte** en local
   **et** en CI sur la PR (preuve à l'appui), et que le relecteur a dit GO.
2. On ne rend **jamais** les tests verts en les désactivant, les sautant ou en
   affaiblissant une assertion.
3. Site 100 % **statique**, **vanilla**, **aucun build/framework/dépendance**
   d'exécution navigateur ; modules utilisables sous Node.
4. **Hors-ligne d'abord.** Aucun secret dans le dépôt (seule la clé anon publique).
5. Si une fusion casse la CI de `main`, la **première** priorité du cycle suivant est
   de réparer ou revenir en arrière (PR de revert) pour remettre `main` au vert — avant
   toute nouveauté.
6. **Un changement de design n'est jamais fusionné sans l'accord du propriétaire** : lui seul pose
   l'étiquette `design-validé`, après avoir vu les captures avant/après. Aucun agent ne la pose, ne
   relève un plafond de `tests/ux/budget.json`, ni n'affaiblit le harnais (`docs/ux/harnais.md`).
7. Un agent ne modifie pas ses propres instructions pour se donner le droit de violer
   1–6.

## Amélioration continue multi-agents

Le projet est suivi par une équipe de sous-agents qui se challengent :
l'**architecte**, le **testeur**, l'**avocat de l'utilisateur**, le **designer UX** et le **relecteur**.
Ils **montent en compétence** : quand un cycle rate quelque chose ou découvre une
leçon, on met à jour les instructions des agents (`.claude/agents/`), ce fichier, ou
le journal `docs/journal-agents.md`, pour que les cycles suivants fassent mieux.
Le fonctionnement de la boucle est décrit dans
[`docs/amelioration-continue.md`](docs/amelioration-continue.md), le backlog vivant
dans [`BACKLOG.md`](BACKLOG.md), les leçons apprises dans
[`docs/journal-agents.md`](docs/journal-agents.md). Lis-les avant de lancer un cycle.
