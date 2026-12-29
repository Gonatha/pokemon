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

- [architecte + avocat-utilisateur] Passe du 2026-12-29 (10 h). Santé : main vert. Le « meilleur second » de 8 h :
  à l'accueil en ligne, « porygon z » (0 carte, 18 avec le tiret), « ho oh » (0 / 40), « type 0 » (0 / 7), « roue de
  fer » (0 / 6) ne devinaient pas le Pokémon, donc son nom officiel n'était pas demandé à TCGdex ; « m mime » devinait
  Mime Jr. (« m » pris pour Méga) au lieu de M. Mime (34 cartes) — mesures de l'avocat. L'architecte : le plus petit
  correctif (searchFold dans `pokemonHints` et `rankByText`, PAS dans `fold`, que `findIllustrators` utilise pour
  dédoublonner) ; l'avocat : aussi point et deux-points, et la saisie entière avant « Méga ». Retenu les deux :
  `nomFold`. Tests unitaire + 5 e2e (accueil, Explorer, illustrateur « jean paul »), rouges sur main. Relecteur GO,
  testeur VERT. Notés : pas de gras dans la complétion pour « porygon z » (`markMatch` garde les tirets) ; « jean
  paul » face à « Jean-Paul » et « Jean-Paul X » demande de choisir ; « porygon 2 », « mr mime », « hooh »,
  « farfetch'd » toujours sans résultat.

- [avocat-utilisateur + architecte] Passe du 2026-12-29 (8 h). Santé : main vert. Les deux agents ont choisi la suite
  de #213 : « Actualiser les prix » sur réseau lent (> 3 s), en panne ou limité reçoit les copies du service worker
  et annonçait « Prix à jour » (reproduit par l'architecte). Désaccord sur la détection : l'architecte, une marque
  `card.copie` remontée par `fetchPrice` ; l'avocat, « daté d'avant le départ » — couvre aussi le prix connu plus
  récent gardé (sans marque). Retenu l'avocat. `priceQueue` compte `anciens` (actualisation forcée) ; message « Prix
  non actualisés pour le moment : les derniers connus restent affichés. » / « N prix actualisé(s), M non : … ».
  9 tests e2e (4 rouges sur main, gardes vertes). Relecteur GO, testeur VERT. Notés : anglais injoignable sans aucun
  prix connu → `neuf` daté maintenant, compté actualisé (cas étroit) ; « Charger les prix » (non forcé) peut dire
  « Prix à jour » avec des copies de moins de 24 h (voulu). Écartés : « porygon z » / « ho oh » (meilleur second :
  `pokemonHints` avec `searchFold`), date impossible à l'import, `priceMode` non validé ; trade/cloud/print/calendar
  relus par l'architecte sans défaut sérieux (mineur : « Propositions » remonte en haut après un échange de fond).

- [architecte + avocat-utilisateur] Passe du 2026-12-29 (6 h). Santé : main vert. Évolution : la piste de
  l'architecte gardée à 4 h. En ligne, le service worker servait la fiche d'une carte (elle porte le prix) depuis sa
  copie et la page la datait de « maintenant » : un prix de la semaine passée passait pour frais 24 h et entrait dans
  l'historique ; et `api-${VERSION}` était vidé à chaque version (fiches perdues hors ligne). Désaccord : l'architecte
  proposait « réseau d'abord » pour les fiches ; l'avocat, que rouvrir une fiche reste instantané (l'écran de
  chargement remplace toute la fiche ; 3 s vides sur mauvais réseau) → copie de moins de 24 h servie directement, la
  fraîcheur que l'app applique déjà aux prix ; « Actualiser les prix » force le réseau. Retenu : les deux. `fiches-v1`
  (nom fixe, 2000), copie marquée `X-Cardfolio-Copie`, réseau d'abord au-delà de 24 h (copie si hors ligne, 5xx, 403,
  408, 429, 3 s de silence ; 404 passe ; JSON seulement ; âge ≥ 0) ; la page date le prix avec la copie et ne remplace
  pas un prix connu plus récent. Listes, extensions et recherches inchangées (cache de la page). Tests : bac à sable
  sw.test.js, e2e routes (prix-copie) et VRAI service worker dans Chromium (sw-fiche), rouges sur main. Relecteur GO
  (vérifié dans Chromium), testeur VERT. Notés : « Actualiser les prix » sur réseau lent reçoit la copie et annonce
  « Prix à jour » (compter les `copie` à part) ; fiches de `api-v1.23.1` perdues une dernière fois ; au-delà de 24 h,
  montrer tout de suite image, case et dernier prix daté puis actualiser (avocat — le vrai remède à l'écran vide).

- [avocat-utilisateur + architecte] Passe du 2026-12-29 (4 h). Santé : main vert. Désaccord : l'architecte proposait
  le service worker (API TCGdex en « réseau d'abord » dans un cache au nom fixe : en ligne, la réponse d'HIER est
  servie et `priceFromCard` la date de « maintenant » — prix périmé pris pour frais, inscrit dans l'historique ; et
  `api-${VERSION}` vidé à chaque version, ce qui efface les fiches gardées hors ligne). L'avocat : « dracaufeu ex »
  (comme on le dit) ne trouve pas « Dracaufeu-ex » (comme TCGdex l'écrit : 20 cartes manquées) et les « Dracaufeu »
  tout court passent devant. Retenu l'avocat d'abord : logique pure testée, risque faible ; le service worker touche
  le hors-ligne d'abord (NO-GO du 22/12 sur un cache au nom fixe) → prochaine passe, avec sa mesure de lenteur.
  `searchFold` : tiret = espace ; `nameVariants` : l'autre forme d'un suffixe ex/gx/v/vmax/vstar, en 2e position ;
  `rankCardsByName(..., tapes)` : la saisie avant le nom deviné, à rang égal. Tests unitaires + e2e (rouges sur main).
  Relecteur GO, testeur VERT. Notés : « porygon z » / « ho oh » ne trouvent toujours rien à l'accueil en ligne
  (`pokemonHints` plie avec `fold`, qui garde le tiret ; TCGdex répond [] à « porygon z ») ; « N’s Zoroark ex » ne
  demande pas « N's Zoroark-ex » (limite de 4 requêtes) ; une saisie « - » seule laisse tout passer dans les filtres.

- [architecte + avocat-utilisateur] Passe du 2026-12-29 (2 h). Santé : main vert, déploiement vert. Les deux agents ont
  trouvé seuls le même défaut, suite de la leçon « jour UTC » (#208) : un jour « AAAA-MM-JJ » passé à `new Date()` vaut
  minuit UTC et s'affichait la VEILLE à l'ouest de Greenwich (Québec, Antilles) — « sortie le 30 mars 2023 » pour
  l'extension sv01 (31), prix « mis à jour le 30/11 », « depuis le » et légende de la courbe d'un classeur, tableau de
  bord admin. Désaccord sur le remède : l'architecte, `timeZone: "UTC"` à chaque site (4 lignes) ; l'avocat, une
  fonction pure testée qui lit le jour à midi local. Retenu l'avocat : `timeZone: "UTC"` décalerait une date écrite
  « 2023/03/31 » (lue en local) et chaque nouveau site devrait y penser. `CardfolioCore.dateJour` (jour impossible →
  invalide, pas un voisin plausible — testeur). Tests unitaires (4 fuseaux) + e2e Montréal / Paris / Kiritimati + admin
  (rouges sur main). Relecteur GO, testeur VERT. Notés : infobulle de la courbe en jour brut « 2026-12-01 » ; bornes de
  période de l'admin (horodatages locaux) vs barres (jours UTC). Écartés : date impossible à l'import, `priceMode`
  invalide au démarrage (stockage trafiqué), Propositions à l'ancien mode (deux onglets).

- [architecte] Passe du 2026-12-29 (0 h), 2e évolution : le « Prix de référence » changé dans un autre onglet est relu
  ici (`relireModePrix`, écouteur `storage` et fin de `reloadFromStorage`). Avant, cet onglet gardait l'ancien mode,
  affichait les anciens prix et réécrivait l'historique de la valeur avec l'ancien mode. Ni écriture ni message ; la
  fiche ouverte suit, sauf pendant la saisie d'un prix perso. 5 tests e2e (rouges sur main, contrôles négatifs par
  garde). Relecteur GO, testeur VERT. Notés (relecteur) : double rendu après `localStorage.clear()` d'un autre onglet
  (résultat correct) ; `priceMode` non validé au démarrage ; onglet Propositions et fenêtres de valeur déjà ouvertes
  gardent l'ancien mode jusqu'au prochain rendu.

- [avocat-utilisateur + architecte] Passe du 2026-12-29 (0 h). Santé : main vert, déploiement vert. Désaccord :
  l'architecte voulait relire le « Prix de référence » changé dans un autre onglet (reproduit : l'autre onglet
  réécrit l'historique avec l'ancien mode) ; l'avocat, le nom du fichier de sauvegarde, daté du jour UTC (en France,
  entre minuit et 1 h/2 h, la sauvegarde porte la date de la veille → mauvais fichier choisi à la restauration). Les
  deux sont retenus, l'avocat d'abord (une ligne, parcours courant). `CardfolioCore.localDay()` pour le nom ; même
  correction pour le maximum de la date de naissance (`js/cloud.js today()`). Relecteur GO, testeur VERT (e2e en
  fuseaux émulés Paris / Montréal / Tokyo, rouges sur main). Limite notée : le serveur compare la date de naissance à
  SON jour (`current_date`) — né « aujourd'hui » au petit matin à l'est de Greenwich reste refusé par lui (théorique ;
  changer le SQL demande de le rejouer sur Supabase, pas pour si peu). Écartés : date impossible à l'import (fichier
  trafiqué), composeur d'échange ouvert, focus hors écran. À vérifier sur un vrai téléphone (avocat, supposé) :
  `.json` grisé à l'import sur Android (`accept="application/json"`), caméra figée après un passage par une autre app
  sur iPhone.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (22 h), 2e évolution : le « meilleur second choix » des deux
  agents. Un `scanTick` déjà en vol quand une recherche tapée ou une photo démarre puis échoue reprenait après la
  relance de la caméra (#203) et proposait la carte d'une image antérieure (carte déjà retirée du cadre). La lecture
  retient `scan.demande` au départ et s'abandonne si elle a changé (`caduque()` après chaque attente et dans le catch) ;
  la relance du `finally` est gardée (celle de `relireApresEchec` peut tomber pendant `busy` et s'éteindre — relecteur).
  5 tests e2e dans tests/e2e/scanner-reprise.test.js (contrôles négatifs : sans la garde 4 rouges, relance
  conditionnée 3 rouges). Relecteur GO, testeur VERT. Non couvert : photo RÉUSSIE pendant une lecture.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (22 h). Santé : main vert, déploiement vert. Évolution : les
  deux agents ont choisi seuls la même chose — l'historique de valeur d'un classeur ignorait le « Prix de référence » :
  passer de la moyenne 30 j au plus bas inscrivait une baisse « marché » inventée, reprise dans 7 j / 30 j / 1 an
  (reproduit). Désaccord : l'architecte ne corrigeait que « marché » (le total gardait le saut : « −12 € » avec
  « marché 0 · cartes 0 ») ; l'avocat : le total aussi, et ne pas réécrire le relevé de la veille (sinon un 2e relevé le
  même jour perd la correction). Retenu l'avocat. `B.record(..., mode)` note le mode ; relevé précédent d'un autre mode
  recoté à la volée, saut gardé à part (`rf`) et retiré du total de `evolution` ; mode et `rf` gardés à l'import ;
  mode dans la signature de `recordHist`. Tests unitaires + e2e (rouges sur main). Relecteur GO, testeur VERT.
  Limites notées : la courbe garde une marche et sa légende dit « le reste suit le marché » (retouche visible → accord
  propriétaire) ; relevés anciens sans mode : 1er changement encore compté en marché ; carte sans prix au moment du
  changement : `known()` reprend l'ancien mode (comme `recordValue`) ; jours importés d'un appareil réglé autrement
  raccordés sans `rf`. Écartés cette passe : (a) tick du scanner en vol — meilleur second choix ; (c) mode changé dans
  un autre onglet ; (d) date impossible (fichier trafiqué) ; (e) composeur ouvert ; (f) focus hors écran.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (20 h). Santé : déploiement Pages relancé (vert ; la panne
  d'artefacts de GitHub de 17-19 h est passée) — #202 en ligne. Évolution : le choix de l'avocat à 18 h. Dans le
  scanner simple, une recherche tapée ou une photo RATÉE (aucune carte, panne, hors ligne, photo illisible) laissait
  `scan.paused` vrai : la caméra ne lisait plus rien, sans le dire, jusqu'à fermer le scanner. `relireApresEchec(n)` :
  la lecture reprend, le message d'échec reste affiché ; pas si une recherche plus récente a démarré (`scan.demande`),
  si une carte est proposée, ni pendant « Prix en direct » ou le mode continu. tests/e2e/scanner-reprise.test.js
  (rouge sur main).
  Architecte, relecteur (NO-GO) et testeur (ROUGE) ont convergé : recherche ratée AVANT que la caméra soit prête →
  pause pour toujours (la garde `!scan.stream` sautait la reprise) ; une proposition précédente laissait la vidéo
  réduite (`has-res`) et le cadre vert. Corrigés, plus : nouvelle numérotation à l'ouverture du scanner (un résultat
  d'avant la fermeture ne s'affiche plus dans le suivant) ; photo illisible → message en français (était l'erreur
  anglaise du navigateur). Noté : un `scanTick` déjà en vol au moment de l'échec peut encore proposer une carte d'une
  image antérieure (fenêtre étroite).
  Fusionné : #203.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (18 h). Santé : deux déploiements Pages sur push en échec
  (« No artifacts named github-pages » une seconde après un téléversement réussi — délai du service d'artefacts de
  GitHub) ; relancé par `workflow_dispatch`, vert. La note du 28/12 16 h l'attribuait à une relance : corrigée (panne
  intermittente, même remède ; le workflow ne se change pas sans le propriétaire). Évolutions : l'architecte a
  reproduit que changer le « Prix de référence » laissait les classeurs (liste et classeur ouvert) aux anciens prix
  sous « Prix utilisé : le plus bas » → `BinderUI.refresh()` comme `collectionReplaced` (une ligne). L'avocat : dans
  le scanner simple, une recherche ou une photo ratée arrête la lecture caméra sans le dire → 2e évolution.
  Relecteur GO ; testeur ROUGE : la liste des classeurs défilée remontait en haut au changement de prix (`renderList`
  fait `scrollTo(0)`) → `refresh()` garde la position (vaut aussi pour la synchro). Notés (relecteur) : l'historique
  d'un classeur ignore le mode de prix (un changement de mode apparaît comme une variation « marché ») ;
  `pk.priceMode` changé dans un autre onglet n'est peut-être pas relu.
  Fusionné : #202.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (16 h). Santé d'abord : le déploiement de main après #194
  (autre session) avait échoué — artefact « github-pages » en double après une relance ; redéployé avec succès par
  un nouveau lancement (infra, pas de code). La CI « Bout en bout » de main a mis ~40 min (vert). Évolution : le
  miroir de #198 — une carte REÇUE, cochée ou scannée à la main avant la confirmation de l'autre, était ajoutée une
  2e fois (faux double : valeur gonflée, « Mes doubles »). Désaccord : l'avocat voulait sauter l'ajout quand la
  quantité a monté depuis l'accord ; l'architecte : JAMAIS sauter (une hausse peut venir d'un booster ou d'un achat —
  sauter effacerait une vraie carte, sans retour ; un exemplaire en trop se corrige par « − ») → seulement le
  signaler. Retenu l'architecte. `noteAccord` note aussi `recu` ; `accordUtile` retire les cartes qu'un autre échange
  m'a apportées depuis (leçon #198) ; `applyTrade` ajoute comme avant et met l'id dans `summary.enPlus` ; message
  « vérifie sa quantité ». Écarté : date impossible à l'import #189 (fichier trafiqué seulement).
  Relecteur GO (cartes nommées dans le message, fait). Testeur ROUGE : deux échanges appliqués dans le même passage
  → le message du 2e effaçait celui du 1er (avertissement jamais lu ; « déjà retirée » de #198 aussi) → un seul
  message par passage. Et deux échanges TERMINÉS ensemble s'annulaient la protection : `accordUtile` ne tient plus
  compte que des autres échanges déjà APPLIQUÉS par moi (ici ou ailleurs) — vaut aussi pour #198.
  Fusionné : #200.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (14 h, 2e évolution). Le choix de l'avocat : échange accepté,
  je remets la carte et la retire moi-même (« − ») en attendant la confirmation de l'autre (parfois des jours) ; quand
  il confirme, `applyTrade` la retirait une 2e fois — mon dernier exemplaire disparaissait, sous « 1 retirée ✓ », et
  la perte se synchronisait. `CardfolioCore.noteAccord` (pure, testée) : quantités des cartes à donner, notées par
  l'appareil dès qu'il voit l'échange « accepté » (« pk.tradeAccord ») ; `applyTrade(…, accord)` ne retire pas ce qui
  a déjà baissé depuis (et ôte la marque « à échanger » de l'exemplaire gardé), et le message le dit (« Vérifie sa
  quantité »). Limites : un appareil qui n'a jamais vu l'accord fait comme avant ; un autre exemplaire perdu ou vendu
  entre-temps laisse un exemplaire en trop (annoncé, bien moins grave qu'une carte effacée) ; le cas inverse (carte
  reçue ajoutée à la main puis encore par l'échange : doublon fantôme) n'est pas traité.
  Relecteur NO-GO et testeur ROUGE, séparément, sur le même cas : deux échanges acceptés donnant chacun un Pikachu —
  le retrait du 1er passait pour un « retrait à la main » au 2e (il restait 2 au lieu de 1) → `accordUtile` : une
  carte qu'un autre échange terminé depuis la note a donnée (ici ou sur un autre appareil, d'après `updated_at`, avec
  une marge) perd la protection. Testeur : la note était prise avant la synchro, sur une copie en retard → elle ne se
  prend plus qu'après une synchro réussie (dans `appliquerEchanges`). Relecteur : une note d'échange encore accepté
  n'est jamais purgée.
  Puis (relecteur, GO) : la comparaison heure de l'appareil / heure du serveur ratait sur un appareil en avance → la
  note retient la liste des échanges déjà appliqués à cet instant (`avant`), sans horloge ; l'heure ne sert plus
  qu'aux anciennes notes. Fusionné : #198.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (14 h). Chacun a relu le parcours d'échange (js/trade.js,
  `applyTrade`) et trouvé un défaut différent. L'architecte : un échange reçu recopiait dans MA collection les valeurs
  envoyées par l'autre — `img` quelconque (chargée ensuite par les vignettes : pistage d'IP, enregistrée et
  synchronisée ; `safeImg` ne protégeait que l'affichage), `set_id` « ../../x », et `card_id: "constructor"` créait
  `items.constructor`. L'avocat : une carte donnée déjà retirée à la main (« − » en attendant la confirmation de
  l'autre) est retirée une 2e fois à l'application — le dernier exemplaire disparaît. Retenu d'abord l'architecte
  (petit, sûr, testable en pur), l'avocat en 2e évolution. `CardfolioCore.imageSure` (une seule règle, reprise par
  trade.js) ; identifiants de carte sûrs (sans restreindre « exu-! ») ; `set_id` filtré ; textes bornés.
  Limite : les données déjà enregistrées ne sont pas nettoyées.
  Relecteur NO-GO : `cond` (état) était encore recopié brut (aucune borne côté SQL) → code connu sinon rien. Testeur
  ROUGE (e2e) : une proposition dont un `card_id` vaut « constructor », « __proto__ » ou « toString » faisait PLANTER
  la page des propositions (préexistant) — `fbImg` lisait `FB.p[id]` dans le prototype → `fbDe` (clés propres).
  Noté : une image TCGdex contenant « ! » ou « ? » (Zarbi) devient `null` dans la collection (règle d'affichage
  existante) ; `card_id` « ../../x-1 » donne encore `setId` « ../../x » via `idSet` (sans danger constaté).
  Fusionné : #197.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (12 h). D'accord tous deux : l'historique de valeur des
  CLASSEURS (`pk.binderHist`, courbes 7 j / 30 j / 1 an) n'était pas dans la sauvegarde — même cas que #189. Sans
  toucher index.html ? Non proprement (architecte) : un petit diff export/import, loin des hunks de #194 (autre
  session). `CardfolioBinder.exportHistory` / `importHistory` (purs, testés) : classeurs présents sur l'appareil
  seulement, jours de l'appareil jamais écrasés, jours du fichier antérieurs à aujourd'hui, `prev` repris seulement
  s'il manque, clés héritées écartées ; `record` lit par `hasOwn` (protège aussi l'existant). Leçon #189 appliquée
  d'emblée : pas d'écouteur `storage` (pas de boucle) — `recordHist` et la fenêtre des statistiques RELISENT
  `pk.binderHist`, sinon un onglet resté ouvert réécrivait l'ancien. Rien si la collection n'a pas pu s'écrire.
  « Se déconnecter partout » écarté pour l'instant : un bouton = design (accord du propriétaire) ; à vérifier d'abord
  si un changement de mot de passe révoque les autres sessions. Limite (architecte) : les relevés des classeurs ne
  gardent pas le mode de prix (fausse variation « marché » possible au premier relevé, comme un changement de mode).
  Pas de VERSION : index.html et js/ servis réseau d'abord, et #194 touche sw.js.
  Relecteur GO, testeur ROUGE : le filtre d'identifiants rejetait les Zarbi « exu-! » et « exu-? » (vraies cartes)
  — et celui de #189 aussi → admis (`!`, `?`, `%`). Aussi : dates impossibles (« 0000-99-99 ») écartées ; message
  « historique récupéré pour N classeurs ». Notés : classeur ouvert avant l'import dans la même séance → la ligne du
  jour garde `mk:0` jusqu'au rechargement ; l'import de #189 (core.js) accepte encore une date impossible ; jours de deux appareils aux collections différentes entremêlés → le détail
  « marché / cartes » ne s'additionne pas ; l'historique non récupéré (mémoire pleine) n'est pas dit.
  Fusionné : #195.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (10 h, 2e évolution). Le choix de l'architecte : impression des
  cartes manquantes préparée HORS LIGNE (fiches de remplacement), puis réseau revenu — retoucher « PDF » ou
  « Imprimer » sans fermer la fenêtre ressortait les fiches sans image (le rendu gardé `cache` les contenait) : papier
  et encre perdus. L'avocat la jugeait faible (fermer/rouvrir répare) mais sûre. `prepare()` ne reprend le rendu que
  s'il est complet ; sinon `renderAll(…, prev)` garde les cartes réussies et ne retente que celles sans image. Limite
  (architecte) : une carte vraiment introuvable est retentée à chaque clic. js/print.js seul (servi réseau d'abord :
  pas de VERSION — #188 touche sw.js). tests/e2e/impression.test.js (rouge sur main).
  Relecteur NO-GO : « ne redemande que lui » comptait les REQUÊTES — vert même sans la reprise (images déjà chargées
  servies par le cache mémoire) → compté par les rendus JPEG (`toBlob`) : 1 attendu, 3 sans la reprise. Testeur ROUGE
  (2) : le nouvel essai gardait « PDF prêt… » pendant le rendu ; fermée pendant un rendu puis rouverte, la fenêtre
  affichait la progression de l'ANCIEN rendu (préexistant) et pouvait voir ses boutons réactivés → une ouverture ne
  touche plus qu'à elle-même. Noté : l'aperçu préparé hors ligne reste une fiche jusqu'à la réouverture.
  Fusionné : #192.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (10 h). Désaccord : l'architecte proposait la réimpression
  qui réutilise des fiches sans image (js/print.js) ; l'avocat a trouvé plus grave HORS de la liste, en relisant les
  gestes de sortie : « Se déconnecter » appelait `supa.auth.signOut()` sans portée, donc GLOBALE — se déconnecter du
  téléphone déconnectait aussi l'ordinateur (ses ajouts ne partaient plus) — et, sans réseau, la session restait
  enregistrée alors que l'écran disait « Déconnecté » (appareil prêté : vie privée). Vérifié dans auth-js 2.121.0
  (chargé par `@supabase/supabase-js@2`) : en portée locale, la session est retirée AVANT la requête. Retenu
  l'avocat. Portée locale pour « Se déconnecter » ; « Effacer mes données en ligne » garde la portée globale (tous
  les appareils déconnectés, comme avant : aucun ne renverra les données). tests/cloud-deconnexion.test.js extrait
  l'adaptateur `supabaseApi` et l'appelle avec un faux client (le faux serveur e2e ne voit pas la portée) — rouge sur
  main. Pas de VERSION : `/js/` est servi réseau d'abord (et #188, d'une autre session, touche sw.js). Suivant :
  la réimpression (architecte), puis `pk.binderHist` dans la sauvegarde (après #188, qui touche index.html et core.js).
  Relecteur GO (repli ajouté : « partout » refusé faute de réseau → au moins cet appareil), testeur VERT (e2e des
  deux boutons « Se déconnecter » et de l'effacement : tests/e2e/deconnexion.test.js). Noté (relecteur) : plus de
  « se déconnecter partout » explicite (appareil volé) — à proposer ; vérifier si un changement de mot de passe
  révoque les autres sessions. La garantie « sans réseau » dépend de la version d'auth-js servie (`@2` non figé).
  Fusionné : #191.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (8 h, 2e évolution). Le choix de l'avocat : l'historique de la
  valeur (`pk.valueHist`, courbe « Évolution ») n'était pas dans la sauvegarde exportée — exporter, changer de
  téléphone, importer : cartes, classeurs et photos revenaient, pas la courbe (« L'historique commence aujourd'hui »).
  L'architecte : l'ajouter à l'EXPORT seulement (pas de synchro : ce serait un changement de schéma ; « local
  seulement » reste le choix pour la synchro). `CardfolioCore.importHistory` (pure, testée) : fichier non fiable
  (dates, montants, cartes filtrés ; jours futurs écartés ; 365 jours au plus) ; jours de l'appareil jamais écrasés ;
  un point de comparaison (`ref`) repris seulement si l'appareil n'en a pas, et d'un jour passé ; posé AVANT
  `collectionReplaced` (qui enregistre le jour). L'import le dit (« historique de la valeur récupéré (N jours) »).
  Limites : les sauvegardes déjà faites ne le contiennent pas ; changer d'appareil par la seule connexion au compte le
  perd encore ; `pk.binderHist` (historique des classeurs) est dans le même cas — noté.
  Relecteur NO-GO ×2, testeur ROUGE (4 défauts) avant GO : un identifiant de carte « constructor » dans un fichier
  trafiqué faisait PLANTER l'app à chaque démarrage (`valueChange` lisait une fonction héritée) → clés propres, lectures
  par `hasOwn` ; le jour même du fichier était annoncé « récupéré » (app.test.js rouge) ; un `ref` d'un autre mode de
  prix donnait de fausses « baisses » → même mode seulement ; un autre onglet réécrivait l'ancien historique → relu ;
  puis cette relecture via `reloadFromStorage` faisait se relancer deux onglets sans fin (7 écritures en 4 s) →
  `relireHistorique()` à part, sans redessin ni écriture. Noté : une fenêtre « Évolution » ouverte dans l'autre onglet
  garde son ancien contenu jusqu'à sa réouverture.
  Fusionné : #189.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (8 h). Désaccord : l'avocat choisissait l'historique de valeur
  (`pk.valueHist`) absent de la sauvegarde (courbe perdue au changement de téléphone) ; l'architecte « Supprimer le
  classeur », qui détruisait ses photos (locales, non synchronisées) alors que la question disait seulement « Tes
  cartes restent dans ta collection ». Retenu d'abord l'architecte : une DESTRUCTION par un geste, avec un accord
  incomplet, passe avant une perte au changement d'appareil (aucun geste ne détruit l'historique) ; l'historique est
  la 2e évolution. `B.questionSuppression` (pure, testée) : compte les photos affichées (celles qu'un export garderait,
  via `exportPhotos`) et le dit (« Ses 3 photos seront effacées de cet appareil. Pour les garder : Annuler, puis
  exporte d'abord ta sauvegarde. ») ; sans photo, le texte d'avant à l'identique. Limite (architecte) : une photo
  présente seulement sur un autre appareil n'est pas annoncée (« effacée de cet appareil » serait faux).
  Testeur VERT (tests ajoutés : singulier, JSON, masquées, b1/b10, suppression acceptée, stockage illisible),
  relecteur GO. Notés : les photos masquées par une couleur sont effacées sans être comptées (déjà ni affichées ni
  exportées) ; un classeur supprimé sur un autre appareil laisse ses photos orphelines ici.
  Fusionné : #187.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (6 h). Tous deux : la suite de #182 — une palette (même en
  portée « Couverture », celle par défaut) ou une couleur « Tout le classeur »/« Page N » MASQUAIT sans question les
  photos de fond et de page (marque « img » remplacée : plus affichées, aucun geste pour les rappeler, sorties des
  sauvegardes → perdues au changement d'appareil). `B.photosMasquees` / `photosMasqueesTexte` (purs, testés) ; une
  couleur demande d'abord, refus → rien. Désaccords : l'avocat voulait se fier aux photos présentes sur l'appareil,
  l'architecte à l'ÉTAT (synchronisé : la photo peut être sur l'autre appareil) → l'état. Palette : l'architecte
  proposait deux questions (couverture, puis dessous), l'avocat une seule avec deux choix clairs → une seule :
  « Annuler : tes photos restent, seules les couleurs changent » (fond et pages en photo gardent leur place, la
  couverture prend la palette). Le test #182 de la palette refusée attendait `bg: pal.bg` (le fond photo masqué) :
  précisé — `bg` reste « img », `pageBg[0]` aussi. Notés (avocat) : réimprimer après une préparation hors ligne
  réutilise des fiches sans image (js/print.js) ; l'historique de valeur `pk.valueHist` n'est ni exporté ni
  synchronisé. (Architecte) « Supprimer le classeur » détruit ses photos sans le dire.
  Relecteur GO. Testeur VERT sur le changement, et un défaut voisin PRÉEXISTANT montré par un test : « Annuler »
  (`popUndo`) remettait le `pageBg` de l'instantané → une photo de page posée depuis (sans instantané) était masquée
  sans question. Corrigé ici : les marques « img » suivent le classeur actuel, les couleurs de page reviennent comme
  avant (test pur + e2e, rouges sans le correctif). Textes : « ta photo reste » (couverture seule) ; plus de « elle
  reste sur cet appareil » (faux pour une photo synchronisée sans copie locale). Notés : une photo sur une page hors
  capacité (après moins de feuilles) est encore annoncée (« page 8 » d'un classeur de 2 pages).
  Fusionné : #185 (dernière remarque du relecteur prise : photo de l'instantané couverte depuis d'une couleur).

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (4 h, 2e évolution). La « PROCHAINE » de l'architecte, en une
  ligne : recherche de l'accueil, rien trouvé en ligne mais mes cartes trouvées sur l'appareil — le titre disait
  « Le service ne répond pas » même quand c'était le RÉSEAU (français coupé, anglais qui répond vide). L'avocat la
  classait faible (« une formulation, sans perte ») ; retenue parce qu'elle est sûre et qu'un faux diagnostic fait
  attendre un service qui n'est pas en cause. Le titre suit désormais la même règle que `causeRecherche` : statut
  d'erreur → « Le service ne répond pas » ; sans réponse → « Le réseau ne répond pas » (« Hors ligne » si le
  navigateur le sait). tests/e2e/accueil-hors-ligne.test.js (rouge sur main).
  Fusionné : #183 (testeur VERT avec 4 tests de plus, relecteur GO).

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (4 h). Le candidat « une palette ne retire pas la photo de
  couverture » RETOURNÉ par les deux : l'envers était plus grave — toucher une pastille de couleur (portée
  « Couverture » par défaut) effaçait la photo de couverture sans question ni « Annuler » (non synchronisée : perdue).
  Retenu : avec une photo de couverture, une couleur ou une palette DEMANDE d'abord (confirmation native, classée
  garde-fou par l'architecte, pas design). Désaccord sur la palette refusée : l'architecte voulait « rien ne change »,
  l'avocat « la photo reste, les couleurs intérieures s'appliquent » (le comportement d'aujourd'hui) — retenu l'avocat
  (rien ne se dégrade). L'avocat s'est opposé à appliquer le candidat tel quel (une 2e perte silencieuse).
  tests/e2e/classeur-image.test.js (3 tests, rouges sur main). Prochain, en une ligne (architecte) : « Le service ne
  répond pas » pour une coupure réseau partielle.
  Relecteur NO-GO (tests) : la 1re pastille EST la couleur par défaut — « couleur inchangée » passait pour rien ; le
  test palette ne lisait pas les couleurs → 2e pastille, couleurs vérifiées. Testeur : couleur personnalisée refusée,
  le sélecteur gardait la valeur refusée (rechoisir la même ne redemandait rien) → il revient à la précédente.
  Message propre à la palette (« Annuler : la photo reste, le reste de la palette s'applique »). Noté,
  préexistant : une palette ou une couleur de fond/page masque sans question les photos de fond et de page (gardées
  sur l'appareil, mais plus exportées).
  Fusionné : #182.

- [avocat-utilisateur + architecte] Passe du 2026-12-28 (2 h). Le choix de l'avocat reporté depuis 0 h, confirmé par
  les deux : une carte cochée HORS LIGNE depuis une proposition ou la page d'un partenaire (ni chargée ni connue)
  n'avait pas de fiche → absente de la recherche hors ligne, identifiant dans « Mes doubles ». `ficheProvisoire`
  (js/core.js, testée) : le nom de la liste, le numéro, l'extension connue ; jamais l'identifiant pris pour un nom.
  Désaccord : l'avocat voulait l'extension (`setId`) ; l'architecte non — sans `setId`, `ficheIncomplete` la fait
  réécrire à l'ouverture de l'extension (image comprise), avec `setId` et sans image elle restait à vie. Retenu :
  sans `setId`. Risque créé par le correctif (architecte) : une fiche provisoire plus récente écrasait à la synchro
  une fiche complète d'un autre appareil → `mergeCollections` garde la fiche complète. Aussi : une carte seule dans un
  classeur garde le nom que le classeur connaît. tests/core.test.js + tests/e2e/fiche-provisoire.test.js (rouge sur
  main).
  Relecteur NO-GO puis GO, testeur ROUGE puis vert (même défaut, trouvé séparément) : le classeur passait son libellé
  de repli « Carte n° 003 » comme nom, et la fiche provisoire l'enregistrait → `nomConnu` (seulement fiche ou
  extension apprise). Aussi : extension inconnue → pas de nom (plus « sv01 ») ; marque `prov` pour que la vraie fiche
  la remplace toujours, même anglaise pendant une panne.
  Fusionné : #180.

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (0 h, 2e évolution). Défaut préexistant trouvé par le
  testeur et le relecteur de #176 : déplacer une page (« Voir les pages », mode « Modifier ») déplaçait cartes et
  `pageBg` mais pas la photo `pk.binderImg.<id>.p<n>` — restée au vieux numéro, affichée par une autre page, détruite
  par un retrait ou une nouvelle photo à ce numéro. L'avocat l'a préférée à la fiche hors ligne (contenu personnel
  perdu contre un nom réparé à la prochaine ouverture) et a exigé qu'« Annuler » ramène la photo ; l'architecte : un
  seul ordre (`pageOrder`) pour cartes, couleurs et photos, couleurs des faces au-delà gardées (avant : effacées),
  échange testable sous Node avec stockage injecté, photos d'abord et rien d'enregistré si l'appareil refuse.
  `B.pageOrder`, `B.movePageBg`, `B.movePhotos` ; « Annuler » refait le chemin inverse (`_pages` dans l'instantané).
  Écarté (architecte) : `resize`, `setSheets`, `setDuplex`, `shrinkToFit` ne permutent rien (la photo reste à son
  numéro). Limite notée : sur un AUTRE appareil (cartes et `pageBg` synchronisés, photos locales), les photos restent
  aux anciens numéros après un déplacement fait ailleurs.
  Fusionné : #178 (testeur VERT avec 4 tests de plus ; relecteur GO, sa remarque prise : « Annuler » inverse les
  couleurs à partir de l'état actuel, une photo posée depuis reste affichée).

- [architecte + avocat-utilisateur] Passe du 2026-12-28 (0 h). L'avocat proposait la carte cochée hors ligne sans
  sa fiche (`ownedMeta`) ; l'architecte a trouvé plus grave en relisant les classeurs : « Retirer l'image » effaçait
  couverture, fond ET photo de la page quelle que soit la portée choisie (« Couverture / Tout le classeur / Page N »).
  Perte définitive : les photos ne sont pas synchronisées. Retenu (perte de données d'abord) : `B.removeImage(b,
  scope, face)` (pur, testé) rend la seule partie visée ; rien à retirer → c'est dit, rien d'autre n'est effacé.
  tests/binder.test.js + tests/e2e/classeur-image.test.js (rouges sur main). Reporté à l'évolution suivante : la
  fiche minimale hors ligne depuis `ficheNoms` (avocat).
  Testeur VERT, relecteur GO ; ses remarques prises : une page marquée « image » dont la photo est restée sur
  l'autre appareil revient au fond du classeur (comme avant), message « Pas d'image… » affiché 4 s. Trouvé par les
  deux, PRÉEXISTANT et de la même famille : déplacer une page déplace `pageBg` et les cartes mais PAS la photo
  `pk.binderImg.<id>.p<n>` — elle reste au vieux numéro, où un retrait ou une nouvelle photo la détruit. Prochaine
  évolution. Aussi : une palette ne retire pas la photo de couverture (une couleur, si).
  Fusionné : #176.

- [avocat-utilisateur + architecte] Passe du 2026-12-27 (22 h). Tous deux ont choisi la page d'un collectionneur
  (`#p/`, `#u/`) figée depuis son ouverture : en face à face, Pikachu acheté et coché depuis sa fiche restait dans
  « Ses doubles qui te manquent » et « Proposer un échange » pouvait le présélectionner ; un double ajouté ne pouvait
  pas être donné (bouton grisé jusqu'à quitter la page). Désaccord : l'architecte ne voulait recalculer que le
  compositeur (petit, sûr) ; l'avocat : « la page continue de mentir » (compteurs, listes, « tu l'as »). Retenu : les
  deux. `Trade.majPartenaire()` (appelé par `majEchanges` sur `#p/`/`#u/`) redessine la page EN PLACE avec les
  listes du partenaire déjà reçues (aucune requête), après la fermeture de la fiche si elle est ouverte ; position,
  volets dépliés et focus rendus (même carte dans la même liste, sinon la voisine au même rang). Le bouton recalcule
  aussi ses listes au toucher. tests/e2e/partenaire-frais.test.js (2 tests, rouges sans l'appel). Écarté pour
  l'instant : focus hors écran en fin de liste de « Ce qu'il me manque », retraits multiples, `ownedMeta` hors ligne.
  Fusionné : #173. Relecteur NO-GO puis GO, testeur ROUGE puis vert (focus par rang de liste, focus hors carte,
  redessin sous le compositeur). Limite : le compositeur déjà OUVERT ne suit pas un changement (il est recalculé à
  la réouverture).

- [architecte + avocat-utilisateur] Passe du 2026-12-27 (20 h). La PROCHAINE de l'architecte (plan validé aux
  passes de 14 h et 16 h) : après un « Déplacer vers un autre classeur » ou le scan d'une page rangé dans un classeur
  existant, ce classeur s'ouvrait à sa page retenue (souvent la 1re), loin des cartes ajoutées. `ouvrirSur(b, at)`
  (js/binder.js) retient la page des cartes ajoutées et la pose si le classeur est affiché ; appelé par « Déplacer »,
  `importPage` (le contrat de js/multiscan.js, inchangé) et les 3 ajouts existants (extension, « Les ranger »,
  « Ajouter une extension »). Un nouveau classeur commence déjà page 1. tests/e2e/classeur-page.test.js (2 tests de
  plus ; le scan passe par `BinderUI.importPage`, sans toucher tests/e2e/multiscan.test.js) — rouges sans leur appel.
  Testeur VERT avec réserve : « Déplacer » puis « Annuler » laissait la cible sur une page vidée → la page d'avant
  est gardée dans `_renvoi` et rendue à l'annulation. Relecteur GO : un scan dont les 1res cases sont vides ouvre sur
  la 1re CARTE, pas sur une page vide. Tests précisés (cartes absentes de la cible, page exacte attendue).

- [architecte + avocat-utilisateur] Passe du 2026-12-27 (18 h). Leur PROCHAINE (validée à la passe de 16 h) :
  « Ce qu'il me manque » se redessinait entièrement à chaque carte cochée depuis sa fiche (ou dans un autre onglet,
  par une synchro) : « Recherche… », retour en haut, extensions repliées, focus perdu — à chaque carte achetée en
  boutique. Désormais `Trade.majManque()` (appelé par `majEchanges`) : fiche ouverte → rien sous elle (ses flèches
  restent justes), à sa fermeture un redessin EN PLACE (`renderWantsTab({ doux })` : pas de chargement, position et
  extensions dépliées/repliées rendues par `data-exclude`, focus sur la même carte ou la voisine au même rang, sinon
  « Copier la liste ») ; compteurs, priorités et « Copier la liste » à jour. Écran « Partenaires » inchangé (redessin).
  Relecteur NO-GO (2, reproduits) : l'écouteur de fermeture redessinait la liste PAR-DESSUS la page atteinte par
  « retour » (`view`/`Trade.tab` inchangés) → il revérifie l'adresse ; focus et dépliés capturés avant le chargement,
  rendus périmés → lus après l'attente. Aussi : la voisine ne se cherche que parmi les cartes visibles (pas dans une
  extension repliée). Testeur : une fiche ouverte PENDANT un redessin lent (extension à charger) → page redessinée
  sous elle, focus perdu → le redessin attend sa fermeture ; tests « chargement lent » (focus déplacé pendant
  l'attente, fiche ouverte pendant l'attente). Mineurs notés : dernière carte d'une extension, autres repliées → focus
  sur « Copier la liste » hors écran (le titre du groupe voisin serait mieux) ; plusieurs cartes retirées d'un coup →
  « même rang » saute des voisines. tests/e2e/manque-sur-place.test.js + manque-lent.test.js (rouges sur main ;
  chaque correctif retiré seul rougit).

