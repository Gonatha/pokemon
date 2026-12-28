# Amélioration continue — mode d'emploi

Cardfolio est suivi par une **équipe de sous-agents** qui se challengent pour faire
progresser le projet en continu, y compris quand personne n'est là pour piloter.

## L'équipe

| Agent | Rôle | Sa question |
|-------|------|-------------|
| **architecte** | Structure, dette, évolutions techniques | « Est-ce que ça tiendra, et au prix de quelle complexité ? » |
| **testeur** | Tests, bugs, cas limites, preuve | « Montre-moi que ça marche. » |
| **avocat-utilisateur** | Valeur et expérience du collectionneur | « Qu'est-ce que ça apporte à l'utilisateur ? » |
| **designer-ux** | Interface, hiérarchie, fluidité, concurrents | « Est-ce évident, rapide et beau, du premier coup ? » |
| **relecteur** | Dernier filet : correction, régression, sécurité | « GO ou NO-GO, et pourquoi ? » |

Ils **ne sont pas d'accord par construction** : l'architecte veut la simplicité,
l'avocat veut la valeur, le designer veut la clarté, le testeur veut la preuve, le relecteur doute. C'est le
frottement entre eux qui fait les bonnes décisions.

## La boucle d'un cycle

Un cycle = un petit lot d'améliorations, livré en une Pull Request. On lance les agents
dans cet ordre, puis on fait un tour de contradiction.

0. **Santé de `main` d'abord (auto-réparation).** Vérifier l'état de la CI du dernier
   commit de `main` (`gh api repos/Gonatha/pokemon/commits/main/check-runs`). Si `main`
   est **rouge**, la seule mission de ce cycle est de le **remettre au vert** : corriger,
   ou revenir au dernier commit vert si la panne n'est pas vite réparable. On ne commence
   aucune nouveauté tant que `main` n'est pas sain.
1. **État des lieux.** Lire `CLAUDE.md`, ce fichier, `BACKLOG.md`, `docs/journal-agents.md`,
   et le `git log` récent. Faire tourner la suite de tests pour partir d'une base connue.
2. **Idéation croisée.** Consulter l'**architecte** et l'**avocat-utilisateur** :
   chacun propose les améliorations qui comptent, de son point de vue. Le **testeur**
   signale les zones fragiles ou mal couvertes. Dès qu'un écran change, consulter le
   **designer-ux**, qui mesure avant et après.
3. **Contradiction.** Confronter les propositions : l'architecte challenge la valeur vs
   la complexité, l'avocat challenge l'utilité réelle, le testeur challenge la
   testabilité. On remet en cause — y compris des choix déjà faits dans le projet.
