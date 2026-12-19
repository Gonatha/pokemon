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
