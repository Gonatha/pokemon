# Amélioration continue — mode d'emploi

Cardfolio est suivi par une **équipe de sous-agents** qui se challengent pour faire
progresser le projet en continu, y compris quand personne n'est là pour piloter.

## L'équipe

| Agent | Rôle | Sa question |
|-------|------|-------------|
| **architecte** | Structure, dette, évolutions techniques | « Est-ce que ça tiendra, et au prix de quelle complexité ? » |
| **testeur** | Tests, bugs, cas limites, preuve | « Montre-moi que ça marche. » |
| **avocat-utilisateur** | Valeur et expérience du collectionneur | « Qu'est-ce que ça apporte à l'utilisateur ? » |
| **relecteur** | Dernier filet : correction, régression, sécurité | « GO ou NO-GO, et pourquoi ? » |

Ils **ne sont pas d'accord par construction** : l'architecte veut la simplicité,
l'avocat veut la valeur, le testeur veut la preuve, le relecteur doute. C'est le
frottement entre eux qui fait les bonnes décisions.

## La boucle d'un cycle

Un cycle = un petit lot d'améliorations, livré en une Pull Request. On lance les agents
dans cet ordre, puis on fait un tour de contradiction.

1. **État des lieux.** Lire `CLAUDE.md`, ce fichier, `BACKLOG.md`, et le `git log`
   récent. Faire tourner la suite de tests pour partir d'une base saine et connue.
2. **Idéation croisée.** Consulter l'**architecte** et l'**avocat-utilisateur** :
   chacun propose les améliorations qui comptent, de son point de vue. Le **testeur**
   signale les zones fragiles ou mal couvertes.
3. **Contradiction.** Confronter les propositions : l'architecte challenge la valeur vs
   la complexité, l'avocat challenge l'utilité réelle, le testeur challenge la
   testabilité. On remet en cause — y compris des choix déjà faits dans le projet.
4. **Convergence.** Choisir **1 à 3 améliorations** pour ce cycle, en privilégiant
   valeur/effort et faible risque de régression. Noter la décision (et ce qu'on écarte,
   avec la raison) dans `BACKLOG.md`.
5. **Réalisation.** Implémenter sur une branche dédiée. Toute nouvelle logique dans
   `js/core.js` vient avec son test. Respecter les principes de `CLAUDE.md`.
6. **Vérification.** Le **testeur** fait tourner `npm run test:all` (ou ce qui est
   disponible) et donne un verdict VERT/ROUGE, preuve à l'appui. On ne continue pas
   tant que ce n'est pas vert.
7. **Relecture.** Le **relecteur** donne GO/NO-GO sur le diff. NO-GO → on corrige et on
   repasse par la vérification.
8. **Livraison.** Mettre à jour `BACKLOG.md` (fait / décidé / reporté) et ouvrir la
   Pull Request vers `main` avec un résumé clair : quoi, pourquoi, comment c'est testé.

## Règles qui ne plient jamais

- On ne fait **jamais** passer les tests en les désactivant ou en les édulcorant.
- On ne réécrit pas l'historique d'une branche qui n'est pas la nôtre.
- On reste **statique / vanilla / hors-ligne d'abord** (voir `CLAUDE.md`). Une idée qui
  exige un build ou un framework est refusée, avec l'argument.
- Aucun secret dans le dépôt. La sécurité des données passe par les RLS du schéma SQL.
- Chaque cycle laisse une **trace écrite** dans `BACKLOG.md` : on doit pouvoir relire
  l'historique des décisions, même celles d'un cycle autonome lancé sans personne.

## Comment lancer un cycle

- **À la main**, dans une session Claude Code :

  > Lance un cycle d'amélioration continue en suivant `docs/amelioration-continue.md`.

- **Automatiquement** : une tâche planifiée quotidienne démarre une session neuve qui
  exécute exactement cette boucle et ouvre une Pull Request. Son périmètre est
  **audacieux** (elle peut proposer et implémenter de nouvelles fonctionnalités), mais
  toujours sous les mêmes règles ci-dessus, et c'est **vous** qui relisez et fusionnez
  la PR. Rien n'arrive sur `main` sans votre fusion.
