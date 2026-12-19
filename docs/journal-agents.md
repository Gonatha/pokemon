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