- [avocat-utilisateur + architecte] Passe du 2026-12-27 (16 h). Plus grave que noté : sur la page d'un partenaire
  (`#p/`), « Je l'ai » depuis la fiche (et « + »/« − ») remplaçait la page par la liste « Partenaires d'échange »,
  l'adresse restant `#p/…` — l'échange en cours perdu (mesuré par l'avocat). Cause : tout changement de la collection
  sur une page d'échange appelait `renderTrades()`, qui redessine l'ONGLET. Désormais `majEchanges()` : page d'un
  collectionneur (`#p/`, `#u/`) → rien ; Propositions chargées → seul le compteur « Mes doubles » (aussi après une
  synchro, un autre onglet, le prix de référence, un scan) ; ailleurs comme avant. Le démarrage (`fbReady`) et les
  gestes de navigation gardent `renderTrades()`. Relecteur NO-GO (reproduit) : un échange appliqué en arrière-plan
  (`appliquerIci`, l'autre a confirmé) restait « Acceptée — à faire » avec « Annuler » — le redessin venait de
  `collectionReplaced` → `appliquerIci` redessine lui-même les Propositions. Aussi : `fbReady` redessine la page d'un
  collectionneur ni remplacée ni redessinée (avant : liste des partenaires à sa place, réseau lent) ; le compteur
  « Mes doubles » suit aussi sur `#p/`. Limites : sur `#p/`, « tu l'as »
  et le compositeur (`m.iGet`/`m.iGive`) restent ceux de l'ouverture (« Proposer un échange » peut proposer une carte
  qu'on vient de cocher) → à recalculer à l'ouverture du compositeur. Découpé :
  « Ce qu'il me manque » (redessin en douceur) → PROCHAINE. tests/e2e/echanges-sur-place.test.js (#p/ et Propositions
  rouges sur main, #u/ en garde ; chaque branche retirée seule rougit).

- [avocat-utilisateur vs architecte] Passe du 2026-12-27 (14 h). L'avocat : dans une proposition d'échange, les
  cartes font 58 px, le nom est coupé, et toucher ne faisait rien — impossible de vérifier une carte avant
  « ✓ Accepter » / « Refuser ». Désormais chaque vignette (`minis`, js/trade.js) ouvre la fiche en grand (toucher,
  Entrée, Espace), la suite reste dans le côté touché (« Tu donnes » / « Tu reçois »), le focus revient sur la
  dernière vue ; nom accessible « Voir Carapuce en grand, Excellent, 4,80 € » ; hors ligne, la fiche porte le nom
  de la proposition (`ficheNoms`), pas l'identifiant. Aucun changement d'apparence (attributs seulement). L'architecte :
  scan de page / « Déplacer » n'ouvrant pas la cible sur les cartes (`ouvrirSur`) → PROCHAINE (son test passe par
  tests/e2e/multiscan.test.js, zone d'une autre session : à coordonner). Relecteur GO ; testeur ROUGE (reproduit) :
  cocher/décocher depuis la fiche d'une proposition redessinait toute la page (historique replié, retour en haut,
  focus perdu) → sur l'onglet Propositions, plus de redessin, seul le compteur « Mes doubles » suit. Notés :
  carte cochée HORS LIGNE depuis une proposition (ou la liste d'un partenaire) → possédée sans `ownedMeta` (jamais
  le nom du partenaire recopié) ; pas de `cursor:pointer` sur les vignettes (style : accord du propriétaire) ;
  image de la vignette absente de la fiche hors ligne. tests/e2e/proposition-fiche.test.js (rouge sur main ;
  chaque correctif retiré seul rougit).

- [architecte + avocat-utilisateur] Passe du 2026-12-27 (12 h). La PROCHAINE de l'architecte, l'avocat d'accord
  (perte définitive, et l'export se présente comme le filet de sécurité) : les photos de classeur (couverture, fond,
  pages) ne suivaient pas la sauvegarde — un changement de téléphone les perdait (jamais synchronisées).
  `CardfolioBinder.exportPhotos` (images encodées seulement, classeurs présents, sans orphelines) et
  `photosARecuperer` (jamais d'écrasement d'une photo locale ; couverture seulement si la couleur est encore celle
  du fichier, fond et page seulement si le classeur dit encore « img » ; classeur déjà là par la synchro : ses
  photos reviennent). Import : écrites APRÈS la collection, par `safeSet` sans `LS.set` (clé locale, ni tampon ni
  synchro). Libellés de l'avocat : « Sauvegarde exportée, avec 3 photos de classeur », « 3 photos de classeur
  récupérées », « 2 photos de classeur non récupérées : mémoire de l'appareil pleine » ; « Gardée sur cet appareil
  et dans tes sauvegardes exportées. ». Limite : une photo retirée par « Retirer l'image » sans changer la couleur
  revient à l'import (rien ne mémorise ce retrait). Relecteur GO + testeur VERT, puis : une photo remplacée par une
  couleur (fond, page) ne part plus dans le fichier ; plafond de 1,5 Mo par image (fichier fabriqué) ; jamais « Rien
  de nouveau » quand des photos n'ont pas pu revenir ; photos sautées si la collection n'a pas pu s'écrire (non
  testé en e2e). tests/binder.test.js + tests/e2e/sauvegarde-photos.test.js (les tests d'import et d'export sont
  rouges sur main ; le test de garde y passe ; chaque règle retirée seule rougit).

