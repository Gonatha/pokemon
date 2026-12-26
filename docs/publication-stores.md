# Publication sur les stores — fiche prête à copier

Tout ce qu'il faut pour remplir Google Play Console et App Store Connect.
Le pas à pas technique (build, signature, envoi) est dans [`mobile/README.md`](../mobile/README.md).

## ✅ Liste de contrôle avant le premier envoi

- [ ] **Relancer `supabase-setup.sql`** dans Supabase (SQL Editor → coller → Run) : il crée
      la fonction `delete_my_account`, sans laquelle « Supprimer mon compte » échoue.
- [ ] Brancher le domaine **pokeclat.fr** (voir « Nom de domaine » dans le README) et vérifier
      que `https://pokeclat.fr/confidentialite.html` est en ligne, en HTTPS.
- [ ] Créer la boîte **`contact@pokeclat.fr`** dans la messagerie OVH (Zimbra) et vérifier
      qu'elle reçoit bien : c'est l'adresse affichée dans la politique de confidentialité et
      à donner aux deux stores comme e-mail de contact (public).
- [ ] Créer un **compte de démonstration** (e-mail + mot de passe, profil public, quelques
      cartes en double) pour la relecture d'Apple et de Google.
- [ ] Captures d'écran (voir plus bas) **sans visuels officiels mis en avant**.
- [ ] Tester sur un vrai téléphone : hors ligne, scanner, connexion, suppression de compte.

## ⚠️ Risque principal : la propriété intellectuelle

Les stores refusent souvent les applications qui utilisent une marque sans licence
(Apple, règle 5.2 ; Google, règles sur la propriété intellectuelle). Pour limiter le risque :

- **Nom, sous-titre, icône** : aucune marque (« Cardfolio », icône générique ✓).
- **Nom de domaine** : `pokeclat.fr` commence par « Poké » et apparaît dans la fiche (URL de
  confidentialité et d'assistance). C'est un choix assumé, mais il peut attirer l'attention
  des relecteurs ou du détenteur de la marque.
- **Description** : rester sur « cartes à collectionner », citer la marque au plus une fois,
  seulement pour dire avec quoi l'app est compatible, avec la mention de non-affiliation.
- **Captures d'écran** : privilégier les écrans sans illustrations de cartes (calendrier,
  statistiques, échanges, liste) ; éviter logos et illustrations officielles en gros plan.
- Ne pas utiliser de mots-clés de marques dans les mots-clés App Store.

Un refus reste possible malgré tout. Dans ce cas, répondre au relecteur en expliquant que
l'app est un outil de gestion de collection personnelle, que les données viennent d'une API
publique (TCGdex) et que la mention de non-affiliation est présente.

## Textes de la fiche

**Nom** : Cardfolio

**Sous-titre (App Store, 30 car.)** : Ton classeur de cartes

**Description courte (Google Play, 80 car.)** :
Range ta collection de cartes, suis sa valeur et échange tes doubles.

**Description complète** :

> Cardfolio est le classeur numérique de ta collection de cartes à collectionner.
>
> • Range tes cartes par série et par extension, coche celles que tu as.
> • Suis l'état et le nombre d'exemplaires de chaque carte.
> • Découvre la valeur estimée de ta collection grâce aux prix du marché.
> • Scanne une carte avec la caméra pour la retrouver en un instant.
> • Consulte le calendrier des sorties en France et au Japon.
> • Imprime tes cartes manquantes à taille réelle pour compléter ton classeur.
> • Échange tes doubles avec d'autres collectionneurs : listes partagées, propositions
>   équilibrées, amis par code.
> • Fonctionne hors connexion. Compte facultatif pour sauvegarder et synchroniser ta
>   collection sur tous tes appareils.
>
> Sans publicité. Profil privé par défaut.
>
> Cardfolio est une application indépendante, non affiliée à Nintendo, The Pokémon Company,
> Creatures Inc. ou Game Freak. Les prix affichés sont indicatifs.

**Mots-clés (App Store, 100 car.)** :
collection,cartes,classeur,TCG,échange,doubles,cote,prix,scanner,extension

**Catégorie** : Divertissement (secondaire : Utilitaires)

**URL de confidentialité** : `https://pokeclat.fr/confidentialite.html`

**URL d'assistance** : `https://pokeclat.fr/confidentialite.html#contact`

**E-mail de contact (affiché dans les stores)** : `contact@pokeclat.fr`

**URL de suppression du compte (Google Play)** :
`https://pokeclat.fr/confidentialite.html#suppression`

## Google Play — Sécurité des données

- Données collectées : **oui**. Données partagées avec des tiers : **non**.
- Chiffrement en transit : **oui** (HTTPS). Suppression sur demande : **oui** (dans l'app).

| Catégorie Google | Donnée | Facultatif ? | Usage |
|---|---|---|---|
| Infos personnelles → Nom | Prénom, nom | Oui (compte facultatif) | Gestion du compte |
| Infos personnelles → Adresse e-mail | E-mail | Oui | Gestion du compte |
| Infos personnelles → Autres infos | Date de naissance, pseudo | Oui | Gestion du compte, fonctionnalités de l'app |
| Activité dans les applications → Interactions | Pages et fonctions utilisées | Oui (désactivable) | Statistiques |
| Activité dans les applications → Autre contenu généré | Collection, listes, échanges | Oui | Fonctionnalités de l'app |
| Infos et performances de l'app → Journaux de plantage | Messages d'erreur | Oui (désactivable) | Statistiques |
| Identifiants de l'appareil ou autres | Identifiant d'appareil aléatoire | Oui (désactivable) | Statistiques |

Photos et vidéos : **non collectées** (la caméra est analysée sur l'appareil).

## App Store — Confidentialité de l'app

- **Données associées à l'utilisateur** (servent au fonctionnement de l'app, pas au suivi) :
  Coordonnées (nom, e-mail), Contenu utilisateur (collection, listes, échanges),
  Identifiants (identifiant utilisateur).
- **Données d'utilisation** et **diagnostics** : associées à l'utilisateur quand il est connecté.
  Finalité : analyses et fonctionnalités de l'app.
- **Suivi (tracking)** : **non**. Pas de publicité, pas de partage avec des courtiers de données.

## Classification et public

- **Public cible** : 13 ans et plus. Choisir « moins de 13 ans » déclenche les règles
  « Familles » de Google et la catégorie Enfants d'Apple, trop contraignantes ici.
- Questionnaire de classification : **échanges entre utilisateurs : oui** (pseudo et listes
  de cartes, pas de messagerie libre), achats : non, contenu violent ou sexuel : non.
- Les utilisateurs peuvent **bloquer** et **signaler** : le préciser (Apple l'exige pour les
  contenus créés par les utilisateurs, règle 1.2).

## Notes pour la relecture (Apple et Google)

> Cardfolio est une application de gestion de collection de cartes. Le compte est facultatif :
> toute l'application fonctionne sans compte. Compte de démonstration pour tester la
> synchronisation et les échanges : e-mail `…`, mot de passe `…`.
> Suppression du compte : Mon compte → Supprimer mon compte.
> La caméra sert uniquement au scanner de cartes. L'analyse se fait sur l'appareil.

## Captures d'écran

Tailles demandées :
- **App Store** : iPhone 6,9" (1320 × 2868) obligatoire ; iPad seulement si l'app est
  proposée sur iPad.
- **Google Play** : au moins 2 captures de téléphone (rapport 9:16 conseillé), plus une
  image de présentation 1024 × 500.

Le plus simple : les prendre dans le simulateur iOS et l'émulateur Android
(captures de taille exacte). Des exemples (format PWA) sont dans `screenshots/`.
