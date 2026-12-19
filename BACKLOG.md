# Backlog vivant — Cardfolio

Mémoire partagée de l'équipe d'agents (voir `docs/amelioration-continue.md`).
Chaque cycle d'amélioration continue lit et met à jour ce fichier : ce qu'on fait,
ce qu'on décide, ce qu'on reporte et **pourquoi**. C'est l'historique des décisions,
y compris celles prises en autonomie quand personne n'était là.

## Comment s'en servir

- **Idées** : réservoir de pistes, non triées, de n'importe quel agent.
- **En cours** : ce que le cycle courant a choisi de faire.
- **Fait** : livré (avec le numéro de PR si connu).
- **Écarté / reporté** : ce qu'on a décidé de ne pas faire maintenant, avec la raison —
  pour ne pas re-proposer dix fois la même chose.

Format d'une ligne : `- [AGENT] intitulé — note courte (valeur/effort/risque)`.

---

## En cours

- [avocat-utilisateur] Saisie des doubles en un geste : après « + », le sélecteur d'état du
  nouvel exemplaire est prêt (« Comme le 1er » présélectionné) ; liste repliée en résumé
  quand tous les doubles sont identiques. Prévu juste après la passe du 2026-12-19.

## Idées

- [architecte] Extraire progressivement la logique métier encore dans `index.html`
  vers `js/core.js`, pour la rendre testable — par petits morceaux, un par cycle.
- [testeur] Renforcer la couverture des cas limites de fusion/synchro concurrente
  (horodatages égaux, suppression vs ajout sur deux appareils).
- [avocat-utilisateur] Passer en revue les états vides et les messages d'erreur du
  parcours mobile : sont-ils clairs pour un débutant ?
- [avocat-utilisateur] Audit d'accessibilité (contraste, cibles tactiles, textes
  alternatifs des cartes, navigation clavier).
- [relecteur] Vérifier que chaque fonction RPC/table utilisée par `cloud.js` est bien
  bornée par une politique RLS côté `supabase-setup.sql`.

## Fait

- [humain] Images des cartes : cache du service worker réparé (il restait vide), conservé
  entre les mises à jour, plafond 3000 ; bouton « Garder hors ligne » par extension ;
  petites vignettes en mode économie de données ; images de secours vérifiées (déjà à jour).
- [architecte] Passe du 2026-12-19 : une carte reçue en échange s'ajoute **avant** les
  exemplaires à l'échange (`keepCopy`) et n'est donc pas reproposée ; test de propriété sur
  les opérations d'exemplaires ; test de contrat « chaque `CardfolioCore.xxx` utilisé est
  exporté » ; commentaire de `setCopyCond` corrigé.
- [humain] PR #15 : état par exemplaire des doubles, celui du 1er par défaut.
- [humain] Calendrier des sorties France / Japon (`#calendrier`, `js/calendar.js`) : compte à
  rebours, frise à deux voies reliant chaque extension française à ses origines japonaises.
  Les dates sont des données statiques : penser à les mettre à jour à chaque annonce.
- [équipe] Mise en place du système multi-agents d'amélioration continue
  (`CLAUDE.md`, `.claude/agents/`, `docs/amelioration-continue.md`, ce backlog).

## Écarté / reporté

- [avocat-utilisateur] Mettre par défaut à l'échange les exemplaires au-delà du 1er —
  reporté (2026-12-19) : changerait le sens de données existantes (`t`) et rendrait publics
  des doubles sans action de l'utilisateur. À rediscuter sous forme de bouton explicite
  « Proposer tous mes doubles ».
- [architecte] Choisir explicitement quels exemplaires sont à l'échange (au lieu des « t
  derniers ») — reporté : `keepCopy` règle le cas réel (carte reçue) sans changer le schéma.