- [avocat-utilisateur vs architecte] Passe du 2026-12-27 (10 h). L'avocat : un classeur se rouvrait TOUJOURS en
  page 1 (depuis « Classeurs » ou après un rechargement) — onze « › » pour revenir en page 12. Désormais la page de
  chaque classeur est retenue sur l'appareil (`pk.binderFace`, ni synchro ni export ni tampon), bornée au rendu
  (feuilles retirées ailleurs → dernière page), oubliée à la suppression. Les ajouts (extension, cartes à ranger,
  « Ajouter une extension ») la fixent sur les cartes ajoutées — défaut préexistant découvert par le test : le
  classeur ouvert après un ajout depuis une extension retombait en page 1, loin des cartes ajoutées. Le classeur
  partagé (`#voir-`) n'est pas concerné. L'architecte : photos de classeur dans la sauvegarde → PROCHAINE.
  Relecteur GO : marque-page écrit directement (jamais de purge des caches hors ligne quand la mémoire est pleine).
  Testeur VERT, réserve levée : test « cartes à ranger » ajouté. Restent (préexistant, noté) : le scan d'une page
  rangée dans un classeur existant (`importPage`) et « Déplacer vers un autre classeur » n'ouvrent pas la cible sur
  les cartes ajoutées. tests/e2e/classeur-page.test.js (rouge sur main ; chaque chemin couvert rougit sans son
  correctif).
- [avocat-utilisateur + architecte] Passe du 2026-12-27 (8 h). La PROCHAINE de l'avocat : la touche « Rechercher »
  du clavier d'un téléphone ne faisait rien dans les champs qui filtrent à la frappe (`#q`, `#homeQ`, `#setSearch`,
  `#bwPickQ`, `#bwSetQ`) : le clavier restait et cachait la grille. L'avocat : Entrée range le clavier et RIEN
  d'autre (ouvrir le 1er résultat surprendrait, surtout dans l'assistant de classeur). L'architecte : aucun rôle
  d'Entrée dans ces champs (ni formulaire ni écouteur) ; `enterkeyhint="search"` sert de marqueur ; un écouteur
  délégué → `blur()`, seulement au doigt (`pointer: coarse`), jamais pendant une composition (IME). Écarté : modifier
  `tests/e2e/helpers.js` (harnais, accord du propriétaire) → le tactile est émulé dans le test (CDP). Limite : une
  tablette tactile avec clavier physique perd aussi le focus. Testeur ROUGE : sur l'accueil, « Rechercher » touché
  avant l'arrivée des cartes → le champ n'avait plus le focus, ne remontait plus, les cartes naissaient hors de vue
  (tablette) → `homeRange` : le rendu de CE texte remonte le champ une fois, posé seulement si ce rendu est attendu
  (`homeAttente` ; sinon un changement de langue faisait sauter la page plus tard — relecteur, testeur). Relecteur : un champ de formulaire
  marqué serait annulé par `blur()` → `e.target.form` exclu. DESIGN : l'attribut sur `#setSearch` (HTML statique)
  déclenche « Accord design » → PR laissée ouverte pour le propriétaire (seule la touche du clavier change).
  tests/e2e/recherche-clavier.test.js (rouge sur main ; chaque garde retirée seule rougit).

- [architecte + avocat-utilisateur] Passe du 2026-12-27 (6 h). La PROCHAINE de l'architecte, l'avocat d'accord pour
  la faire d'abord (donnée fausse synchronisée et publiée, permanente) : une carte cochée pendant une panne de la
  base française gardait nom et extension ANGLAIS dans `ownedMeta` pour toujours. `CardfolioCore.ficheDe(c, set,
  lang, ancienne)` marque `en:true` une fiche en anglais faute de français ; une fiche française déjà connue (mise
  de côté, ouverte) n'est jamais remplacée par l'anglais ; `ficheIncomplete(m, c, lang)` la fait réécrire dès que la
  carte est connue en français (une seule fois ; un seul tampon `@id`). Chemins : grille (`setOwned`), « Tout
  cocher », Explorer, fiche hors extension (`getCard` : repli /en marqué), scanner (`markScanned`). Limites :
  fiches anglaises déjà enregistrées (sans marque) non réparables ; cartes reçues par échange (nom du partenaire).
  Testeur ROUGE (relecteur : même point) : liste des séries chargée pendant la panne → nom d'EXTENSION anglais
  sur une carte française, la réparation retirait la marque → figé pour toujours. Corrigé : l'extension anglaise
  (`set.en`, Explorer et scanner la transmettent) marque aussi, et `ficheIncomplete(m, c, lang, set)` attend que
  la carte ET l'extension soient françaises.
  L'avocat : sa proposition (touche « Rechercher » du clavier) → PROCHAINE. tests/core.test.js +
  tests/e2e/fiche-anglaise.test.js (un e2e par chemin, chacun rouge sans son correctif ; rouges sur main).