4. **Convergence.** Choisir l'amélioration à faire maintenant (valeur/effort, risque de
   régression faible). Noter la décision (et ce qu'on écarte, avec la raison) dans
   `BACKLOG.md`.
5. **Réalisation.** Implémenter sur une branche de travail. Toute nouvelle logique dans
   `js/core.js` vient avec son test. Respecter les invariants de `CLAUDE.md`.
6. **Vérification.** Le **testeur** fait tourner `npm run test:all` (ou ce qui est
   disponible) et donne un verdict VERT/ROUGE, preuve à l'appui. On ne pousse pas tant
   que ce n'est pas vert.
7. **Relecture.** Le **relecteur** donne GO/NO-GO sur le diff. NO-GO → on corrige et on
   repasse par la vérification.
8. **Montée en compétence.** Si ce cycle a raté quelque chose, s'est trompé, ou a
   découvert une leçon (un piège, une convention, un test manquant), **mettre à jour**
   l'instruction de l'agent concerné dans `.claude/agents/`, ou `CLAUDE.md`, et consigner
   la leçon dans `docs/journal-agents.md`. But : que le prochain cycle ne refasse pas
   l'erreur. Interdit d'affaiblir un invariant de `CLAUDE.md` pour « gagner ».
9. **Livraison (PR auto-fusionnée).** Mettre à jour `BACKLOG.md` (fait / décidé /
   reporté), committer sur la branche de travail, pousser, et **ouvrir une Pull Request**
   vers `main` (titre + description en français : quoi, pourquoi, comment c'est testé).
   Puis **valider et fusionner la PR soi-même**, sans attendre d'humain, une fois que :
   - la suite de tests est verte en local (verdict du testeur), **et**
   - la CI de la PR est verte (`gh api repos/Gonatha/pokemon/commits/<sha>/check-runs`), **et**
   - le relecteur a dit GO, **et**
   - le contrôle « Accord design » est vert. S'il attend l'étiquette `design-validé`, joindre les
     captures avant/après, **laisser la PR ouverte** pour le propriétaire et passer à autre chose.
     Ne jamais poser l'étiquette soi-même (`docs/ux/harnais.md`).

   Fusion en **squash** : `gh api -X PUT repos/Gonatha/pokemon/pulls/<n>/merge -f merge_method=squash`
   (ou, si la fusion directe est refusée, activer l'auto-merge via
   `gh api -X PUT repos/Gonatha/pokemon/pulls/<n>/ccr/auto_merge -f merge_method=squash`).
   `main` étant en production, **jamais** de fusion au rouge. Supprimer la branche après.

## Plusieurs passes, et la pause plutôt que l'arrêt

- Le périmètre est **audacieux** : proposer et implémenter de vraies évolutions, pas
  seulement des refactors.
- Une passe peut enchaîner **plusieurs évolutions** (jusqu'à ~3), chacune livrée au vert
  comme un petit incrément atomique, tant qu'il reste du budget et des idées solides.
- Le système **ne s'arrête pas**, il **se met en pause** : quand le budget de tokens est
  épuisé, les sessions planifiées se suspendent et **reprennent d'elles-mêmes** quand le
  budget revient. Comme tout l'état est dans le dépôt (`BACKLOG.md`, `journal-agents.md`),
  une passe interrompue est simplement reprise par la suivante — rien n'est perdu.
- Chaque incrément = **une PR fusionnée au vert**, atomique, pour qu'une interruption
  (budget épuisé) ne laisse jamais `main` cassé ni une PR à moitié faite bloquante.
- Une PR de **design** attend l'accord du propriétaire (invariant 6) : la passe la laisse ouverte et
  continue. Mais chaque PR fusionnée ensuite peut la mettre en conflit (`VERSION` de `sw.js`, `BACKLOG.md`) :
  après chaque fusion, la passe **rebase la PR en attente** sur `main`, prend une `VERSION` plus haute, relance
  ses tests et la repousse, pour qu'elle reste fusionnable d'un clic. Une nouvelle poussée retire l'étiquette
  `design-validé` : ne jamais rebaser une PR que le propriétaire vient de valider sans le lui dire.

## Règles qui ne plient jamais

Voir la section **Invariants** de `CLAUDE.md`. En résumé : vert obligatoire avant tout
push, jamais de test désactivé/édulcoré, statique/vanilla/hors-ligne, aucun secret,
`main` toujours réparé en priorité, et la montée en compétence ne touche jamais à ces
garde-fous. Chaque passe laisse une **trace écrite** (`BACKLOG.md`), même sans personne.

## Comment lancer un cycle

- **À la main**, dans une session Claude Code :

  > Lance un cycle d'amélioration continue en suivant `docs/amelioration-continue.md`.

- **Automatiquement** : une tâche planifiée récurrente (plusieurs fois par jour) démarre
  une session neuve qui exécute exactement cette boucle et **pousse sur `main`** une fois
  au vert. Elle tourne sans vous ; vous gardez la main pour la mettre en pause, changer
  son rythme ou l'arrêter à tout moment.

- **Déploiement GitHub Pages en échec, tests verts ?** Lire l'erreur avant de toucher au code : « Multiple artifacts
  named github-pages » ou « No artifacts named github-pages » (une seconde après un téléversement réussi) sont des
  pannes intermittentes du service d'artefacts de GitHub — un nouveau lancement du workflow (`workflow_dispatch`)
  suffit ; vérifier le déploiement après chaque fusion ; ne jamais « réparer » le code pour une panne
  d'infrastructure, et le workflow ne se modifie pas sans le propriétaire (passes du 28/12, 16 h et 18 h).