- [avocat-utilisateur vs architecte] Passe du 2026-12-27 (4 h). L'avocat : en boutique sans réseau, chercher
  « Dracaufeu » sur l'accueil disait « Cartes : il faut une connexion pour les chercher » alors que mes cartes sont
  sur le téléphone. Désormais, hors ligne ou service en panne et rien trouvé : mes cartes possédées qui
  correspondent (`CardfolioCore.cartesPossedees` + `rankCardsByName`, accents ignorés), titre « Hors ligne : tes
  cartes qui correspondent N » (ou « Le service ne répond pas : … ») ; le toucher ouvre la fiche sur place (l'extension
  ne s'ouvrirait peut-être pas hors ligne). Aucune correspondance : message inchangé, jamais « tu ne l'as pas ».
  L'architecte : sa PROCHAINE (nom anglais gardé dans `ownedMeta` pendant une panne du français) reste PROCHAINE,
  plan revalidé (ne touche ni multiscan ni live ; un e2e par chemin : grille, « Tout cocher », Explorer, fiche hors
  extension, scanner). Retenu l'avocat (usage courant, lecture seule, petite PR). Relecteur NO-GO (2, reproduits) :
  décocher puis recocher hors ligne effaçait le nom (`retireCard` retire la fiche ; carte non chargée → rien ne la
  réécrivait) → `openCard` reprend la fiche connue à l'ouverture ; et la liste « tes cartes » mentait après le geste
  inverse ou une synchro → `rafraichirRepliAccueil` (fermeture de la fiche, `collectionReplaced`), focus gardé.
  Testeur VERT, cas limites aussi corrigés : fiche gardée tant que la même carte reste ouverte (`ficheConnue` :
  décocher, redessin hors ligne, recocher) ; liste vidée qui revient si la carte est recochée ailleurs ; focus sur le
  titre du bloc (pas le champ : clavier du téléphone) ; rien réécrit sous la fiche ouverte (sa fermeture recalcule).
  Détail noté : titre « Le service ne répond pas » aussi quand la panne notée est réseau sans statut (rare).
  tests/core.test.js + tests/e2e/accueil-hors-ligne.test.js (rouges sur main ; chaque correctif retiré seul rougit).

- [architecte] Passe du 2026-12-27 (2 h), 2e évolution (la PROCHAINE notée juste au-dessous) : la fiche ouverte
  suit désormais le prix perso et la priorité changés par une synchro, un autre onglet ou un import.
  `CardfolioCore.ficheChangee(prev, next, id)` → `{ fiche, prix, prio }` ; `custom`/`wantPrefs` ajoutés aux `prev`
  des 3 appelants de `collectionReplaced` (import, autre onglet, `applyLocal`). Priorité seule : étoile mise à
  jour sur place ; prix perso : fiche redessinée, SAUF pendant une saisie dans `#myPrice` (l'avocat : la saisie
  perdue serait pire) — « en saisie » = un prix TAPÉ, pas le champ seulement touché (relecteur). Testeur : le
  redessin perdait la place (défilement à 0, focus sur BODY → flèches du clavier muettes) → `openCard(id, {garder})`
  remet défilement et focus. Testeur aussi : les e2e « autre onglet » restaient verts sans le correctif de la
  synchro cloud et de l'import → un e2e par chemin. tests/core.test.js + tests/e2e/fiche-synchro.test.js
  (rouges sur main ; chaque correctif retiré seul fait rougir son test).

- [avocat-utilisateur vs architecte] Passe du 2026-12-27 (2 h). L'avocat : au scanner, « ＋ Ajouter un exemplaire »
  d'une carte déjà là disait « Pikachu ajoutée à ta collection ✓ », comme une carte neuve → on doute, on rescanne,
  un exemplaire de trop. Désormais « Pikachu : exemplaire ajouté, tu en as 2 ✓ » (carte neuve : inchangé).
  L'architecte : la fiche ouverte n'est pas redessinée après une synchro du prix perso ou de la priorité (l'étoile
  peut faire l'inverse) → PROCHAINE, plan : `ficheChangee(prev, next, id)` pure dans core.js, `custom`/`wantPrefs`
  ajoutés aux `prev` des 3 appelants de `collectionReplaced`, étoile mise à jour sur place, jamais de redessin
  pendant une saisie dans `#myPrice`. Retenu l'avocat (geste fréquent après chaque booster, sans risque).
  Écartés : import avec entrée locale triviale, doublon dans un classeur (rares, mineurs). Hors périmètre :
  `js/live.js` (scanner en continu, autre session) garde l'ancien message — à aligner par sa session.
  tests/e2e/scanner-double.test.js (rouge sur main).

- [propriétaire] 2026-12-27 : « Étendre le défilement » (réponse à la question posée après #127). La fiche passe
  d'une carte à l'autre depuis « Cartes à échanger » (toutes extensions à la suite, dans l'ordre affiché), depuis
  chaque liste d'un échange avec un collectionneur et de « Ce qu'il me manque » (la liste touchée seulement), et depuis un classeur (ordre des
  pochettes, doublons comptés une fois ; le bac « Mis de côté » a sa propre suite). En fermant après avoir défilé,
  le classeur s'ouvre à la page de la dernière carte vue et le focus revient sur sa pochette (`ficheFermee`).
  Mêmes gestes que #127 (doigt, flèches, clavier). Relecteur NO-GO : la même carte figure dans deux listes de la
  page d'un collectionneur (« Ses doubles qui te manquent » ⊂ « Tous ses doubles ») → le focus repartait en haut ;
  corrigé : la fiche retient sa liste d'origine (`ficheDepuis`). Les flèches nomment aussi les cartes d'un
  partenaire ou d'un classeur (`ficheNoms`). tests/e2e/defilement-listes.test.js (rouge sur main).
- [architecte + avocat-utilisateur] Passe du 2026-12-27 (0 h). La PROCHAINE : l'import d'une sauvegarde disait
  « Rien de nouveau : tout était déjà dans ta collection » alors qu'il venait de rendre exemplaires, état, cartes à
  l'échange (publiées, synchronisées) et prix perso à des cartes déjà là. `importBackup` compte désormais
  `details` (carte déjà possédée SANS entrée locale qui reçoit un détail non trivial : q>1, t>0, état, états des
  doubles) et `prix` (prix perso ajouté à une carte non nouvelle, possédée ou non) ; fusion inchangée (additive).
  Message (libellés de l'avocat) : « Cartes déjà là ; détails de 3 cartes récupérés, 1 prix perso récupéré » ;
  6 s. Les fiches (`ownedMeta`) restent silencieuses (invisibles). Les `deepEqual` existants complétés avec les
  vraies valeurs (dont `prix: 1` pour un prix rendu à une carte non possédée), sans affaiblissement.
- [avocat-utilisateur vs architecte] Passe du 2026-12-26 (22 h). L'avocat : au scanner, « Ou tape le n° » — « 025 165 »,
  « 025-165 », « 025.165 » n'étaient pas lus comme un numéro (le « / » est sur la 2e page du clavier d'un
  téléphone) → « Aucune carte trouvée ». L'architecte : l'import d'une sauvegarde dit « Rien de nouveau » alors
  qu'il a rendu détails et prix perso → PROCHAINE. Retenu l'avocat (geste fréquent, pur, sans risque).
  `CardfolioCore.saisieNumero` : seulement la saisie ENTIÈRE « [lettres]chiffres, séparateur (espace, -, ., –),
  [lettres]2-3 chiffres » devient « …/… » ; appelée par la seule saisie manuelle (`onScanManual`) — l'avocat contre
  l'élargissement de `parseNums` : la caméra et le scan de page y liraient des PV ou des dégâts comme numéros.
  Inchangés : « Pikachu », « Porygon 2 », « SWSH 050 », « 25 », « me02 025 » (même préfixe exigé des deux côtés —
  relecteur), virgule acceptée. Écarté : « Pikachu 25 » (ambigu). Testeur VERT (caméra non affectée, « 1 165 »
  et « 001 / 165 » trouvés), relecteur GO. Reste (autre session) : la recherche manuelle d'une case du scan de
  page (js/multiscan.js `onSearch`, `#msQ`) a la même gêne — y appeler `CardfolioCore.saisieNumero`.
- [architecte] Passe du 2026-12-26 (20 h). La PROCHAINE : hors ligne ou en panne, la page Partenaires affichait
  l'erreur ET « Personne pour l'instant… » / « Partage ton code ami… » (les amis semblaient disparus), et un échec
  de la publication des doubles empêchait même de lire les amis ;
  Propositions jamais lues : « Rien à faire » / « Aucune proposition en cours ». Désormais : publication à part,
  amis et partenaires lus chacun de leur côté (`Promise.allSettled`) — une lecture en échec n'affirme rien (pas de
  panneau « Partenaires possibles », pas de « Partage ton code ami »), le code ami (local) et le formulaire restent ;
  Propositions jamais lues : l'en-tête et l'erreur seuls. Écartés (architecte, contre l'avocat) : bouton
  « Réessayer » (design), redessin au retour du réseau (une saisie de code ami serait effacée), cache des amis
  hors ligne (état à invalider par compte) — retoucher l'onglet recharge.
  Testeur VERT (sondes : pannes partielles, propositions déjà lues, #u/ #p/ inchangés) ; relecteur GO. Retouches :
  publication en échec dite précisément (« Tes doubles n'ont pas pu être mis à jour en ligne : … ») ; e2e des
  pannes partielles. Reste : un redessin doux en échec (après « Accepter ») efface encore la liste lue (sans plus
  rien affirmer) — garder la dernière liste lue demanderait un petit état par page.
- [avocat-utilisateur vs architecte] Passe du 2026-12-26 (18 h). L'avocat : dans un classeur, « Vers un autre
  classeur » puis « Annuler » rétablissait le classeur de départ mais laissait les cartes dans l'autre — en double
  dans deux classeurs (synchronisé, valeur faussée), avec « Modification annulée ». L'architecte : la page
  Partenaires, hors ligne, dit « Personne pour l'instant » (amis semblant disparus) → PROCHAINE. Retenu l'avocat
  (données faussées > message faux). L'instantané d'« Annuler » emporte où sont parties les cartes (`_renvoi`,
  retiré avant tout enregistrement) ; annuler retire du classeur cible SEULEMENT les cartes posées par ce geste et
  encore à leur place (`CardfolioBinder.undoAppend`, une synchro a pu changer le reste), revient à son nombre de
  feuilles sans perdre de carte ; un « Nouveau classeur » créé par le geste et resté vide disparaît
  (`isEmpty`). Message : « Déplacement annulé : 2 cartes revenues de « B » ». Écarté : historique d'annulation
  global multi-classeurs.
  Testeur VERT (sondes : feuille ajoutée retirée, deux annulations, Ctrl+Z, cible supprimée, `_renvoi` jamais
  stocké) ; relecteur GO. Reste (rare) : si une synchro réorganise le classeur CIBLE avant « Annuler », les cartes
  qui ont changé de pochette y restent (doublon) et le message en compte moins — piste : `replaced()` vide aussi la
  pile quand la cible d'un `_renvoi` a changé, ou repli par identifiant sans toucher aux exemplaires d'avant.
- [avocat-utilisateur + architecte] Passe du 2026-12-26 (16 h). La PROCHAINE : sous « Il me manque », une carte
  cochée disparaissait sous le doigt sans un mot (erreur de toucher introuvable), et la dernière laissait une
  grille BLANCHE. Désaccord : l'avocat voulait le message long à chaque carte ; l'architecte : bruit à chaque carte
  d'un booster, mais « une seule fois » laisserait muette une erreur à la 5e → aide la 1re fois de la séance
  (« Carte ajoutée : Dracaufeu. Pour la revoir ou la décocher : filtre « Je l'ai ». », 5 s), puis court (« Carte
  ajoutée : Dracaufeu. », 2,2 s) ; même chose au décochage sous « Je l'ai » sans détails ; « Détails retrouvés »
  fusionné ; un retrait avec détails garde son message. Seulement depuis la case de la grille (pas la fiche,
  « Tout cocher », la synchro, le scanner). Grille vidée → `renderGrid()` (« Bravo, l'extension est complète ! »).
  Écartés : bouton « Annuler » dans le message, mémoire entre séances. Test existant ajusté au nouveau texte exact
  (app.test.js, « Détails retrouvés » désormais précédé de « Carte ajoutée : Pikachu… »).
  Testeur VERT ; relecteur NO-GO : « Bravo » restait affiché après avoir décoché la dernière carte dans sa fiche
  (la carte ne revenait pas) → grille redessinée quand une carte doit y revenir sur un message vide (e2e).
  Aussi : espaces insécables dans les guillemets du message, extension précisée dans Explorer. Reste : le message
  long couvre des cartes pendant 5 s sur écran étroit (largeur du toast = design, accord du propriétaire).
- [architecte vs avocat-utilisateur] Passe du 2026-12-26 (14 h). L'architecte : un prix connu EFFACÉ quand la
  version anglaise (seule cotée pour les vieilles cartes) ne répond pas — `priceFromCard` avalait l'échec puis
  écrivait une entrée sans prix datée de maintenant (« pas de prix » frais 24 h, valeur de la collection en
  baisse, inscrite dans l'historique, et « Prix à jour »). L'avocat : sous « Il me manque », une carte cochée
  disparaît sous le doigt sans un mot, et la dernière laisse une grille vide (à chaque booster). Retenu
  l'architecte en premier (donnée fausse enregistrée) ; celle de l'avocat → PROCHAINE. Désormais, version anglaise
  injoignable (panne, réseau, 408/429 ; un 404 reste une vraie absence) : prix connu gardé avec sa date (nouvel
  essai ensuite), prix américain seul gardé mais jamais « frais », sinon rien d'écrit
  (`CardfolioCore.prixApresPanne`). `priceFromCard` ne lève toujours pas. Testeur VERT (sondes : 404 inchangé,
  coupure/429 gardés, fiche, valeur, « Actualiser ») ; relecteur NO-GO : « voir le prix » d'une carte jamais
  chiffrée ne répondait plus rien pendant la panne → « Prix indisponible pour le moment » si rien n'est
  enregistré (e2e). Restes : « Prix à jour » et « Valeur de la collection à jour » restent optimistes pendant la
  panne (`fail` ne compte pas ces cartes) ; la rareté n'est pas gardée quand rien n'est écrit.
- [avocat-utilisateur vs architecte] Passe du 2026-12-26 (12 h). L'architecte : réparer le nom anglais d'une carte
  cochée pendant une panne française (plan détaillé, voir Idées). L'avocat : rare et touche la synchro — et propose
  un parcours fréquent : en boutique, filtre « Il me manque », on cherche « Pikachu » qu'on a déjà → « Aucune
  carte ne correspond… avec ce filtre », et le seul bouton efface la recherche. Retenu l'avocat (fréquent, local,
  sans données synchronisées). Recherche sans résultat sous un filtre mais avec des cartes hors filtre : « « Pikachu »
  : tu l'as déjà (1 carte). » / « N cartes trouvées, aucune cochée / aucune à échanger. »
  (`CardfolioCore.messageFiltre`) ; bouton « Voir dans « Toutes » » (même style) qui passe au filtre « Toutes » en
  gardant la recherche, focus sur la carte. Rien nulle part : message et bouton habituels. Écartés : remise à zéro
  automatique du filtre (enchaîner les « Il me manque » est voulu), refonte des filtres.
  Testeur VERT (sondes : virtuelle, sous-extension, complément anglais, caractères spéciaux, 320–1280 px), relecteur
  GO. Reste : après « Voir dans « Toutes » », le focus (preventScroll) peut laisser le bas de la carte sous l'écran ;
  pas de passage a11y dédié pour cet état vide (ce n'est ni un écran ni un dialogue).
- [architecte + avocat-utilisateur] Passe du 2026-12-26 (10 h). Explorer SANS RÉSEAU disait « Aucun Pokémon
  trouvé… Vérifie l'orthographe » pour un nom absent de la liste locale (la coupure était avalée par deux
  `.catch(() => [])` de `findPokemon`) → retirés : « Recherche impossible : pas de connexion internet » ; et
  l'accueil, une langue coupée par le réseau + l'autre vide, dit « le réseau ne répond pas » (plus « le service »).
  Désaccord : l'avocat voulait y joindre l'infobulle EN (« Affichée en anglais ») ; l'architecte : invisible au
  doigt, et le texte actuel est plus informatif hors panne → écartée. Carte cochée pendant une panne française
  (nom anglais gardé) : réelle, mais passe dédiée (voir Idées).
- [architecte + avocat-utilisateur] Passe du 2026-12-26 (8 h). La PROCHAINE : recherche pendant une panne du
  service des cartes. Un 503 rendait « rien trouvé » : Explorer disait « Aucun Pokémon… Vérifie l'orthographe »,
  l'accueil faisait disparaître le bloc Cartes sans un mot, le scanner disait « aucune carte trouvée », et ce vide
  restait en mémoire jusqu'au rechargement. Désaccord : l'architecte voulait « toutes les langues en échec » ;
  l'avocat : base française en 503 + anglaise vide pour un nom français ne prouve rien → liste vide ET une langue
  injoignable = panne. Relecteur NO-GO sur la 1re version (lever une erreur) : un numéro PARASITE lu par l'OCR
  faisait échouer toute la recherche du scanner pendant une panne partielle, et la page de classeur (autre
  session) aurait jeté un résultat déjà trouvé. Version retenue : le contrat ne change pas (une liste, jamais
  d'erreur nouvelle) ; la liste NOTE la panne (`incomplet` → pas gardée en mémoire ; vide → `panne`) ; seuls les
  écrans finaux la lisent (accueil, Explorer, scanner caméra/photo/saisie) et disent la cause
  (`CardfolioCore.causeRecherche`), sans promettre de nouvel essai (retaper suffit). js/multiscan.js et js/live.js
  inchangés. Écartés : nouvel essai automatique, bouton, bandeau.
- [avocat-utilisateur vs architecte] Passe du 2026-12-26 (6 h). Candidats : restes des pannes (prix chargés deux
  fois en passant d'une extension à l'autre, page en échec non réessayée pendant une panne des séries, message de
  la recherche d'Explorer, étiquette EN à tort pendant une panne française). L'avocat a proposé mieux : les PRIX
  HORS LIGNE — ouvrir une extension sans réseau (en boutique) lançait la file des prix, chaque carte échouait,
  puis « 0 prix chargés, 150 indisponibles » faisait croire l'app cassée. L'architecte recommandait un lot
  « recherche pendant une panne » (voir PROCHAINE). Retenu l'avocat : situation fréquente, correctif local.
  Hors ligne, la file automatique ne tente ni n'annonce rien ; le bouton dit « Pas de connexion internet : les
  prix se chargeront au retour du réseau » ; au retour du réseau (« online »), les prix manquants de l'extension
  affichée se chargent d'eux-mêmes ; tout en échec en ligne → « Prix indisponibles pour le moment : les prix
  connus restent affichés. » au lieu de « 0 prix chargés ». Écartés : les prix en double (l'architecte : le
  rappel suivant redésactive le bouton, coût = requêtes en double) ; la page non réessayée (très étroit).
  Testeur VERT ; relecteur NO-GO : au retour du réseau, l'écouteur relançait les prix de l'extension PRÉCÉDENTE
  quand une autre était en cours de chargement ou en échec (`current` pas encore remplacé) — page cachée, et
  `renderGrid()` plantait sur une grille absente en tri par prix → écouteur seulement si `#grid` est à l'écran et
  sans chargement en cours. Aussi : « Actualiser les prix » hors ligne dit « les prix affichés sont les derniers
  connus » (rien ne se recharge de soi-même pour des prix frais) ; pas de bilan de prix quand le réseau a coupé
  en cours de file ; « Calculer la valeur » ne tente plus rien hors ligne (testeur : même défaut). Reste : un
  « online » pendant une file en échec encore en cours est ignoré (`setPricing`) — prix repris à la réouverture.
- [architecte + avocat-utilisateur] Passe du 2026-12-26 (4 h). Candidats : messages de panne d'Explorer et de la
  liste des extensions, totaux accueil/extension, `signup` admin, démarrage plus rapide. Accord des deux sur la
  panne : si TOUTES les séries échouent, l'accueil disait « Aucune extension trouvée » sans message ni nouvel
  essai (le débutant croit l'app vide) ; une panne 503 d'Explorer disait « le réseau ne répond pas ». Désormais
  `seriesFor` remonte la première erreur quand aucune série ne répond (une panne partielle reste muette, les
  autres s'affichent) ; base française en panne → les extensions anglaises la remplacent et l'erreur ne se montre
  que si rien n'arrive (piège relevé par l'architecte) ; `exploreCards` garde le statut. Messages et nouvel essai :
  ceux de `messageChargement`. Écartés : totaux (l'architecte : l'accueil prend `cardCount.total`, l'écart vient
  d'une information absente avant la 1re ouverture ; en inventer serait pire), `signup` (la tuile « Nouveaux
  comptes » couvre le besoin), démarrage (gain non mesuré, zone qui protège les classeurs et le lien de
  récupération). Restent : la recherche d'Explorer dit « Vérifie ta connexion » quelle que soit l'erreur (le
  message partagé promet un nouvel essai qu'elle n'a pas) ; `autoPriceSet` d'une extension A efface le
  `setPricing` de B (une ligne, à tester avec prix retardés).
  Testeur ROUGE (sonde, suites vertes) : une page ouverte par son adresse ne montrait plus que le message → corrigé
  (voir journal). Relecteur GO ; ses remarques traitées (erreur d'un chargement dépassé par un changement de
  langue ignorée, garde `throw null`). Reste : pendant une panne de la base française, les extensions affichées
  portent l'étiquette EN « absente de la base française » (vrai seulement hors panne) ; le français n'est
  réessayé qu'au rechargement. Relecteur NO-GO puis GO : un nouvel essai raté rechargeait la page en cours et la
  remontait en haut → `route()` du catch une seule fois (`pageMontree`), e2e « nouvel essai raté ». Restes : une
  page dont le chargement a échoué n'est pas réessayée tant que les séries sont en panne (`reessaiChargement`
  privilégie les séries ; piste : `if(!pageMontree || $("#main .error[data-reessai='page']"))`) ; un changement de
  langue raté laisse l'ancienne liste remplacer le message sur une page d'extension (plus de nouvel essai) ;
  Explorer ouvert par son adresse pendant la panne annonce 0 carte (déjà le cas avant).
- [avocat-utilisateur vs architecte] Passe du 2026-12-26 (2 h). La PROCHAINE : demander au navigateur de ne pas
  effacer les données du site (`navigator.storage.persist()`), pour une collection sans compte qui ne vit que dans
  le localStorage. Désaccord sur le branchement : l'avocat voulait des appels geste par geste (« Je l'ai »,
  « Tout cocher », import, scanner, classeurs) et surtout pas sur l'enregistrement (une synchro déclencherait sans
  geste) ; l'architecte : un seul point, l'enregistrement de `pk.owned` non vide — il couvre tous les gestes, y
  compris « Annuler » et l'import, et le chargement ne fait que lire. Retenu l'architecte (hors Firefox la demande
  est silencieuse : un appel venu d'une synchro ne gêne personne). Une fois par séance, `persisted()` d'abord,
  refus avalé. Firefox exclu (`Firefox/` dans l'agent ; FxiOS non concerné) : il afficherait une demande
  d'autorisation au milieu d'un geste. Écartés : tout message à l'écran (promesse fausse ou inquiétude sans geste,
  et accord design), un événement de mesure (liste SQL à rouvrir pour rien), une fonction dans core.js (aucune
  règle métier : le risque est dans le câblage, couvert par l'e2e). Limites : ce n'est pas une sauvegarde ; Chrome
  peut refuser ; effet incertain sur iPhone ; Firefox non protégé (il faudrait un bouton explicite : design) ;
  ne changer que des quantités, des états ou des classeurs ne déclenche pas la demande (seule `pk.owned` compte).
  Testeur VERT (sondes : import, scanner après « Ajouter », synchro à l'ouverture → appel ; avant « Ajouter » → non).
- [architecte vs avocat-utilisateur] Passe du 2026-12-26 (0 h). Candidats : calendrier laissé ouvert à minuit, et
  `signup` absent du tableau de bord admin. L'avocat : valeur faible pour les deux (« rouvrir suffit ») et propose
  mieux, `navigator.storage.persist()` (collection sans compte effaçable par le navigateur) → PROCHAINE, avec la
  question Firefox à trancher. L'architecte : une PWA reprise depuis l'arrière-plan n'est ni rechargée ni
  « hashchange » — laissée ouverte la veille, la page annonçait « Aujourd'hui » pour une sortie PASSÉE ; et pas
  seulement le compte à rebours : frise, repère, étiquettes J-n et prochaine sortie restaient sur la veille.
  Retenu le calendrier (défaut reproduit, information fausse, sans accord requis) : au changement de jour (minuteur
  d'une minute et retour au premier plan), la page se redessine à la même position de lecture (carte repère).
  `countdown`, code mort, retiré avec son seul test. `signup` admin : reste aux idées (seul l'admin le voit).
- [avocat-utilisateur + architecte] Passe du 2026-12-25 (22 h). La PROCHAINE : le compositeur d'échange garde la
  sélection faite à la main pour la séance (Map dans js/trade.js, clé compte|partenaire|contre-proposition ; ni
  stockage ni synchro), écrite à chaque case touchée (×, Annuler, Échap, retour Android et navigation couverts),
  avec l'écart accepté ; rendue à la réouverture sans les cartes devenues indisponibles
  (`CardfolioCore.restoreSelection`) ; effacée par « Équilibrer automatiquement » et après un envoi réussi.
  Désaccord sur le message : l'avocat voulait un bandeau sous le titre, l'architecte un toast (mise en page
  inchangée, pas d'accord design). Retenu le toast, qui dit aussi « N cartes ne sont plus disponibles » — sauf
  quand les listes du partenaire n'ont pas pu être relues (contre-proposition hors ligne : on ne sait rien).
  Écartés : confirmation à la fermeture (punit le coup d'œil), garde entre séances (listes qui ont bougé),
  nouveau bouton « Repartir de la proposition » (« Équilibrer automatiquement » le fait déjà). Au passage : garde
  `compSeq` — fermer pendant « Calcul de la valeur… » puis ouvrir un autre partenaire laissait le premier écraser
  le second. Limite : perdue si le téléphone recharge l'app.
- [propriétaire] PR #127 (fusionnée par le propriétaire) : passer d'une fiche à l'autre (glisser, flèches, clavier)
  dans une extension ou une collection. Reste à décider : la même chose pour « Mes cartes à échanger » et les
  classeurs (question posée au propriétaire).
- [architecte vs avocat-utilisateur] Passe du 2026-12-25 (20 h). Désaccord : l'avocat voulait d'abord le compositeur
  d'échange (sélection perdue à la fermeture : coûte tout un tri), l'architecte la page Partenaires (gêne à CHAQUE
  action, correctif local et sûr). Retenue la page Partenaires : après une action (ami accepté, refusé, demande
  envoyée…), elle se redessine sur place — sans écran « Recherche de partenaires… » ni remontée en haut ; boutons
  inactifs pendant l'appel (pas de double envoi). Compositeur → PROCHAINE, avec le plan des deux.
  Relecteur GO ; testeur ROUGE puis corrigé : la position était lue avant l'appel (défiler pendant un appel lent
  ramenait en arrière) → lue juste avant le redessin ; focus clavier rendu après une erreur. Restent : focus après
  un succès (déjà perdu sur main) ; une coupure après l'action remplace encore les listes par une erreur.

## Idées

- [relecteur] Import : une carte avec une entrée locale triviale (`{q:1,c:"",t:0}`) ne reprend pas les
  détails de la sauvegarde (fusion additive : l'entrée locale gagne) ; le bilan dit « Rien de nouveau ».
- [relecteur] Classeur : avec la même carte dans deux pochettes, la suite de la fiche et la page de retour prennent la
  1re occurrence (ouvrir la 2e en page 3 puis avancer mène aux voisines de la page 1). Mineur.
- [relecteur] Pour la session du scan de page (js/multiscan.js ~327) : pendant une panne française, si tous les
  mots rendent une liste vide, `offlineError()` jette aussi les candidates par numéro ; et une case sans résultat
  pendant une panne du service peut lire `cands.panne` pour dire la cause au lieu de « Aucune carte trouvée ».
- [relecteur + testeur] Échange : écran périmé — si le destinataire a ACCEPTÉ juste avant mon « Retirer ma
  proposition », le serveur annule l'échange accepté et l'app dit « Proposition retirée ». Faire refuser le retrait
  par le serveur quand le statut a changé (`respond_trade` avec statut attendu) — touche au SQL (accord).
- [architecte] Admin : l'événement `signup` manque dans `FEATURES` (js/admin.js) — tableau de bord incomplet.
- [avocat-utilisateur] Design (accord du propriétaire) : recherche de l'accueil, les vignettes ne disent « je l'ai »
  qu'aux lecteurs d'écran (`aria-label`, index.html ~1718) : en boutique on ouvre les cartes une à une. Piste :
  « ✓ Je l'ai » (« ×2 ») en tête de la ligne `<small>`, mise à jour sur place après une synchro.
- [testeur] Design (accord du propriétaire) : dans une fiche défilée sur petit écran (360×640, 375×667), le toast
  (bas de l'écran, 2-3 lignes) couvre quelques secondes « − », la quantité et « + » ; les touchers passent au
  travers. Préexistant, plus visible avec les messages de 4 s de la fiche. Piste : toast au-dessus du dialogue.
- [testeur] Design (accord du propriétaire) : maintenant que la photo de couverture s'affiche, le nom du classeur
  peut être illisible (encre calculée sur la couleur choisie, pas sur la photo : « #f3efe4 » sur une photo sombre).
  Piste : avec une photo, encre blanche et léger voile sombre sous le nom.
- [architecte] DÉCISION DU PROPRIÉTAIRE (vie privée, passe 22 h, vérifié dans le code) : le journal d'usage présenté
  comme « anonyme » (Mentions : « statistiques anonymes… identifiant d'appareil tiré au hasard », principe 6 de
  CLAUDE.md) enregistre `user_id = auth.uid()` (`log_events`, table `events`), et `admin_events` joint `profiles` :
  le tableau admin affiche le PSEUDO de chaque événement. Soit retirer le lien (ne plus enregistrer `user_id`,
  effacer ceux déjà stockés, retirer la colonne Utilisateur ; réexécuter le SQL), soit corriger les Mentions.
  Non tranché par la boucle : touche les données en production et le texte légal. À savoir (relecteur) : retirer
  `user_id` met à zéro « Utilisateurs connectés » d'`admin_dashboard` ; `delete_my_data` n'efface pas les
  `events`, qui gardent `user_id`.
- [avocat-utilisateur] Calendrier : date de « Poings Fluides » (sam. 6/02/2027) à vérifier.
- [architecte] Mesure (passe 16 h, Node) : synchro à 2 000 / 20 000 cartes — `sameContent` 17 / 224 ms par appel,
  fusion 7 / 107, `stampChanges` 4 / 59, `JSON.stringify` 3 / 39. Négligeable à 2 000.
- [relecteur] Déploiement (accord du propriétaire : les workflows font partie du harnais) : le 2026-12-23, 3 des 8
  déploiements automatiques ont échoué sur « Fetching artifact metadata failed » (incident GitHub) ; un nouveau
  passage (`workflow_dispatch`) a réussi chaque fois. Proposé : une 2e tentative automatique de l'étape de
  déploiement dans `.github/workflows/deploy-pages.yml`.
- [relecteur] Coût (passe 8 h, mesuré sous Node) : `sameContent` canonique, 262 ms au lieu de 135 ms pour 20 000
  cartes, jusqu'à deux appels par synchro → comparaison récursive sans allocation, qui s'arrête à la première
  différence. Restent sensibles à l'ordre, sans boucle : restauration / échange (retamponnage d'un contenu
  identique) et réouverture de la fiche.
- [testeur] Harnais (accord du propriétaire : `tests/e2e/fake-server.js` en fait partie) : faire rendre au faux
  serveur les collections dans l'ordre de jsonb (longueur puis octets), pour qu'un e2e voie les boucles de synchro.
- [avocat-utilisateur] Design (accord du propriétaire) : extension jamais ouverte sur l'appareil avec plus de
  cartes possédées que le total officiel (« 5/4 », barre complète) → afficher « 5 cartes », sans barre ni état
  complet, plutôt qu'un total inventé. Sans liste connue (autre appareil, import), « 4/4 complète » à tort
  reste possible jusqu'à l'ouverture de l'extension.
- [testeur + relecteur] Suite de la passe 16 h : (1) quand la synchro est coupée (Supabase ou module des
  classeurs injoignable), le bouton compte disparaît sans un mot et les Échanges parlent du README → un
  message visible (design, accord du propriétaire) ; (2) ~400 ms gagnables sur réseau lent : lancer l'import de
  Supabase (esm.sh) avant d'attendre `DOMContentLoaded`, sans créer le client avant (lien de récupération).
- [testeur] Effet passager connu (passe 14 h) : une page restée sur l'ancienne version et une page à jour ouvertes
  ensemble se renvoient une pierre tombale de classeur jusqu'au rechargement de l'ancienne (sans perte).
- [designer-ux] Lots 2 à 4 de l'audit : 7 tailles de texte (C25), retour à sa place dans
  la page (C12), recherche tolérante aux fautes, derniers ajouts, « Ce qu'il me manque » moins long (C19).
- [designer-ux] Étendre le harnais UX au compositeur d'échange, aux partenaires, au scan en continu, à l'assistant de classeur.
- [avocat-utilisateur] Vu (passe 14 h) : réseau normal, l'accueil dit 2/4 et l'extension 2/6 (totaux
  différents : l'accueil prend le total officiel, l'extension le nombre de cartes chargées). `autoPriceSet`
  ne remet `setPricing = null` que si `setPricing === set`.
- [humain] Classeurs, suite : galeries artistiques (composition libre, emplacements fusionnés, tailles variables,
  valeur représentée vs détenue) ; suivi de la langue, de la version et de la gradation par exemplaire pour les
  valoriser ; glisser une carte directement vers un autre classeur (aujourd'hui : sélection → « Vers un autre
  classeur ») ; lien de partage public d'un classeur (1re tranche faite : lien qui contient le classeur,
  aperçu, copie, et feuilletage en lecture seule).
- [architecte] Extraire progressivement la logique métier encore dans `index.html`
  vers `js/core.js`, pour la rendre testable — par petits morceaux, un par cycle.

## Fait

- [relecteur] 2026-12-21 : suivi de la PR #66 (remarques non bloquantes du relecteur). Données d'un
  enregistrement abandonné ignorées (plus de reste en mémoire) ; URL de la vidéo révoquée après 1 min
  (téléchargement Safari pas coupé) ; moteur de son fermé avec le scanner ; pistes du canevas arrêtées si
  l'enregistreur ne peut pas être créé ; « Nouvelle vidéo » prévient avant d'écraser une vidéo pas
  enregistrée. Carte retirée de la liste : on garde l'anti-répétition (sinon une erreur de lecture
  reviendrait aussitôt) mais le message le dit au lieu de « déjà reconnue ». Tests e2e (rouges sans les
  correctifs) pour le moteur de son, « Nouvelle vidéo » et la carte retirée ; les données abandonnées, la
  révocation différée et les pistes du canevas n'en ont pas (difficiles à observer depuis le navigateur de test).
  PR #167 : relecteur NO-GO puis corrigé — l'avertissement de fermeture, déjà consommé, restait désarmé pour la
  vidéo SUIVANTE (défaut de #66), et un double toucher sur « Nouvelle vidéo » ou × valait confirmation. Chaque
  avertissement retient son heure (2e appui < 400 ms ignoré) et la mise au rebut d'une vidéo les réarme.
- [avocat-utilisateur vs architecte] Passe du 2026-12-25 (18 h), PR #125. La PROCHAINE notée : « Annuler » une proposition
  d'échange envoyée, EN ATTENTE, la détruisait d'un seul toucher (confirmation seulement pour un échange accepté),
  alors qu'ailleurs « Annuler » défait un geste. Désormais « Retirer ta proposition envoyée à X ? Elle ne pourra pas
  être rétablie. » ; refus = rien ; message « Proposition retirée ». L'architecte écarte l'annulation différée
  façon « Annuler 10 s » : envoi perdu si l'onglet ferme ou hors ligne, l'autre peut accepter entre-temps, aucun
  rétablissement côté serveur. Cohérent avec « Refuser », déjà confirmé.
- [architecte vs avocat-utilisateur] Passe du 2026-12-25 (16 h), PR #124. L'architecte a REPRODUIT (faux serveur) : dans
  js/trade.js, `renderSeq` n'avançait qu'à l'ouverture d'une autre page d'ÉCHANGE ; une réponse tardive
  (partenaires, page d'un ami, lien partagé — y compris son erreur) remplaçait l'accueil, une extension ou les
  classeurs ouverts entre-temps. Même famille que le classeur redessiné après départ (#114). L'avocat proposait :
  « Annuler » une proposition d'échange EN ATTENTE la détruit d'un toucher, sans confirmation (js/trade.js ~689)
  → PROCHAINE. Retenu le défaut reproduit : le compteur avance à TOUTE navigation (hashchange en capture, avant
  route()), les erreurs vérifient aussi le compteur, et les redessins après une action (amis, propositions) ne se
  font que si l'on est resté sur la page.
  Relecteur GO, avec un risque relevé : compter sur l'ordre des écouteurs « hashchange » (capture avant cible) ne
  tient pas sur les moteurs anciens (chargement sans fin) → chaque rendu retient l'adresse à son début, et
  `perime(seq)` compare aussi l'adresse : indépendant de l'ordre. Restent (préexistants) : la fenêtre de
  contre-proposition peut s'ouvrir après départ ; `blockUser` redirige vers Partenaires même si l'on est parti.
- [avocat-utilisateur] Passe du 2026-12-25 (14 h), PR #123. Pas de réponse du propriétaire sur le comportement après effacement
  (#122 gardé tel quel). Retenue l'idée de l'avocat en tête : dans une extension, fiche → « Toutes les cartes de
  Pikachu » (Explorer) → Précédent : l'extension repartait en haut, recherche effacée. La position (carte repère et
  sa hauteur à l'écran, leçon du calendrier) et la recherche sont rangées DANS l'entrée d'historique
  (`history.replaceState`), relevées au défilement et à l'ouverture d'une fiche ; Précédent les rend, sans clavier,
  recalées tant que la grille bouge (3 s, sauf geste, jamais sur une autre page) ; un lien neuf vers l'extension a
  une entrée vierge : en haut, recherche vide (avocat). Écarté : une mémoire de séance comme l'accueil (ne
  distingue pas Précédent d'un nouveau choix).
  Relecteur GO ; testeur ROUGE puis corrigé : une recherche vidée revenait (la saisie ne relevait pas la position) ;
  à 1280 px la carte tombait 10 px à côté (le haut de page bougeait aussi → on observe #main) ; position lue avant
  le chargement ; relevé aussi au clic (départ avant la fin de l'anti-rebond).
  Testeur VERT (0-2 px à 390 et 1280). Reste : quitter moins de 250 ms après un défilement SANS clic (geste retour) rend
  l'ancienne position.
- [architecte + avocat-utilisateur] Passe du 2026-12-25 (12 h), PR #122. Le défaut GRAVE noté : après « Effacer mes données
  en ligne », un autre appareil encore connecté renvoyait toute la collection. Question posée au propriétaire,
  sans réponse : choisie la forme la plus prudente, qui respecte l'intention d'effacement sans rien supprimer.
  Avocat : pas de « Remettre en ligne ? » (un toucher distrait annulerait l'effacement) ; message qui reste
  jusqu'à fermeture ; confirmation d'effacement précisée (« reste sur tes appareils, mais ils ne seront plus
  synchronisés »). Architecte : repère local `enLigne` (posé après une lecture non vide ou un envoi réussi) ; si
  la collection a disparu → rien d'envoyé, déconnexion hors de la synchro, message ; une lecture vide SANS
  session valide n'est pas un effacement ; repère oublié à la connexion par le formulaire (geste qui remet en
  ligne). Aussi corrigé : l'appareil qui efface renvoyait ses modifications en attente en se déconnectant.
  Limites : course lecture/effacement/envoi (seul un jalon serveur la fermerait) ; appareils pas resynchronisés
  depuis le déploiement non protégés (repère absent).
  Relecteur NO-GO puis corrigé : (1) le repère était oublié à la déconnexion — une session survivante (autre
  onglet, déconnexion ratée, rechargement) aurait tout renvoyé → seul le formulaire l'oublie ; (2) rien ne
  verrouillait l'effacement → aucune synchro ne démarre pendant « Effacer… » (drapeau + attente de celle en
  cours). Repère posé dès une lecture non vide ; message « depuis cet appareil ou un autre » ; fenêtre fermée.
  Second NO-GO puis corrigé : le lien « mot de passe oublié » sur un appareil portant le repère déconnectait aussitôt,
  en boucle → le lien (geste volontaire) oublie le repère comme le formulaire. Reste (rare, noté) : le formulaire
  oublie le repère avant que la connexion réussisse ; session survivante + mauvais mot de passe + rechargement
  renverrait la collection.
- [architecte vs avocat-utilisateur] Passe du 2026-12-25 (10 h), PR #121. L'architecte a REPRODUIT (faux Supabase) deux
  défauts autour de « Effacer mes données en ligne ». (1) Profil recréé ensuite sur le même appareil : les listes
  d'échange n'étaient jamais republiées — l'empreinte gardée (`pk.pubHash`, compte + listes) ne changeait pas ;
  les partenaires ne voyaient plus rien. (2) Plus grave, ci-dessous : un autre appareil connecté RENVOIE toute la
  collection effacée. L'avocat proposait : Précédent depuis Explorer (« Toutes les cartes de Pikachu » ouvert
  depuis une fiche) remonte l'extension en haut et efface sa recherche (idées). Retenu (1), petit et sûr :
  l'empreinte inclut le profil (code ami, date de création) ; (2) demande un choix de comportement de la synchro.
- [relecteur + testeur, architecte] Passe du 2026-12-25 (8 h), PR #120. L'idée en tête : une nouvelle version du service
  worker installée pendant une panne du serveur tolérait les fichiers manquants (`allSettled`) puis `activate`
  supprimait l'ancienne coquille → hors ligne cassé jusqu'à la version suivante. L'architecte : installation tout
  ou rien (`cache.addAll`) — une panne ou un 404 passager la fait échouer, le navigateur GARDE l'ancienne version
  et réessaie ; écartés : garder l'ancienne coquille (le `fetch` ne lit que la nouvelle), copier les manquants
  (versions mélangées). Garde-fou contre un blocage définitif : un test vérifie que chaque fichier listé existe
  et que chaque script local d'index.html y est. Limite : à la toute première visite, un échec laisse l'app sans
  hors-ligne jusqu'à la visite suivante.
  Relecteur GO ; testeur VERT avec le vrai service worker (Chromium, sous /pokemon/) : version B avec
  js/core.js en 503 → main : B activée, hors ligne cassé (« CardfolioCore is not defined ») ; branche : B rejetée,
  A marche hors ligne, puis B s'installe au retour du réseau. Reste (préexistant) : pendant la panne, l'ancien
  worker (réseau d'abord) peut ranger des scripts B réussis dans le cache A — versions mélangées hors ligne.
- [testeur vs avocat-utilisateur] Passe du 2026-12-25 (6 h), PR #119. La PROCHAINE notée : les champs de montant (prix
  perso de la fiche, montant investi des classeurs) étaient `type=number`, lus selon la langue du navigateur :
  en anglais « 4,50 » → 450, « 1e3 » → 1000 ; et une saisie rejetée arrivait vide et EFFAÇAIT le montant investi
  sans un mot (avocat). `CardfolioCore.parseEuros` : virgule ou point, espaces des milliers et « € » tolérés,
  deux décimales au plus ; « 4,555 » et « 1.200 » refusés plutôt que devinés (avocat) ; illisible → « Montant non
  compris. Exemple : 4,50 ou 1200,50. », rien de changé ; seul un champ vidé efface. Champs texte au clavier
  décimal, réaffichés avec une virgule.
  Relecteur NO-GO (deux e2e attendaient l'ancien message : alignés) puis GO ; testeur VERT (en-US et fr-FR
  identiques) avec une réserve corrigée : « 4 50 » était lu 450 → espaces seulement entre groupes de trois
  chiffres, un seul « € ».
- [avocat-utilisateur] Passe du 2026-12-25 (4 h), PR #118. La PROCHAINE notée : dans la fiche, « Corriger le prix » ne
  s'enregistrait qu'au bouton ; taper 4,50 puis fermer la fiche ou valider au clavier perdait le prix sans un mot
  (le montant investi des classeurs, lui, s'enregistre seul). Le prix tapé s'enregistre désormais en quittant le
  champ, à la fermeture de la fiche et par Entrée, sans redessiner la fiche (le toucher sur « × » n'est pas
  avalé) ; champ vide : rien d'effacé ; saisie invalide : le message d'avant ; un seul « Prix enregistré » avec le
  bouton. Écartés (avocat) : position dans une extension après Échanges, filtre conservé entre extensions.
  Relecteur NO-GO puis corrigé : fermer la fiche SANS rien taper réécrivait la valeur affichée — un prix changé
  ou retiré ailleurs (autre onglet, synchro) était écrasé ou ressuscité → seule une saisie de l'utilisateur
  s'enregistre ; saisie illisible (« - », « 4..5 ») : le message au lieu d'une perte muette ; « Revenir au prix du
  marché » apparaît aussitôt.
- [architecte vs avocat-utilisateur] Passe du 2026-12-25 (2 h), PR #117. L'architecte a REPRODUIT (vrai sw.js, faux cache
  et réseau) une faille du hors-ligne d'abord : le service worker mettait en cache TOUTE réponse — une panne du
  serveur (503) devenait la page de l'app et ses scripts une fois hors ligne, et un autre fichier ouvert dans la
  portée (README.md) remplaçait l'app. L'avocat proposait : dans la fiche, « Corriger le prix » ne s'enregistre
  qu'au bouton — Entrée ou fermer la fiche perd le prix tapé, sans un mot (le montant investi des classeurs, lui,
  s'enregistre seul) → PROCHAINE. Retenu le service worker (invariant hors-ligne). Seule une vraie page de l'app
  (racine ou index.html, 2xx) remplace la copie hors ligne ; scripts et données : seulement 2xx ; erreur 5xx →
  la dernière bonne version. Tests `tests/sw.test.js` (le vrai sw.js dans `node:vm`, rouges 3/3 avant). Mineur
  relevé : `signup` absent de `FEATURES` (js/admin.js), aux idées.
  Relecteur GO ; testeur VERT avec le vrai service worker (Chromium, sous /pokemon/) : 503 puis hors ligne →
  l'app (main : « ERREUR 503 ») ; README ouvert puis hors ligne → l'app. Restent, préexistants : un portail
  captif qui répond 200 à l'URL de l'app remplace encore la copie ; une mise à jour installée pendant une panne
  purge l'ancienne coquille (`install` tolère les échecs, `activate` supprime) ; 403/429 non rattrapés.
- [avocat-utilisateur vs testeur] Passe du 2026-12-25 (0 h), PR #116. En tête : le calendrier laissé ouvert à minuit
  (testeur). L'avocat le juge de très faible valeur (il faut garder la page à l'écran à minuit ; rouvrir suffit) →
  reste aux idées. Retenue son alternative : je descends dans la frise, « Ouvrir l'extension », Précédent → retour
  tout en haut (`render` faisait `scrollTo(0)` à chaque arrivée), il fallait redescendre chercher la suivante.
  La position de lecture est relevée en continu sur le calendrier et rendue au retour (le temps de la séance) ;
  1re visite et changement de pays affiché : en haut, comme avant. Aucun changement visuel. Rendue à toute arrivée
  sur le calendrier pendant la séance (menu « Plus » compris). Testeur ROUGE puis corrigé : des logos
  introuvables (hors ligne) disparaissent après coup ; un scrollY rendu tel quel tombait jusqu'à 782 px à côté →
  carte repère et sa hauteur à l'écran, recalée tant que la page change de hauteur (3 s, sauf geste). E2e
  descendu aux deux tiers, logos absents (ancienne version : 714 au lieu de 346 ; 0 échec sur 5 après).
  Relecteur NO-GO puis corrigé : retirer le calendrier du document déclenche l'observateur ; repartir pendant le
  recalage faisait défiler la page suivante à la position du calendrier → le recalage s'arrête dès que la page
  n'est plus affichée (e2e : Classeurs restée en haut) ; arrivée directe : `render()` sans l'événement en argument.
- [architecte] Passe du 2026-12-24 (22 h), PR #115. Calendrier : le compte à rebours de la prochaine sortie arrondissait
  une DURÉE au jour supérieur ; au changement d'heure (fin octobre) il disait « dans 14 jours » quand la frise
  disait J-13 pour la même sortie. `CalendarKit.daysUntil(date, now)` compte les jours de calendrier, comme la
  frise ; « Aujourd'hui » / « Demain » / « dans N jours » en découlent. Test en Europe/Paris (processus fils : la
  CI tourne en UTC, où le défaut est invisible). Petit (affichage seul) : fait après la fiche des classeurs,
  priorisée par l'architecte lui-même (donnée synchronisée). Relecteur GO, testeur VERT (au navigateur, horloge
  figée en Europe/Paris : 13 jours / J-13, Demain / J-1, Aujourd'hui). Restent (préexistants, aux idées) : page
  laissée ouverte à minuit et `countdown` devenu inutilisé.
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (20 h), PR #114. Deux candidats : la fiche des classeurs (avocat) et
  le compte à rebours du calendrier (architecte). L'architecte lui-même tranche pour la fiche : donnée synchronisée
  et persistée, le calendrier n'est qu'un affichage. Une carte cochée depuis sa fiche hors extension (classeur,
  « Voir les pages », `current` nul) n'écrivait ni nom ni image : « sv01-004 » sans image dans « À échanger », la
  liste copiée et l'historique. `openCard` construit désormais la fiche dès que TCGdex a rendu la carte (même si
  son prix échoue), jamais la fiche de secours hors ligne ; extension PROPRE de la carte et nom « Collection
  Classique » des reprints (comme le scanner) ; `setOwned(id, val, fiche)` ne l'utilise que sans carte de
  l'extension affichée. Rien n'est écrit à la simple ouverture. Limite : hors ligne, toujours sans fiche (assumé) ;
  reprint non couvert en e2e (aucun dans les données de test).
  Relecteur NO-GO puis corrigé : (1) carte sans image dans la langue (l'anglaise existe) : la fiche avait son
  extension, donc le rattrapage à l'ouverture de l'extension ne la complétait plus jamais → `ficheIncomplete`
  complète aussi une image manquante ; (2) décocher puis recocher depuis le classeur : la fiche ouverte écrasait
  celle gardée au décochage (image retenue perdue) → la fiche gardée gagne. E2e « fiche prise hors extension ».
  Explorer aligné. Testeur ROUGE sur le test (il appelait le vrai TCGdex) ; corrigé, il devenait intermittent à
  cause d'un bug PRÉEXISTANT : quitter un classeur pendant le chargement de ses prix le redessinait par-dessus la
  page suivante (`ui.id` reste posé en partant) → rendus d'arrière-plan et chargement conditionnés à l'adresse
  (`affiche`, js/binder.js) ; e2e « quitter un classeur pendant le chargement de ses prix » (rouge 3/3 avant,
  0 échec sur 8 répétitions après).
  Relecteur : même garde sur « Actualiser les prix » de la valorisation (rendu après un `await`). Reste : des
  cartes demandées deux fois quand on revient pendant le chargement (22 requêtes pour 18 cartes), préexistant.
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (18 h), PR #113. L'architecte a REPRODUIT sur l'API réelle : la
  recherche de cartes de l'accueil envoie le texte tel quel, or TCGdex mélange « ' » et « ’ » selon les
  extensions (« d'Alola » : 39 cartes, « d’Alola » : 103 autres) et écrit « œ » (« coeur » : aucune). Un iPhone tape
  « ’ » par défaut : des dizaines de cartes manquaient sans un mot. Et `rankCardsByName` (fold) écartait « N’s
  Zoroark » ↔ « N's Zoroark ». L'avocat proposait : une carte cochée depuis un classeur (fiche, `current` nul)
  n'enregistre ni nom ni image (`ownedMeta`) : « sv03-025 » sans image dans « À échanger » jusqu'à la réouverture
  de son extension. Retenu l'apostrophe (plus fréquent, pur et testable) ; la fiche des classeurs passe en tête
  des idées. `CardfolioCore.nameVariants` (texte, deux apostrophes, forme « œ », 4 au plus) pour les requêtes de
  l'accueil ; `rankCardsByName` compare avec `searchFold`. Écarté pour l'instant : le scanner et Explorer
  (`findPokemon`), même mécanisme, à étendre si le besoin se confirme. Secondaire relevé par l'architecte
  (calendrier, Europe/Paris) : le 24/10 à 00 h 30, « dans 14 jours » pour le 06/11 alors que la frise dit J-13
  (`countdown` arrondit la durée, pas les jours) → idées.
  Testeur ROUGE puis corrigé (relecteur l'avait signalé) : une seule variante injoignable faisait tout rejeter
  (`Promise.all`) → « il faut une connexion » et 0 carte alors que l'autre avait répondu → `allSettled`, le message
  seulement si rien n'est trouvé ; e2e « une variante injoignable ».
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (16 h), PR #112. L'architecte n'a reproduit AUCUN défaut de données
  (20 000 scénarios de synchro à 3 appareils : cartes, prix perso, priorités, classeurs — aucune divergence ;
  import/restauration et classeurs relus) ; piste faible non reproduite : `pk.binderHist` réécrit par un 2e onglet
  (graphique local seulement). Retenue la friction de l'avocat : accueil, je cherche « Dracaufeu », j'ouvre une
  carte, Précédent → champ vide et retour en haut, il fallait retaper pour la carte suivante. Désormais l'accueil
  quitté retient sa recherche et sa position (mémoire de la séance) ; au retour, le texte revient sans focus (pas
  de clavier), les résultats se redessinent et la position est rendue une fois les cartes trouvées affichées —
  sauf si l'utilisateur a défilé ou tapé entre-temps. Écartés : garder la recherche après fermeture de l'app, les
  filtres d'extension ; « ✓ Je l'ai » sur les vignettes (design, ci-dessous). Relecteur NO-GO puis corrigé :
  « l'utilisateur a-t-il défilé ? » se jugeait en comparant scrollY, mais le navigateur le décale lui-même
  quand les cartes naissent au-dessus de la vue (ancrage) → on abandonnait, vue décalée de leur hauteur
  (e2e : 1890 au lieu de 1614) ; désormais seul un vrai geste (doigt, molette, clavier) l'annule.
  Limites connues : tirer la barre de défilement d'un ordinateur avant l'arrivée des cartes n'est pas vu comme
  un geste (ramené à la position d'avant, une fois) ; tout retour à l'accueil dans la séance (pas seulement
  Précédent) retrouve la recherche — voulu.
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (14 h), PR #111. Backlog vide de travail autonome : chacun a cherché.
  L'architecte a REPRODUIT une perte : un échange terminé dont la réponse « appliqué » se perd (coupure après
  validation serveur) n'entrait jamais dans la collection — `autoApply` croyait à « appliqué ailleurs » et plus
  aucun bouton ne permettait de le refaire. L'avocat proposait « ✓ Je l'ai » sur les cartes de la recherche de
  l'accueil (friction réelle, l.1718-1719) → changement visible : accord design du propriétaire, noté ci-dessous.
  Retenue la perte. Note locale `pk.tradePending` (compte:échange) posée avant l'appel ; refus « not allowed » →
  oubliée ; coupure → gardée ; au passage suivant, après synchro, `CardfolioCore.tradeRecovery` : serveur
  « appliqué » + cartes inchangées → appliqué ici une fois ; cartes changées → oublié et message « vérifie ».
  Découvert en e2e : au démarrage, deux chargements lançaient `autoApply` en parallèle (le 2e effaçait la note
  du 1er) → un seul passage à la fois. Limite : un autre appareil qui l'a appliqué sans avoir encore synchronisé
  pourrait l'appliquer aussi (même résultat attendu par carte), ou des cartes revenues exactement à l'état noté.
  Relecteur NO-GO puis corrigé : après la réponse perdue, la liste locale périmée montrait encore « Mettre à jour
  ma collection » ; le clic recevait « not allowed » et effaçait la note. Second NO-GO : sur une liste périmée
  (mon autre appareil l'avait appliqué et synchronisé), on notait un état DÉJÀ échangé, et une coupure faisait
  appliquer une 2e fois → la liste des échanges est RELUE après la synchro, avant toute note (un appareil marque
  le serveur avant d'envoyer sa collection) ; un refus efface simplement la note ; passage verrouillé entre
  onglets (Web Locks, si disponible). E2e « liste périmée » et « déjà appliqué par mon autre appareil » (2 → 1).
  Relecteur GO ; restent (à reprendre si un cas réel se présente) : deux échanges partageant une carte dont la
  réponse du 1er s'est perdue → « changed » et message de vérification au lieu d'appliquer ; un appel réseau
  bloqué garde le verrou des autres onglets jusqu'à son expiration.
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (12 h), PR #110. Fiche : « − » puis « + » sur la quantité perdait
  l'état propre du dernier double (« PL ») et, quand tout était proposé, le nombre à l'échange. Retenu : « + »
  juste après « − » (aucune autre retouche, fiche ouverte) rend l'exemplaire à l'identique, un par un dans l'ordre
  inverse ; sinon « + » ajoute un exemplaire « comme le 1er » comme avant. Logique pure `CardfolioCore.stepQty`
  (pile locale à la fiche, oubliée à la fermeture, à la synchro qui rouvre la fiche, ou dès qu'une retouche rend
  la comparaison fausse). Avocat : le dire au « − » quand l'exemplaire avait un état propre ou était à l'échange
  (« 3e exemplaire retiré (PL, à l'échange). « + » le remet. »), et au « + » qui le rétablit ; sinon silence.
  Écartés : garder l'état dans `x` au-delà de q (format synchronisé, les anciennes versions le couperaient, et
  `t` ne serait pas rendu — architecte) ; demander « lequel retirer ? » à chaque « − » (un toucher de plus pour
  tous — avocat ; à revoir si des collectionneurs veulent retirer un double précis).
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (10 h), PR #109. « Annuler » après « Tout cocher » (proposé par
  l'avocat ; l'architecte n'a reproduit aucune perte plus prioritaire). Retenu avec leurs retouches : 30 s au lieu
  de 10 (le bouton est dans « Actions », qui se referme), toast « Pour annuler : « Actions », puis « Annuler » »,
  double toucher ignoré (le bouton apparaît sous le doigt, aussi après « Tout décocher »), annulation des cartes
  du geste même masquées par un filtre, oubli du geste après une synchro (`collectionReplaced`), détails d'avant
  remis en réserve (`retiredCards`). « Inchangée » = aucune entrée dans `items` (exemplaires, état, échange) ; la
  fiche automatique (nom, image) ne compte pas : écarté la comparaison de `ownedMeta` (rafraîchie en silence).
  Logique pure `CardfolioCore.undoCheckAll`, testée avec la propagation par la synchro. Écarté pour l'instant :
  « − » puis « + » sur la fiche (réel selon l'avocat, une seule carte, réparable en deux gestes).
  Relecteur NO-GO puis corrigé : une carte reprise à la main (case, fiche, scanner) restait dans le lot — « Annuler »
  retirait une carte décochée puis recochée, ou ressuscitait après « Tout décocher » une carte cochée puis
  décochée → `oublierDuLot` la sort du geste, le compte du bouton suit. Limite : un redessin complet de la page
  (mode de prix, autre extension) fait disparaître « Annuler » avant 30 s, comme avant.
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (8 h), PR #108. L'architecte a reproduit la troncature des
  classeurs au-delà de 200 feuilles : format 1×1 (atteignable à la poignée) 450 → 400 cartes, recto seul 900 → 800,
  ajout ou bac vidé dans un classeur plein : rien ajouté, création de 4 000 cartes en 3×3 → 3 600 — sans un mot.
  L'avocat proposait « Annuler » après « Tout cocher » (erreur rare mais coûteuse, ci-dessous) → retenue la perte.
  Plutôt que refuser (six appelants, nouveaux messages) : un classeur peut DÉPASSER 200 feuilles quand son contenu
  l'exige (`js/binder.js` : `dims`, `sheetsFor`, `setSheets`, `create`) ; la saisie reste bornée à 200, un nombre
  hostile aussi. Limite : un appareil resté sur l'ancienne version retronque un tel classeur à la lecture (perte
  déjà existante aujourd'hui). Testeur ROUGE puis corrigé : la borne suivait la longueur des pochettes, vides
  comprises (lien forgé de 475 octets → 28 800 feuilles) → elle suit la dernière pochette OCCUPÉE ; relecteur :
  feuilles annoncées ≠ feuilles réelles (225 pour 200) → alignées. Restent : le champ « Feuilles » (`max=200`)
  au-delà de 200 et une carte forgée en position 57 599 (borné, 57 600 pochettes).
- [architecte] Passe du 2026-12-24 (6 h), PR #107. La PROCHAINE notée : textes mal formés. Mesuré sur PostgreSQL 16 :
  `jsonb` refuse une moitié de paire de substitution (valeur ou clé) et `\u0000` → `saveCollection` échouerait
  sans fin (rien ne partirait plus). Entrées possibles : lien de partage forgé, import JSON, ancienne donnée.
  L'avocat le jugeait très improbable pour un vrai utilisateur (la saisie ne coupe pas un emoji) mais sans
  objection. Livré : `wellFormed` (`js/core.js`, testé) — moitié isolée → U+FFFD, nul retiré, clés comprises, même
  objet si rien à réparer ; appliqué au document fusionné dans `sync()` (réparation enregistrée), au journal
  d'usage, au motif de signalement, aux listes publiées et aux propositions d'échange. Relecteur NO-GO sur la 1re
  version : un « lookbehind » d'expression régulière cassait TOUT `js/core.js` sur Safari iOS < 16.4 → réécrit sans,
  et un test refuse le lookbehind dans `js/*.js`. Limites (testeur) : une clé abîmée qui, réparée, rejoint une
  clé existante l'écrase (théorique : identifiant forgé) ; ~50 ms par synchro à 20 000 cartes ; appels de
  `trade.js` et `logEvents` non testés en e2e.
- [avocat-utilisateur vs architecte] Passe du 2026-12-24 (4 h), PR #106. L'avocat a mesuré au scanner, saisie à la main
  (caméra refusée, boutique) : « Pikachu » → « Oui, je l'ai » → le champ garde « Pikachu » ; taper « Mew » donne
  « PikachuMew » → « Aucune carte trouvée » (à chaque carte après la première). L'architecte proposait de réparer
  les textes mal formés (demi-emoji, `\u0000`) qui bloqueraient la synchro : grave mais très improbable (l'avocat a
  mesuré que la saisie ne coupe pas un emoji) → en second. Livré (`index.html`) : après un ajout issu d'une saisie,
  le champ se vide s'il n'a pas changé ; une proposition de la caméra n'y touche pas ; pas de clavier rouvert ;
  après « Non », le texte reste.
- [avocat-utilisateur + architecte] Passe du 2026-12-24 (2 h), PR #105. Lien de partage d'un classeur ajouté deux fois →
  deux copies indiscernables (mesuré). L'architecte rappelait que la troncature à 200 feuilles est plus grave mais
  quasi théorique ; d'accord pour le lien cette passe. Désaccord sur « identique » : l'architecte voulait le même
  nom et les mêmes couleurs ; retenu l'avocat — même format et mêmes cartes aux mêmes places (non vide), nom et
  couleurs ignorés (une copie renommée reste « la tienne »). Livré : `receiveShared` (`js/binder.js`, testé) —
  déjà là : « Tu as déjà ce classeur : « X » » et on l'ouvre, rien n'est écrit ; homonyme différent : « Nom (2) ».
  Le message de partage ne compte plus le bac (comme le lien). Écarté : changer le texte et le bouton de la page
  de lecture avant le toucher (« Voir mon classeur ») — suite possible. Relecteur NO-GO / testeur ROUGE : « Nom (2) »
  coupait un emoji en deux (refusé par PostgreSQL → plus aucune synchro) — aussi dans `normalize`/`create`, antérieur
  → `cutText` partout (testé) ; une feuille vide ajoutée ne compte plus dans « identique ».
- [testeur] Passe du 2026-12-24 (0 h), 2e évolution, PR #104 : trouvé par le testeur en vérifiant #103 — la couverture et le
  fond en photo d'un classeur ne s'affichaient JAMAIS : `url("data:…")` à l'intérieur d'un attribut `style="…"`
  coupait l'attribut (original comme copie, liste comme classeur ouvert). Livré : `cssUrl` (`js/binder.js`) —
  l'URL entre apostrophes, guillemets, apostrophes, barres obliques inverses et retours à la ligne encodés. Rétablit
  ce que l'utilisateur a choisi (aucun nouveau style) ; e2e sur le style calculé (rouge avant). Testeur ROUGE puis
  corrigé : « &#39; » est décodé par le HTML avant le CSS → `&` et `\f` encodés aussi, e2e d'injection.
- [architecte vs avocat-utilisateur] Passe du 2026-12-24 (0 h), PR #103. Classeurs. L'architecte classait d'abord la
  troncature à 200 feuilles (seule perte réelle de cartes d'un classeur, mais au-delà de 1 600 à 3 600 cartes ; le
  correctif touche six appelants) ; l'avocat d'abord le lien de partage ajouté deux fois (fréquence supposée, sans
  perte). Tous deux plaçaient les photos en 2e : mesuré, petit et sûr → retenu. Livré : `imageKeys`
  (`js/binder.js`, testé) — « Dupliquer » copie couverture, fond et pages (stockage plein : copie gardée, « sans
  toutes ses images », dit) ; « Supprimer » retire toutes les photos du classeur (les pages restaient). Restent
  (relecteur) : un classeur supprimé par synchro ou depuis un autre appareil laisse ses photos ici ; l'onglet voisin
  ne voit les photos copiées qu'au rendu suivant ; pas d'e2e « stockage plein » pour la duplication (vérifié à la
  main par le testeur). Trouvé par le testeur, antérieur : couverture et fond en photo ne s'affichent JAMAIS
  (`url("data:…")` dans un attribut `style="…"` le coupe) → PR suivante.
- [avocat-utilisateur vs architecte] Passe du 2026-12-23 (22 h), PR #102. L'avocat a mesuré : extension ouverte sans prix
  connus (hors ligne, ou pendant le chargement) → « 0,00 € coût des manquantes » ; 2 prix sur 3 inconnus → « 2,00 € »
  sans avertissement (on croit pouvoir finir l'extension pour 2 €). L'architecte proposait la copie de classeur qui
  perd ses photos (l'original reste intact, moins grave) → retenue la vérité des prix. Livré : `priceKpis`
  (`js/core.js`, testé) — « — » quand aucune manquante n'a de prix (et pour la valeur sans aucun prix possédé) ;
  somme partielle → « manquantes · 2 sans prix ». Textes seulement, dans les éléments existants. Un prix perso
  à 0 € compte comme connu (relecteur). Reste : « valeur · 0/4 prix » ignore les prix perso (antérieur).
- [avocat-utilisateur + architecte] Passe du 2026-12-23 (20 h), PR #101. La PROCHAINE notée : profil existant, serveur
  injoignable au démarrage → « Choisis un pseudo » / « Créer mon profil » (création qui échouerait en « pseudo
  déjà pris »), jamais redemandé. Livré (textes de l'avocat, conception de l'architecte) : `loadProfile` garde ce
  qu'il savait en cas d'échec ; `relireProfil` (`js/cloud.js`) redemande au retour du réseau, sur l'app, à
  l'ouverture d'un écran qui en a besoin (un seul à la fois, ignoré si le compte a changé) ; textes « Ton profil
  ne se charge pas pour le moment… » dans Partenaires / Propositions, Ce qu'il me manque, Mon compte (sans
  formulaire), mise en échange ; plus de « Créer mon profil pour proposer un échange ». « Créer mon profil »
  reste quand le serveur a répondu « pas de profil ». Profil d'un autre compte effacé à la connexion (et réponse
  tardive d'un autre compte ignorée) ; pages partenaire / partagée redessinées au retour du profil (testeur et
  relecteur). Limites : `details` et `isAdmin` pas relus ; profil finalement absent : la fenêtre « complète ton
  profil » ne s'ouvre qu'au clic ; le redessin d'une page partagée remonte en haut et recompte la visite.
- [avocat-utilisateur vs architecte] Passe du 2026-12-23 (18 h), PR #100. L'avocat avait mesuré le pseudo réclamé à tort
  (profil injoignable). En le reproduisant, l'architecte a trouvé pire, silencieux et visible des partenaires :
  la publication des listes d'échange effaçait (1) les recherches d'une extension que TCGdex ne servait pas
  (503 → [doubles, recherches] = [1, 0] au lieu de [1, 3]), (2) les DEUX listes d'un appareil neuf dont la
  lecture du compte échouait ([0, 0]). Retenue d'abord la publication. Livré : `wantsToPublish` (`js/core.js`,
  testé) — une extension en échec ou incomplète garde ses recherches déjà publiées (relues avec
  `getUserLists(moi)`, sans les cartes possédées depuis ni les extensions exclues) ; si cette relecture échoue,
  rien n'est publié. `publishNow` (`js/trade.js`) attend une lecture réussie du compte depuis la connexion
  (`Cloud.lastSyncFrom`, remis à 0 à la connexion). Le profil injoignable reste en Idées (suivant). Limites
  (testeur, relecteur) : la garde exige une synchro entière (envoi compris) — envoi durablement en échec : rien
  publié ; une synchro du compte A encore en vol à la connexion de B pourrait réarmer la garde (lu, non
  reproduit) ; A puis B sur le même appareil : B publie aussi les cartes de A (fusion, antérieur).
- [architecte vs avocat-utilisateur] Passe du 2026-12-23 (16 h), PR #99. L'architecte a reproduit (Playwright) que
  « Restaurer » une sauvegarde en ligne, si la lecture du compte échouait, calculait sur une copie en retard et
  annonçait « Sauvegarde restaurée ✓ » sans avoir restauré : un autre appareil avait retiré Salamèche et ajouté
  Carapuce → après « restaurée », Salamèche toujours retirée et Carapuce gardée, ici et dans le cloud. L'avocat
  proposait le pseudo (ci-dessous, sans perte) → retenue la restauration. Livré (`js/cloud.js`) : comme
  `autoApply` (#91), une synchro dont la lecture a commencé après le clic est exigée, sinon « rien n'a été
  changé » ; si seul l'envoi échoue, le message le dit (« restaurée sur cet appareil, partira… »). E2e à trois
  phases (rouge avant, et sans le second essai de synchro). Testeur ROUGE puis VERT : même règle à l'envoi (une
  synchro de fond lancée avant faisait annoncer « partira au retour du réseau » à tort) → 4e phase, réseau lent.
- [avocat-utilisateur + architecte] Passe du 2026-12-23 (14 h), PR #98. Bouton Précédent du navigateur (ou geste de
  l'iPhone) avec une fiche ouverte : la page derrière revenait à l'accueil, la fiche restait par-dessus (mesuré ;
  pareil pour le scanner, la vue en grand, la connexion). Les deux d'accord pour l'option B : fermer à la
  navigation. Restreinte après le relecteur (une 1re version fermait toutes les fenêtres : Précédent pendant la
  relecture d'une page scannée ou dans une proposition d'échange perdait le travail sans prévenir) : seules la
  fiche d'une carte et sa vue en grand se ferment (`index.html`, à côté de `route`) ; une fiche ouverte par le
  code juste après un changement d'adresse reste (adresse notée à l'ouverture). Les fenêtres de travail
  (scanner, échange, classeurs, impression, connexion) restent comme avant. Cas limite (testeur, très
  improbable) : historique de valeur laissé ouvert, Précédent, puis une carte touchée : la fiche réutilise la
  fenêtre déjà ouverte, garde l'adresse de l'historique et ne se ferme pas au Précédent suivant (piste :
  `dlg.dataset.page = location.href` dans `openCard`). Non testés : historique, mentions légales, impression
  restés ouverts (voulu).
  Écartée : l'option A (une étape d'historique par fenêtre, Précédent ne ferme que la fenêtre) — risque d'étapes
  fantômes et de conflit avec Chrome Android, qui ferme déjà la fenêtre au geste retour (supposé, à vérifier sur
  le téléphone du propriétaire). Limite : Précédent change toujours de page (la fenêtre se ferme en même temps).
- [architecte] Passe du 2026-12-23 (12 h), 2e évolution, PR #97 : l'import connecté (reproduit en e2e par l'architecte).
  Importer une vieille sauvegarde (1 exemplaire, prix 5) écrasait dans le cloud ce qu'un autre appareil avait
  saisi depuis et que celui-ci n'avait pas encore reçu (5 NM, 2 à échanger, prix 40). Livré, plus simple que la
  piste notée : `importStamp` (`js/core.js`, testé) — ce que l'import ajoute ou complète est daté du fichier
  (borné à maintenant) ; une entrée qui avait déjà un tampon ici passe juste après lui (une carte retirée ici
  revient ; une saisie plus récente ailleurs l'emporte). `Cloud.importAt` (`js/cloud.js`), appelé par l'import ;
  classeurs : règle existante. Limite : une carte retirée AILLEURS après l'export, retrait pas encore reçu ici,
  reste retirée (l'import se refait après synchro) — y compris sur un appareil neuf qui importe AVANT de se
  connecter, alors que le message l'annonçait ajoutée (testeur) ; compte resté au format d'avant la fusion
  carte par carte (sans tampons) : une carte importée plus ancienne que sa date est retirée (relecteur, Node) ;
  stockage plein sur toutes les écritures : l'import est daté de maintenant (comme avant). Couverture à
  ajouter : e2e des étoiles importées, import sans date, import sans ajout suivi d'une saisie.
- [avocat-utilisateur vs architecte] Passe du 2026-12-23 (12 h), PR #96. L'avocat a mesuré que la recherche d'une
  extension ignorait le numéro tel qu'il est imprimé : la grille affiche « 001/4 », mais « 001/004 », « 1/4 »,
  « #001 » ou « pikachu 001 » → « Aucune carte ne correspond ». Livré : `cardMatches` (`js/core.js`, testé) —
  chaque mot doit se retrouver dans le nom, l'extension ou le numéro ; numéro sans zéros de tête, partie après
  la barre ignorée (« tg01 » = « TG1 »). L'architecte proposait l'import connecté (ci-dessous, reproduit, plus
  rare : seulement si l'appareil n'a pas encore reçu ce qu'un autre a saisi) → en second.
- [architecte] Passe du 2026-12-23 (10 h), 2e évolution, PR #95 : la PRIORITÉ notée à la 1re. Un appareil jamais
  synchronisé écrasait le détail des cartes du compte (cocher sur un téléphone neuf une carte déjà au compte,
  ou importer une vieille sauvegarde, avant de se connecter : 5 exemplaires NM, 2 à échanger, prix 40 → 1
  exemplaire, prix 5). Plus simple que la piste de l'architecte (tampon « ajout » et départage) : `yieldToAccount`
  (`js/core.js`, testé) — à la première synchro qui suit une connexion PAR LE FORMULAIRE, sur un appareil qui
  n'a jamais fusionné avec ce compte, tout ce que le compte contient déjà l'emporte ; les ajouts de l'appareil
  restent. `js/cloud.js` : drapeau `cede` posé par le formulaire, marqueur `syncedWith` posé dès qu'une fusion
  est appliquée (avant l'envoi). Relecteur NO-GO sur une 1re version (marqueur posé après l'envoi, « session
  retrouvée = appareil connu ») : saisies hors ligne cédées après un jeton expiré, saisie annulée après un envoi
  raté, défaut revenu après une 1re synchro interrompue → corrigé, trois e2e. Limites : un appareil déconnecté
  depuis avant la mise à jour qui se reconnecte par le formulaire cède aussi (traité comme neuf) ; lien de
  récupération sur un appareil neuf : ne cède pas ; un seul compte mémorisé (A, déconnexion, saisies, B, puis
  retour à A : cède à A) ; tant que la 1re synchro échoue, les saisies faites connecté sur des cartes du compte
  céderont aussi ; stockage plein pendant la 1re fusion (lu, non reproduit). Testeur ROUGE sur la 2e version :
  le bloc `#wantPrefs` abaissé effaçait les étoiles anciennes de l'appareil → bloc exclu, test rouge avant.
  Écarté pour l'instant :
  l'import pendant qu'on est connecté (lu, non reproduit).
- [avocat-utilisateur vs architecte] Passe du 2026-12-23 (10 h), PR #94. L'avocat a mesuré que la recherche exigeait les
  accents : « ecarlate », « evolution » → « Aucune extension trouvée » ; « salameche » dans une extension →
  « Aucune carte ne correspond » (alors que les suggestions de l'accueil, elles, les ignoraient : l'app paraît
  capricieuse). L'architecte proposait une perte de données plus grave mais plus rare et plus risquée à corriger
  (voir PRIORITÉ ci-dessous) → retenue d'abord la recherche (faible risque, tout francophone sur téléphone).
  Livré : `searchFold` / `textMatches` (`js/core.js`, testés : accents, casse, œ/æ, apostrophe courbe), utilisés
  par la recherche de l'accueil, de la liste des extensions, de la grille d'une extension et des deux
  sélecteurs de l'assistant de classeur. Écarté : la tolérance aux fautes de frappe (plus risquée, à part).
- [architecte + avocat-utilisateur] Passe du 2026-12-23 (8 h), PR #93. D'accord tous les deux, mesuré sous Node : une
  étoile (« je la cherche en priorité ») posée sur un appareil neuf avant de se connecter effaçait TOUTES les
  priorités et extensions exclues du cloud (la fusion gardait le bloc `wantPrefs` le plus récent en entier) ;
  un appareil en retard qui ajoutait une étoile ressuscitait celles retirées ailleurs. Livré (`js/core.js`,
  testé) : tampon par élément (`#want:p:<carte>`, `#want:x:<extension>`, pierres tombales), fusion élément par
  élément (`mergeWants`), sortie triée (stable), sans migration ; anciennes données sans tampon : addition.
  L'avocat voulait aussi « aucun écran nouveau » : rien d'affiché ne change. Limite : une version de l'app pas
  encore mise à jour fusionne encore par bloc jusqu'à son rechargement (et peut retirer une étoile ajoutée ici).
  Trouvé en route par le testeur (ROUGE) : le cloud (jsonb) réordonne les clés des objets, et `sameContent`
  comparait l'ordre des clés imbriquées → deux appareils se renvoyaient la collection sans fin (déjà vrai sur
  main pour les exemplaires `{ q, c, t }` ; la sortie triée des étoiles l'aggravait). Corrigé :
  comparaison canonique à toute profondeur, test qui simule l'ordre de jsonb (rouge avant).
- [avocat-utilisateur vs architecte] Passe du 2026-12-23 (6 h), 2e évolution, PR #92. Mesuré par l'avocat : extension
  jamais ouverte, réseau coupé → « Impossible de charger cette extension (Failed to fetch). », et l'erreur reste
  au retour du réseau (issue : repasser par l'accueil). L'architecte : pas de nouvel élément ni de style (sinon
  accord du propriétaire), une seule règle pour les trois messages. Livré : `messageChargement` (`js/core.js`,
  testé) — cause en français, nouvel essai seulement quand il a du sens (pas pour un 404) ; `index.html` :
  nouvel essai au retour du réseau (`online`) ou sur l'app (`visibilitychange`) si le message est encore
  affiché, jamais sur une page affichée. Mêmes règles pour « ces cartes » (Explorer) et la liste des
  extensions (« recharge la page » supprimé). Écarté : un bouton « Réessayer » (nouvel élément : design).
- [architecte vs avocat-utilisateur] Passe du 2026-12-23 (6 h), PR #91. L'architecte a reproduit une perte d'exemplaires
  (Playwright) : un échange terminé était appliqué sur la copie locale, en retard sur mes autres appareils (5
  Pikachu et 3 Carapuce saisis sur le téléphone, pas encore reçus → après l'échange : 1 et 1, ici et dans le
  cloud, sans message). L'avocat proposait plutôt le message « Impossible de charger cette extension (Failed to
  fetch) » sans nouvel essai au retour du réseau (mesuré, aucune perte) → retenue : la perte de données. Livré :
  `autoApply` (`js/trade.js`) synchronise d'abord, exige une synchro dont la lecture a commencé après
  (`Cloud.lastSyncFrom`), sinon attend le prochain passage sans marquer l'échange appliqué. Test e2e (rouge
  avant). Reste : une modification faite sur l'autre appareil mais pas encore envoyée peut encore être écrasée
  (« la dernière gagne », comme toute édition simultanée).
- [avocat-utilisateur vs architecte] Passe du 2026-12-23 (4 h), PR #90. L'accueil annonçait « 4/4 » (barre complète) ou
  « 5/4 » alors que l'extension compte 6 cartes avec les anglaises (mesuré par l'avocat). D'accord : compter les
  cartes connues (on peut les cocher sur la page de l'extension). Livré : `progressOf` (`js/core.js`, testé),
  par extension puis additionné (groupes : pas de double compte) — total = max(total officiel, cartes
  connues). Désaccord sur l'extension JAMAIS ouverte (pas de liste) avec plus de possédées que le total
  officiel : l'architecte proposait « 5/5 », l'avocat refuse un « complète » inventé et voudrait « 5 cartes »
  sans barre — changement d'affichage (accord du propriétaire) → laissé tel quel (« 5/4 »), noté en Idées.
- [architecte + avocat-utilisateur] Passe du 2026-12-23 (2 h), PR #89. D'accord tous les deux : la sauvegarde en ligne
  automatique (une par 20 h, 30 gardées) copiait la NOUVELLE version au lieu de l'ancienne lors de l'`upsert` de
  l'app (BEFORE INSERT puis BEFORE UPDATE) — une erreur du jour ne pouvait pas être annulée par « Restaurer ». Le
  test SQL n'exerçait qu'un `update` nu. Livré : garde en tête de `backup_collection` (si la collection existe,
  le passage INSERT ne copie rien ; le passage UPDATE copie l'ancienne version) ; test SQL par `upsert`, rouge
  avant. **Action du propriétaire** : réexécuter `supabase-setup.sql` dans Supabase (SQL Editor) ; les copies
  déjà faites ne sont pas réparées. Écartée cette passe : l'accueil « 4/4 complète » (suivante).
- [avocat-utilisateur + architecte] Passe du 2026-12-23 (0 h), PR #88 : restaurer une sauvegarde en ligne
  antérieure aux classeurs les SUPPRIMAIT tous (mesuré par le testeur), avec une confirmation qui promettait à
  tort « La version actuelle sera elle-même sauvegardée ». D'accord tous les deux sur le sens (option b) :
  restaurer sert à récupérer, jamais à supprimer un classeur — les cartes reviennent à la date, les classeurs
  sauvegardés reprennent leur version, les autres sont gardés. Livré : `restoreContent` (`js/core.js`, testé ;
  refuse une sauvegarde illisible), synchro avant restauration, confirmation exacte avec la date et le conseil
  d'exporter d'abord. Écartés : (a) ne garder les classeurs que si la sauvegarde n'en a aucun (supprimerait
  encore les plus récents) ; (c) forcer une copie avant restauration (non retenu à ce jour ; le déclencheur de copie a été corrigé à part, passe 2 h).
- [architecte vs avocat-utilisateur] Passe du 2026-12-23 (0 h), PR #87. L'architecte a trouvé une perte de données
  GRAVE (reproduite sous Node puis en e2e) : un échange terminé SUPPRIMAIT TOUS LES CLASSEURS des deux
  participants, sur tous leurs appareils — `js/trade.js` passait à `applyTrade` puis `replaceCollection` sa
  propre copie de la collection, sans les classeurs. L'avocat proposait l'accueil « 4/4 complète » alors qu'il
  manque des cartes (mesuré) → évolution suivante. Tranché : la perte de données d'abord. Livré : l'échange
  part de la collection ENTIÈRE (`Cloud.collection`) ; e2e d'échange complet avec un classeur chez chacun
  (rouge avant — c'est lui la preuve) ; unitaire `applyTrade` + `stampChanges` (contrat, vert déjà avant).
  Limite : les classeurs déjà perdus par des échanges passés ne reviennent pas (une sauvegarde cloud
  antérieure peut les rendre, mais ramène aussi les cartes).
- [avocat-utilisateur vs architecte] Passe du 2026-12-22 (22 h), PR #86, 2e partie de la progression sur réseau lent.
  Désaccord : l'architecte voulait insérer sur place les cartes anglaises arrivées en retard ; l'avocat a
  vérifié qu'elles ne sont PAS forcément en fin de grille (reclassées par numéro) → elles bougeraient sous le
  doigt. Tranché pour l'avocat (le plus sûr) : à l'arrivée, rien ne bouge ; la version complète remplace
  grille ET compteurs, ensemble, au prochain geste qui redessine (filtre, tri, recherche). Repris de
  l'architecte : fusion des deux langues en fonction pure (`withEnglish`, `js/core.js`, testée), un seul
  nouvel essai sans délai, rien hors ligne, rien si la page est quittée ; la progression (accueil) est
  corrigée dès l'arrivée (liste des extensions comprise). Au geste : fiches des cartes possédées complétées,
  prix des nouvelles cartes demandés (relecteur). Écarté : rendu automatique. Limites : sans geste, la page
  reste incomplète ; le sous-titre « N cartes officielles » et « Disponible hors ligne » ne suivent qu'à la
  réouverture ; une sous-extension dont l'anglais manque n'a pas de nouvel essai ; si un chargement de prix
  tourne déjà, les nouvelles cartes attendent la réouverture.
- [avocat-utilisateur vs architecte] Passe du 2026-12-22 (20 h), PR #85. D'accord sur la priorité : dans un classeur,
  « Annuler » après un renommage remettait l'ancien nom (mesuré par l'avocat : déplacer, renommer, Annuler →
  le déplacement ET le nom reviennent d'un coup). Désaccord sur le remède : l'avocat voulait faire du
  renommage une étape annulable ; l'architecte a vu plus large — couleurs, texture, couverture et montant
  investi, réglés sans instantané, étaient aussi écrasés par « Annuler ». Tranché pour l'architecte (corrige
  tout le défaut) : `popUndo` défait la disposition (cartes, bac, format, feuilles, couleurs de page) et
  reprend du classeur actuel nom, couleurs, texture, couverture et montant. Écarté (critère de l'avocat) :
  « un renommage seul rend Annuler actif » — Échap annule déjà avant validation. Couleurs de page : elles
  suivent les pages (restaurées), sauf si une palette ou « tout le classeur » les a effacées depuis
  l'instantané (plus aucune aujourd'hui et apparence changée) : l'effacement est gardé. Changer la seule
  couverture n'y touche pas (ROUGE du testeur sur une 1re règle trop large, vu aussi par le relecteur). Défaut
  antérieur corrigé au passage (testeur et relecteur) : ajouter une extension, ranger ou scanner une page
  vers le classeur ouvert ne prenait pas d'instantané → « Annuler » un geste d'avant faisait disparaître les
  cartes ajoutées (mesuré : 6 → 3) ; c'est maintenant une étape d'annulation. Limites : une couleur de page
  choisie à la main après un instantané, sans changer l'apparence, est encore annulée ; « tout le classeur »
  avec le MÊME fond efface les couleurs de page sans changer l'apparence → Annuler les ramène.
- [avocat-utilisateur + architecte] Passe du 2026-12-22 (18 h), PR #84, 1re partie (données) de la progression
  faussée sur réseau lent. D'accord sur le fond ; l'architecte a corrigé le plan (distinguer le 404 ; sans
  liste connue ne rien écrire ; ne pas toucher `learnedSets` ; trade.js doit quand même renvoyer les cartes) ;
  l'avocat exige, pour la 2e partie, un nouveau rendu qui ne bouge rien sous le doigt. Découpé en deux PR.
  Livré ici : `fetchSet` marque une extension `incomplet` quand une langue n'a pas répondu (pas sur un 404) ;
  `setIdsToSave` (`js/core.js`, testé) — lecture incomplète : liste jamais réduite ; les mémos de séance
  (scanner, échanges) gardent une extension incomplète 2 min seulement, puis la redemandent. ROUGE du
  testeur au 1er tour (et remarque du relecteur) : sans mémoire du tout, chaque filtre de « Ce qu'il me
  manque » réattendait le réseau (55 ms → 5,4 s, mesuré) → mémoire de 2 min, e2e rouge sans elle. Reste
  (2e partie, au backlog) : quand l'anglais arrive tard, mettre la page à jour sans rouvrir ; « Ce qu'il me
  manque » pendant la panne compte encore sans les cartes anglaises (comme avant).
- [testeur → architecte + avocat-utilisateur] Passe du 2026-12-22 (16 h), PR #83. Priorité du backlog, d'accord tous
  les deux (l'avocat : « une progression fausse se corrige à la réouverture ; un classeur fait main, non » ;
  probabilité estimée faible, < 1 ouverture sur 100) : une 1re synchro terminée avant le chargement de
  `js/binder.js` faisait supprimer un classeur du cloud. Livré (option de l'architecte) : le démarrage de la
  synchro (`js/cloud.js`) attend `DOMContentLoaded` (tous les scripts ont tourné) ; si le module des classeurs
  n'a pas pu charger, pas de synchro du tout (comme Supabase indisponible) plutôt qu'une perte. Écartée :
  copier `fromPrefs` dans `applyLocal` (duplication). Limite : un appareil déjà touché (tampon sans classeur)
  n'est pas réparé.
- [architecte vs avocat-utilisateur] Passe du 2026-12-22 (14 h), PR #82. L'architecte : l'import d'une vieille
  sauvegarde écrase dans le cloud un classeur créé ailleurs et pas encore reçu (perte définitive, tous
  appareils). L'avocat : sur réseau lent, la progression est faussée en boutique (mesuré, voir Idées).
  Tranché : la perte définitive d'abord (correctif pur, petit, testé unitairement), la progression ensuite.
  Livré : `stampChanges` (`js/core.js`) date un classeur JAMAIS vu ici (ni présent, ni pierre tombale) de
  son propre `updated` (borné à [1, maintenant]) au lieu de « maintenant » ; la fusion garde alors la
  version plus récente de l'autre appareil. Un classeur supprimé ici puis réimporté reste daté de
  « maintenant » (la restauration tient). ROUGE du testeur et remarque du relecteur, indépendamment : un
  défaut ANTÉRIEUR de `mergeCollections` effaçait la pierre tombale d'une préférence supprimée des deux côtés
  (la boucle ne parcourait que les valeurs) → un appareil resté hors ligne faisait ressusciter un classeur
  supprimé, et, avec ce changement, une restauration par import après deux synchros était perdue. Corrigé
  (pierres tombales des préférences gardées), test unitaire et e2e à deux appareils rouges avant. Limites :
  les pierres tombales déjà perdues ne reviennent pas ; une SUPPRESSION faite ailleurs et pas encore reçue
  l'emporte sur l'import (un second import restaure) ; la restauration d'une sauvegarde cloud passe aussi
  par cette datation ; les cartes ont le même défaut théorique (pas de date par carte).
- [architecte vs avocat-utilisateur] Passe du 2026-12-22 (12 h), PR #81, après la refonte #78 (tout changement
  visuel attend désormais l'accord du propriétaire : la boucle vise la logique). L'avocat plaçait d'abord la
  progression sous-comptée sur réseau lent, l'architecte le renommage d'un classeur. Mesuré par l'avocat :
  renommer avec Entrée (le geste courant) lève une erreur JavaScript, et Échap ENREGISTRE le nouveau nom.
  Tranché : le renommage d'abord (petit, sans changement visuel, erreur sur le geste courant). Livré : une
  seule fin (drapeau), Échap annule, rien n'est écrit si le nom n'a pas changé ici ni dans un classeur
  supprimé ailleurs. ROUGE du testeur au 1er tour (3 runs rouges sur 36) : un rendu d'arrière-plan
  (prix qui arrivent) pendant la saisie retirait le champ → erreur DOM et nom à moitié enregistré (défaut
  antérieur) → le rendu de fond attend la fin de la saisie. Entrée ignorée pendant une composition IME. Un
  bouton « Annuler » visible serait du design → non fait.
- [avocat-utilisateur vs architecte] Passe du 2026-12-22 (10 h), PR #80. La refonte #78 attend toujours l'accord du
  propriétaire : on évite ses lignes. L'avocat a mesuré une entorse au « hors ligne d'abord » : réseau coupé,
  copie de 3 jours sur l'appareil → accueil, extension et Échanges n'affichent que « Impossible de charger les
  collections » ; `getJSON` ignorait toute copie périmée, et le cache API du service worker était vidé à chaque
  version. L'architecte proposait l'import d'un classeur créé ailleurs (rare). Tranché : le hors-ligne d'abord
  (fréquent, invariant du projet), l'import ensuite. Livré : réseau absent ou serveur en panne (5xx) → la
  copie de l'appareil sert, même ancienne ; un 404 reste une erreur (repli anglais) ; en ligne, une copie
  ancienne est rafraîchie ; avec une copie, un réseau qui ne répond pas est abandonné au bout de 5 s (ouvrir une extension enchaîne 4
  appels : 20 s au pire — piste : afficher la copie tout de suite et rafraîchir en arrière-plan) ; 408
  et 429 traités comme des pannes passagères. NO-GO du relecteur au 1er tour : le cache API du service
  worker à nom fixe (pour survivre aux mises à jour) servait EN LIGNE des réponses (prix) vieilles de mois,
  retamponnées comme fraîches → retour au nom versionné. Limites : une extension jamais ouverte reste
  indisponible hors ligne ; ce que seul le service worker gardait (fiches) est perdu à chaque version.
- [designer-ux] 2026-12-22, PR #78 (fusionnée avec l'accord du propriétaire, étiquette `design-validé`) : refonte UX
  (`docs/ux/audit.md`). Lot 1, puis ses trois choix : recherche unique, vert = choisi, résumé des classeurs réduit
  (`docs/ux/decisions.md`). « Ce qu'il me manque » reste sous Échanges. Elle traite aussi l'idée « cases Je l'ai
  visibles à l'ouverture d'une extension » (actions regroupées dans un menu). Remarque du relecteur à traiter : le
  harnais (`scripts/ux/accord.js`) range `tests/e2e/helpers.js`, `fake-server.js` et `tests.yml` parmi ce qui exige
  l'accord du propriétaire, alors que `docs/ux/harnais.md` exclut les changements sans effet visuel.
- [architecte + avocat-utilisateur] Passe du 2026-12-22 (8 h), PR #79. Une autre session refond l'interface
  (PR #78 : `index.html`, `js/binder.js`, tests) : la refonte de l'en-tête d'extension (prévue) est
  reportée pour ne pas lui marcher dessus ; choisie, une évolution localisée. D'accord tous les deux :
  l'import d'une sauvegarde ÉCRASAIT un classeur de même identifiant (mesuré par l'avocat : « Mes
  préférées », 3 cartes → « Favoris », 1 carte) puis disait « Rien de nouveau », alors que le menu
  promet « sans rien retirer ni modifier » ; un classeur récupéré n'apparaissait qu'au rechargement.
  Livré : `importBinders` garde le classeur local (`kept`), l'import passe par `collectionReplaced`
  (écran redessiné, mémoires purgées), le message compte les classeurs récupérés et gardés ;
  `showDialog` n'est plus prise pour une fiche carte. Désaccord : l'architecte voulait aussi le
  renommage d'un classeur pendant une relecture ; l'avocat l'a écarté (rare, zone touchée par #78) → idées.
  Limite assumée : réimporter ne restaure pas un classeur modifié depuis (une copie « (importé) »
  dupliquerait à chaque import).
- [architecte vs avocat-utilisateur] Passe du 2026-12-22 (6 h), PR #77. Désaccord : l'avocat veut rendre visibles
  les cases « Je l'ai » à l'ouverture d'une extension (mesuré, 198 cartes, 390 × 844 : 1re case à
  920–964 px, barre du bas à 775 ; en-tête 69–315, filtres et actions 329–572). L'architecte a reproduit
  une perte SILENCIEUSE et définitive sans compte : deux onglets ouverts (ex. un lien partagé ouvert à
  côté) — cocher 001 dans B puis 002 dans A → `pk.owned` = {002} ; aucun écouteur `storage`, chaque
  onglet réécrit la clé entière depuis sa mémoire. Tranché : la perte de données d'abord. Livré : à
  l'événement `storage` d'une clé de la collection (ou des tampons), relecture de tout sans rien
  réécrire, mémoire de restauration vidée, nouveau rendu ; avec un compte, `Cloud.reloadLocal` reprend
  les tampons de l'autre onglet sans retamponner ni envoyer. NO-GO puis ROUGE au 1er tour (relecteur et
  testeur, indépendamment) : « Annuler » d'un classeur effaçait ce que l'autre onglet y avait rangé ; un
  classeur supprimé ailleurs laissait une page morte (erreurs JS) ; la fiche d'un partenaire était
  remplacée par la liste. Corrigé par un point d'entrée unique `collectionReplaced` (aussi pour la
  synchro, qui avait les mêmes trous) : mémoires des classeurs purgées, fenêtre de classeur fermée avec
  un message, retour à la liste si le classeur n'existe plus, fiche carte ouverte redessinée, fiche
  partenaire laissée telle quelle. Hors périmètre : la recherche perd le focus à la relecture ;
  « Annuler (N cartes décochées) » disparaît (sans danger) ; retour par le cache avant/arrière.
- [avocat-utilisateur] Passe du 2026-12-22 (4 h), PR #76 : sur l'accueil, « Dracaufeu » répondait
  « Aucune extension trouvée » (mesuré, et la réponse passait sous la barre du bas). Livré : sous le
  champ, « Un Pokémon ? Voir ses cartes : » + 3 pastilles au plus (`pokemonHints`, pur et testé :
  suffixes ex/V/VMAX/VSTAR/GX et « Méga » ignorés, rien sous 2 lettres ni pour un nombre, début de mot
  seulement, annoncé aux lecteurs d'écran, nouvel essai si la liste n'a pas pu se charger),
  un toucher ouvre ses cartes sans retaper. Sur téléphone, le champ monte en haut au toucher (le
  clavier cachait la suite). Écartés : un moteur de recherche de toutes les cartes (dresseurs,
  énergies), et (a)/(b) de l'avocat (case « Je l'ai » à 920 px, recherche loin au-dessus) — restent en idées.
- [architecte vs avocat-utilisateur] Passe du 2026-12-22 (4 h), PR #75. Désaccord : l'architecte veut d'abord
  fermer une perte de données (stockage plein + synchro), l'avocat veut la recherche d'un Pokémon depuis
  l'accueil (« Dracaufeu » → « Aucune extension trouvée », mesuré). Tranché : la perte de données
  d'abord (silencieuse, et elle efface la carte jusque dans le cloud ; reproduite sous Node puis en e2e),
  la recherche ensuite dans la même passe. Vérifié par l'architecte : DEUX chemins enregistraient
  `pk.stamps` sans la donnée — `stampNow` (une écriture réussie plus tard date aussi la clé qui a échoué)
  et `applyLocal` (carte reçue d'un autre appareil). Livré : `stampsToPersist` (`js/core.js`, testé) —
  une entrée restée ancienne sur l'appareil garde son ancien tampon enregistré, la mémoire et le cloud
  gardent le neuf ; au rechargement le cloud gagne. Repli limité aux clés en échec (`LS.failed`).
  Hors périmètre : plusieurs onglets ; une modification jamais écrite ni envoyée reste perdue (le
  message « mémoire pleine » le dit déjà).
- [avocat-utilisateur + architecte] Passe du 2026-12-22 (2 h), PR #74 : décocher UNE carte effaçait ses exemplaires,
  états et échange sans retour. D'accord tous les deux : mémoire de SESSION (jamais enregistrée) —
  recocher la carte rétablit ses détails (`retireCard`/`restoreCard`, purs et testés), message
  seulement s'il y en avait, avec où la retrouver si elle quitte le filtre. Écartés par l'avocat : une
  confirmation (friction à chaque retrait voulu ; mesuré : le défilement ne décoche pas) et un bouton
  « Annuler ». Mémoire vidée dès que la collection est remplacée (synchro, import) ; un scan ou
  « Tout cocher » ne restaurent pas.
- [avocat-utilisateur] Passe du 2026-12-22 (0 h), PR #73 : « Tout cocher » décochait en silence
  toutes les cartes affichées quand elles étaient déjà toutes cochées (mesuré : 20 → 0 d'un toucher,
  filtre « Je l'ai »). Le bouton dit maintenant « Tout décocher », demande confirmation (comme pour
  cocher), puis propose « Annuler » 10 s, qui remet exactement exemplaires, états et fiches.
- [architecte] Passe du 2026-12-22 (0 h), PR #72 : deux pertes de données mesurées ce cycle. 1) L'architecte :
  les caches réseau (`pk.set.*`, `pk.prices`) jamais purgés saturent le localStorage vers 35
  extensions ; ensuite la collection ne s'enregistre plus, sans un mot (vide au rechargement).
  Corrigé : `safeSet` (`js/core.js`, testé) libère les caches — jamais les données de
  l'utilisateur — et réessaie ; sinon un message le dit. 2) L'avocat : « Tout cocher » décoche en
  silence tout ce qui est affiché quand tout est déjà coché, et décocher une carte efface ses
  exemplaires sans retour possible → évolution suivante (confirmation + « Annuler »).
- [avocat-utilisateur + architecte] Passe du 2026-12-21 (22 h), PR #70 : d'accord tous les deux. Mesuré par
  l'avocat : toucher ☆ laissait le compteur « prioritaires » figé ; les étoiles se perdaient dans une
  liste de 20 000 px. Livré : compteur qui suit le geste, filtre « ★ Mes priorités (N) », coût estimé
  (« Environ X € … prix connu pour n sur N » ; un prix inconnu n'est jamais compté 0 — `priceTotal`
  testé), seuls les prix manquants chargés, « Copier la liste » copie la vue affichée. Écarté par
  l'architecte : la langue par exemplaire seule (aucun prix par langue ; tableau parallèle désaligné
  par `addCopy`, vérifié sous Node).
- [avocat-utilisateur + architecte] Passe du 2026-12-21 (20 h), PR #69 : la sauvegarde exportée ne contenait pas
  les cartes prioritaires ni les extensions masquées (`wantPrefs`) : changer de téléphone sans compte
  les perdait. Désormais exportées ; à l'import, les étoiles s'ajoutent. Désaccord tranché sur les
  exclusions : l'avocat voulait l'union, l'architecte les ignorer (exclure retire des cartes
  recherchées) → reprises seulement sur un appareil sans aucune préférence (le cas « nouveau
  téléphone »). Écartés : mode « Remplacer » (écraserait tous les appareils) et coût des prioritaires.
- [humain] 2026-12-21 : scanner une **page de classeur entière** (2 × 2, 3 × 3, 4 × 3) et la ranger telle
  quelle dans un classeur. Embarqué seulement après mesure sur des cartes jamais vues (`docs/scan-page.md`) :
  86–94 % de cartes justes sur une page bien photographiée, 0 erreur présentée comme sûre ; les cases
  douteuses attendent une confirmation. « Deux pages sur une photo » **écarté** (78 %, résolution trop faible).
  Suite possible : comparer une case illisible aux cartes de l'extension majoritaire de la page ; valider
  sur de vraies photos de classeurs.
- [humain] 2026-12-21 : **scanner en continu** (demande d'un utilisateur). Caméra ouverte, cartes reconnues
  à la suite sans toucher l'écran, avec prix, infos, « Nouvelle ! / Déjà ×n » et un « gling » (Web Audio,
  aucun fichier). Anti-répétition (une carte gardée devant la caméra n'est annoncée qu'une fois), liste de
  séance avec valeur totale, ajout carte par carte ou « Tout ajouter ». Vidéo de la séance (caméra + bandeau
  + son) en MP4/WebM haute qualité, téléchargée ou partagée, jamais envoyée. Logique pure dans `js/live.js`
  (tests/live.test.js) ; e2e avec fausse caméra Chromium et faux OCR (la vidéo figée sur 1 image a été
  attrapée par ffprobe puis verrouillée par un test). Suites possibles : micro dans la vidéo (commentaire),
  choix de la caméra avant/arrière, export de la liste de séance.
- [avocat-utilisateur + architecte] Passe du 2026-12-21 (18 h), PR #64 : feuilleter un classeur reçu par lien
  SANS le copier (avant : il fallait copier à l'aveugle). Lecture seule, du point de vue du donneur
  (masque transmis), sans prix ni écriture, flèches ‹ › au clavier. Écartée : l'extension du
  garde-fou #55 à l'action principale des fenêtres — mesurée par l'avocat, elle ne trouve aucun
  défaut et donnerait une fausse alerte sur l'inscription (long formulaire, défilement normal).
- [avocat-utilisateur + architecte] Passe du 2026-12-21 (16 h), PR #62 : les deux agents d'accord. Remesuré à
  390 × 844 : à l'ouverture du composeur d'échange, « Envoyer la proposition » était coupé (823–867 px) ;
  après « Accepter », « Échange fait » était sous l'écran (847 px). Corrigé : rangée « Annuler /
  Envoyer » collée en bas de la fenêtre (les réglages restent dans le flux), et les actions de la
  proposition ramenées à l'écran après une réponse. Le garde-fou #55 ne voyait pas ce cas (il contrôle
  la fenêtre, pas ce qui défile dedans). Le « ⚠ » du bouton compte a bien un nom (texte) : écarté.
- [testeur] Passe du 2026-12-21 (14 h), PR #61 : le test e2e de la PR #50 (« classeur sur
  téléphone… ») échouait parfois sous charge (repéré par le testeur, aussi sur `main`). Diagnostic
  ajouté au message d'assertion → boutons détachés (0 × 0) : `evaluateAll` mesurait des éléments
  remplacés par le redessin d'arrière-plan. Recherche et mesure dans un seul `page.evaluate` :
  0 échec sur 32 (3 sur 24 avant) ; contrôle négatif toujours rouge.
- [humain + architecte] Passe du 2026-12-21 (14 h), PR #60 : 1re tranche du « lien de partage d'un classeur »
  demandé par le propriétaire. Débat : l'avocat proposait « déplacer vers un autre classeur en un
  geste », mais son parcours comptait autant de touches qu'aujourd'hui (3) — écarté ; il classait
  le partage en tête de valeur mais le croyait impossible sans SQL. L'architecte a mesuré qu'un
  classeur de 360 pochettes tient dans un lien de ~1,3 Ko (fragment `#voir-…`, compressé, jamais
  envoyé à un serveur). Livré : « Partager » joint ce lien au résumé ; l'ouvrir montre un aperçu
  (format, « N / M cartes » du donneur) et propose « Ajouter une copie à mes classeurs ». Ne voyagent
  ni le bac, ni le montant investi, ni l'historique ; le lien reçu est traité comme non fiable.
- [architecte + avocat-utilisateur] Passe du 2026-12-21 (12 h), PR #58 : l'import d'une sauvegarde écrasait
  quantités, états, prix perso et fiches par ceux du fichier (`Object.assign`) ; la synchro les
  tamponnait « maintenant » et les propageait à tous les appareils (perte prouvée sous Node). Désormais
  fusion additive où le local gagne (`importBackup` dans `js/core.js`, testé), compte rendu honnête
  (« N nouvelles cartes ajoutées, M déjà dans ta collection ») et une ligne d'explication sous
  « Importer ». Écartés pour l'instant : un mode « Remplacer » (avec confirmation) et l'ajout des
  cartes prioritaires (`wantPrefs`) à l'export.
- [avocat-utilisateur + architecte] Passe du 2026-12-21 (10 h), PR #56 : débat. L'avocat proposait une liste de
  souhaits « Mes envies » ; l'architecte un export/import CSV. Constat : la liste de souhaits existe
  déjà (étoile « prioritaire » de « Ce qu'il me manque », synchronisée, utilisée par les échanges),
  mais n'était accessible que depuis l'onglet Échanges. Choix : « Je la cherche en priorité » dans la
  fiche d'une carte manquante + étoile sur sa vignette (`togglePriority` / `isPriority` testés dans
  `js/core.js`). Écartés : le CSV (aucune demande) et une 2e liste (doublon).
- [architecte] Passe du 2026-12-21 (8 h), PR #55 : garde-fou générique dans `defauts()`
  (`tests/e2e/a11y.test.js`) — sur chaque écran, fenêtres, popovers et barres d'action du classeur
  sont entiers à l'écran et non couverts (seules exceptions : sous une fenêtre modale, et la barre
  d'actions remplacée par celle de la sélection). Nouvelle étape « carte touchée, vue sans défiler » :
  le garde-fou repère le défaut de la PR #50 (rouge sur l'ancien `js/binder.js`).
- [avocat-utilisateur] Passe du 2026-12-21 (8 h), PR #54 : audit mesuré des écrans restants à 390 × 844. Les
  messages écrits sous le bouton touché tombaient hors de l'écran : erreur d'inscription et de « Mon
  compte » (`#acMsg`), échec d'envoi d'une proposition (`#sendMsg`), « PDF prêt » / échec de
  l'impression (`#prNote`). Ils sont amenés à l'écran au plus près. Le toast ne bloque plus les
  touchers sur la barre du classeur (`pointer-events:none`). L'architecte proposait un garde-fou
  générique dans `a11y.test.js` : fait dans la foulée.
- [avocat-utilisateur] Passe du 2026-12-21 (6 h), PR #53 : fiche carte sur 390 × 844, après
  « + » exemplaire, le résumé des doubles naissait sous le bas de la fenêtre (mesuré) ; il est amené à
  l'écran au plus près (`scrollIntoView({block:"nearest"})`), le « + » reste visible. Le guide des états,
  long par nature, est laissé tel quel (son début est visible ; on le lit en défilant).
- [avocat-utilisateur] Passe du 2026-12-21 (6 h), PR #52 : audit mesuré à 390 × 844 de « ce qui apparaît après
  un geste ». Défaut le plus grave : les messages (`toast`) étaient **recouverts par toute fenêtre
  modale** — une erreur de saisie de prix dans la fiche carte restait invisible. Correctif : popover
  logé dans la fenêtre ouverte (couche supérieure, non inerte, `role=status`). L'architecte a
  abandonné l'extraction de `mergeOrdered` (exécutée sur cas limites : aucun bug, aucun gain visible).
- [avocat-utilisateur] Passe du 2026-12-21 (4 h), PR #50 : sur téléphone (390 × 844), toucher une carte d'un
  classeur en édition affichait ses actions **hors de l'écran** (barre de sélection à 835 px, sous la
  navigation). Mesuré, puis corrigé : barre collée en bas comme la barre d'actions, astuce masquée sur
  mobile. Débat : l'architecte proposait d'extraire `mergeOrdered` vers `js/core.js` ; l'avocat a
  contesté (aucun gain visible) et la mesure lui a donné raison. Extraction gardée en idée.
- [avocat-utilisateur] Passe du 2026-12-21 (0 h), PR #48 : « N à ranger » ouvre « Ranger N cartes
  dans un classeur » (liste cochée, classeur existant choisi d'office, « Ajouter ») : 2 touches au
  lieu de ≥ 6 mesurées. « Un nouveau classeur » garde l'assistant.
- [relecteur/architecte] Passe du 2026-12-21 (0 h), PR #47 : la tabulation de la barre de navigation
  suit l'ordre affiché (Scanner déplacé dans le code, `order` CSS retirés) ; garde-fou en 390 et
  1280 px.
- [avocat-utilisateur] Passe du 2026-12-20 (22 h) : échanges vides (« Mes doubles », « Ce qu'il me
  manque ») : texte de débutant qui dit quoi faire et bouton « Ouvrir ma collection » (l'accueil
  est la seule entrée vers les extensions depuis #43). « Prêt à échanger » gardé entre guillemets :
  c'est le nom exact du réglage que l'utilisateur verra, mais il est expliqué.

- [testeur] 2026-12-20 : scanner, « O25/I65 » (O et I lus à la place de 0 et 1 en tête de nombre)
  perdait le total : O et I étaient pris pour des préfixes d'extension. Relus comme des chiffres
  quand ce ne sont pas de vrais préfixes (TG, GG, SV, RC, H) et que le nombre reste ≤ 3 chiffres.
  Les deux lectures sont gardées (corrigée d'abord, ancienne en secours) : le testeur a montré que
  « I25/165 » → 125 ferait perdre la carte 25 si le « I » était une trace.

- [architecte] Passe du 2026-12-20 (20 h) : extraction de la lecture du scanner (`parseNums`,
  `nameSim`, `normNum`, `normTxt`, `lev`, `totalVariants`) d'`index.html` vers `js/core.js`, à
  l'identique, avec tests (comportement figé capturé avant le déplacement + assertions de sens).
  Le test de contrat des exports couvre aussi la déstructuration `const { … } = CardfolioCore`.
  Découvert en figeant le comportement : « O25/I65 » perd le total (O et I pris pour des
  préfixes) → correctif dans une PR séparée, pour garder ce déplacement sans effet.

- [avocat-utilisateur] Passe du 2026-12-20 (18 h) : premier lancement. Mesuré : l'accueil d'un
  débutant (aucune carte) n'invitait à rien. Encart « Commence ta collection » : quoi faire,
  « Ouvrir <dernière extension> », « Scanner une carte », et « sans compte, tes cartes restent
  sur cet appareil » ; disparaît dès la première carte. L'architecte proposait d'extraire le bloc
  OCR du scanner vers `core.js` (pur, non testé) : retenu pour la suite, l'accueil passant
  d'abord (première minute d'usage). « Voir le README » des échanges : artefact des tests sans
  Supabase, pas un problème en production.

- [humain/avocat-utilisateur/architecte] Passe du 2026-12-20 (soir) : **clarté du modèle « on possède des
  cartes, rangées dans des classeurs »**. Onglet « Collection » renommé « Mes cartes » (l'inventaire, par
  extension) ; barre mobile de 7 à 5 boutons (Mes cartes · Classeurs · Scanner au centre · Échanges ·
  Explorer) : « Extensions » faisait doublon avec l'accueil (bouton « Toutes les extensions » en bas),
  « Calendrier » passe dans le menu des réglages. Résumé partagé (accueil et en tête des classeurs) :
  « N en classeur · M à ranger », lien vers les classeurs (`CardfolioBinder.shelved`, testé). Classeurs en
  2 colonnes sur mobile, bouton « Nouveau classeur » en doublon retiré. Contesté et écarté : « l'accueil =
  Classeurs » (écran vide pour qui coche sans classeur — cas majoritaire selon l'avocat).

- [avocat-utilisateur/architecte] Passe du 2026-12-20 (16 h) : barre d'un classeur sur mobile,
  libellé court visible sous chaque icône (« Ajouter », « Remplir », « Trier », « Pages »,
  « Annuler »). `data-short` + `::after` avec `content: attr(data-short) / ""` : vérifié que sans
  `/ ""` le nom lu deviendrait « Remplir automatiquement Remplir ». « Ranger » écarté par l'avocat
  après lecture du code : « Réorganiser » trie, « Ranger » se confondait avec « Remplir ».

- [avocat-utilisateur] 2026-12-20 : étoile « prioritaire » (21 × 16 px) → zone tactile de 44 px
  (`::after`, aspect inchangé) ; bouton Échanges lu « Échanges, 2 propositions en attente » au
  lieu de « Échanges2 ». « Échanges00 » était un faux positif de l'audit (`textContent` compte
  le compteur masqué, le nom accessible non).

- [architecte] 2026-12-20 : infos d'affichage d'une carte (`ownedMeta`) dans la synchro, avec
  **leur propre tampon** `@id`. Le correctif naïf (dater la carte) aurait causé une perte de
  données : rafraîchir ces infos à l'ouverture d'une extension aurait fait gagner la carte entière
  sur une vraie modification de l'autre appareil. Anciennes données : comportement inchangé.

- [avocat-utilisateur] Passe du 2026-12-20 (14 h) : **déplacer une carte au doigt** dans un
  classeur. Mesuré : sans glisser-déposer, seul le bac permettait de déplacer (4 touches), et
  l'aide « Glisse-les où tu veux » ne marchait pas au toucher (toucher deux pochettes = sélection).
  Bouton « Déplacer » dans la barre de sélection, puis toucher la pochette d'arrivée : échange
  (1 carte) ou à la suite (plusieurs, `B.moveMany`), annulable, même entre pages. Préféré aux
  libellés de la barre (architecte), cosmétiques à côté d'un geste bloquant ; ils restent en idée.

- [avocat-utilisateur/architecte] Passe du 2026-12-20 (12 h) : contraste **mesuré** (WCAG), clair
  et sombre. Variables du thème : toutes conformes → verrouillées par `tests/contrast.test.js`
  (paires lues dans `index.html`, sombre auto = sombre forcé). Défauts réels, tous dans les
  pastilles d'état : texte coloré à 3–4:1 en clair ; blanc sur ambre/orange/vert clair une fois
  cochée ; en sombre, pastille cochée restée en texte clair (règle du thème plus spécifique) et
  « ? » cochée à 1,34:1 ; étoile « prioritaire » or à 2:1. Teintes foncées par `color-mix`
  (≥ 5:1), mesure dans le navigateur de chaque pastille cochée/non cochée (`a11y.test.js`).
  Écarté : contrôle de contraste générique en e2e (fonds semi-transparents, images → faux positifs).

- [architecte/avocat-utilisateur] Passe du 2026-12-20 (10 h) : les classeurs (#31, arrivés après
  le garde-fou d'accessibilité) mesurés sur mobile : la barre d'actions masquait le texte de ses
  boutons par `display:none` → 7 boutons sans nom pour les lecteurs d'écran. Texte désormais
  masqué visuellement seulement (rendu identique au pixel près). Garde-fou `a11y.test.js` étendu
  aux classeurs (liste, 3 étapes, lecture, édition). Contradiction : l'avocat voulait des libellés
  visibles, l'architecte le correctif CSS sans risque → CSS maintenant, libellés en idée.

- [humain] Classeurs virtuels (`js/binder.js`, pages `#classeurs` et `#classeur-<id>`) : création en 3 étapes
  (grille de format façon « insérer un tableau », raccourcis 2×2 à 4×5, feuilles −/+/curseur/saisie, recto-verso,
  adaptation automatique ; contenu vide / extension (possédées, complète, Master Set) / collection / cartes choisies,
  « Personnaliser le rangement » repliable ; couverture, palette, fond, carte d'illustration). Classeur ouvert :
  2 pages sur ordinateur, 1 sur mobile, balayage, valeur et cartes par page, glisser-déposer à la souris et au doigt
  (intervertir, groupe, d'une page à l'autre en survolant la flèche, réordonner les pages), poignées de format
  (conserver l'ordre / réorganiser / annuler, feuilles ajoutées, aucune carte perdue), annulation (Ctrl+Z),
  « Ajouter au classeur » depuis une extension ou en glissant une extension de la barre latérale sur un classeur,
  valorisation (exemplaire compté une fois, décote d'état, prix inconnu ≠ 0, budget, plus-value sur montant investi
  saisi, évolution 7 j / 30 j / 1 an séparant marché et cartes ajoutées), couleurs (palettes, dégradés, textures,
  image perso locale, « Assortir à mes cartes » par quantification des pixels). Synchro : un classeur = une
  préférence `binder:<id>` du document de collection (fusion classeur par classeur, aucun changement SQL).
  Historique de valeur et images perso : sur l'appareil seulement.
- [humain] Classeurs : bac « Mis de côté » sous le classeur en édition. On y glisse une carte (ou la sélection,
  bouton « Mettre de côté »), on tourne les pages, puis on la glisse — ou on la touche puis on touche la pochette —
  à sa place (échange si la pochette est occupée). Défilement automatique près du bord de l'écran pendant un
  glisser ; « Terminé » avec un bac non vide propose de ranger dans les pochettes libres. Les cartes du bac restent
  comptées dans le classeur (valeur, progression) et sont synchronisées.
- [avocat-utilisateur/architecte] Passe du 2026-12-20 (8 h) : audit d'accessibilité **mesuré**
  dans Chromium (5 pages, 390 px) : 0 élément sans nom, 0 image sans alt, focus visible. Seul
  vrai défaut : icônes « toutes les cartes de… » de la fiche à 25–29 px → zone tactile 44 px
  par `::after` (aspect inchangé). Garde-fou `tests/e2e/a11y.test.js` (sans dépendance) : noms
  accessibles (texte `aria-hidden` exclu) et `alt` sur 4 écrans, cibles de 44 px de la fiche.
  Écartés : seuil 44 px généralisé (liens dans le texte exemptés par WCAG → faux positifs) ;
  axe-core (dépendance).
- [avocat-utilisateur/architecte] Passe du 2026-12-20 (6 h) : hors ligne, la recherche
  manuelle et le scanner disaient « Aucune carte trouvée » (le collectionneur croit que sa
  carte n'existe pas) : `searchCardsNet` avalait les erreurs réseau, le message « vérifie ta
  connexion » ne s'affichait jamais. Désormais une panne réseau (TypeError / `Response.error()`
  du service worker) est distinguée d'une erreur HTTP ; message clair hors ligne, exemples
  (numéro, nom) quand rien n'est trouvé. Synchro auditée par l'architecte (suppression vs
  modification, tampons égaux, legacy, prix perso, préférences) : saine, choix de conception
  « dernier tampon gagne, le local l'emporte à égalité » confirmés.
- [avocat-utilisateur] Passe du 2026-12-20 (4 h) : fiche carte plus courte. « Prix compté » en
  grand avec sa source, tendance Cardmarket visible, puis trois `<details>` natifs repliés
  (« Corriger le prix » — ouvert d'office s'il y a un prix perso —, « Détail Cardmarket »,
  « Prix aux États-Unis »). Les tableaux dépliés restent dépliés d'une carte à l'autre.
  Contradiction tranchée : l'architecte voulait zéro JS, l'avocat ne voulait pas perdre l'état ;
  4 lignes d'écouteur `toggle`, et « Corriger le prix » exclu de la mémoire (s'ouvrait sur
  toutes les cartes, vu par le test e2e).
- [relecteur/architecte] Passe du 2026-12-20 : garde-fou `tests/sql/security.test.sql` sur le
  catalogue PostgreSQL (RLS sur toute table, tables sans politique en liste blanche, aucune vue,
  `search_path` des fonctions `security definer`, fonctions ouvertes à `anon` limitées à
  `get_shared`, `can_see`, `log_events`). Aucun trou trouvé aujourd'hui ; chaque contrôle
  vérifié rouge sur un oubli simulé. Préféré à la fiche carte (avocat) : sans risque pour la
  prod et sans conflit avec la PR #22. Écarté : chercher `auth.uid()` par regex dans le corps
  des fonctions (faux positifs ; mieux couvert par les tests de comportement).
- [humain] Page « Explorer » (`#explorer`) : toutes les cartes d'un Pokémon (`#pokemon-<n° Pokédex>`,
  filtre TCGdex `dexId=eq:`) ou d'un illustrateur (`#illustrateur-<nom>`, filtre `illustrator=eq:`), toutes
  extensions confondues, dans la grille habituelle (Je l'ai, prix, filtres, tri récentes/anciennes, impression).
  Petites icônes avec infobulle à côté du nom du Pokémon et de l'illustrateur dans la fiche carte.
  Complétion à la frappe (clavier et toucher) : Pokémon en français, anglais ou par numéro, grâce à
  `data/pokemon-names.json` (généré par `scripts/build-pokemon-names.py`, à relancer à chaque nouvelle
  génération) ; illustrateurs depuis TCGdex. Logique pure dans `js/core.js` (testée), parcours e2e.
  Piste : regrouper la grille par extension.
- [humain] Prix automatiques et évolution de la valeur : en entrant dans une extension, les prix de
  toutes ses cartes se chargent seuls (possédées d'abord) ; à l'ouverture de l'app, à la connexion et après
  une synchro, la valeur de la collection se recalcule seule. Historique jour par jour (`pk.valueHist`, local)
  avec le détail de la variation depuis la veille : cartes ajoutées, hausses, baisses (liste cliquable vers la
  fiche, marque ▼ dans la grille), cartes retirées. Logique pure testée dans `js/core.js`.
- [avocat-utilisateur] Passe du 2026-12-20 : « Proposer tous mes doubles » sur la page des
  doubles (`spareDoubles` / `offerAllDoubles`) : encart « N cartes en double ne sont pas encore
  proposées », confirmation qui annonce les chiffres, rappelle qu'on garde 1 exemplaire et dit
  **qui verra la liste** (appareil seul, privé, amis, public, lien) ; une seule écriture donc une
  seule synchro. Liens « Choisir mes doubles » dans les états vides des échanges.
  Écarté : exclure d'office les cartes chères (règle opaque) et un « Annuler » après coup (fragile
  sur mobile) — la confirmation suffit.
- [humain] Impression des cartes manquantes d'une extension (`js/print.js`) : taille réelle 63 × 88 mm,
  9 par A4 / Lettre US, filigrane personnalisable (« MANQUANTE » par défaut, mémorisé), noir et blanc,
  traits de coupe ; PDF écrit sans dépendance (images JPEG) ou impression directe via un cadre invisible.
  Image introuvable → fiche avec nom et numéro. Pistes : choisir une plage de cartes, imprimer depuis
  « Ce qu'il me manque » (toutes extensions).
- [avocat-utilisateur] Passe du 2026-12-19 : doubles repliés en un résumé (« 2 doubles · tous
  comme le 1er (NM) · 1 à l'échange ») tant qu'aucun n'a d'état propre, bouton « Préciser leur
  état » / « Replier », nouvel exemplaire mis en évidence ; « état ? » devient « état non précisé ».
  Le focus n'est pas déplacé après « + » (sinon les appuis répétés au clavier cassent).
- [humain] Images des cartes : cache du service worker réparé (il restait vide), conservé
  entre les mises à jour, plafond 3000 ; bouton « Garder hors ligne » par extension ;
  petites vignettes en mode économie de données ; images de secours vérifiées (déjà à jour).
- [architecte] PR #17 — passe du 2026-12-19 : une carte reçue en échange s'ajoute **avant** les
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

- [architecte] Sauvegarde, mode « Remplacer » : écarté le 2026-12-21 — passerait par
  `Cloud.replaceCollection` et écraserait tous les appareils ; la fusion sans perte suffit.
- [architecte] Étendre le garde-fou #55 à l'action principale d'une fenêtre : écarté le 2026-12-21
  après mesure (aucun défaut trouvé ; seule l'inscription, formulaire long, ferait une fausse alerte).
- [architecte] Extraire `mergeOrdered` / fusion des séries FR-EN vers `js/core.js` : écarté le
  2026-12-21 — exécutée sur cas limites, aucun bug ; seul défaut cosmétique (élément sans voisin
  connu placé en tête). À tester le jour où on la modifie.
- [avocat-utilisateur] Mettre par défaut à l'échange les exemplaires au-delà du 1er —
  reporté (2026-12-19) : changerait le sens de données existantes (`t`) et rendrait publics
  des doubles sans action de l'utilisateur. À rediscuter sous forme de bouton explicite
  « Proposer tous mes doubles ».
- [architecte] Choisir explicitement quels exemplaires sont à l'échange (au lieu des « t
  derniers ») — reporté : `keepCopy` règle le cas réel (carte reçue) sans changer le schéma.
