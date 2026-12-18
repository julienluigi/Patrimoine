# Notifications sur le téléphone

L'appli envoie des notifications sur le téléphone, même quand elle est fermée. Le téléphone peut être un Android avec Chrome, ou un iPhone sous iOS 16.4 ou plus récent avec l'appli ajoutée à l'écran d'accueil depuis Safari.

| Type | Quand | Contenu |
| --- | --- | --- |
| Investissement programmé | jour de l'échéance (ou la veille), à l'heure choisie | nom + date |
| Investissement non confirmé | chaque jour à partir du lendemain, 60 jours au plus, tant que l'échéance n'est pas confirmée ou sautée | nom + date de l'échéance |
| Échéance de crédit | jour de l'échéance (ou la veille) | bien · prêt (ou nom du crédit seul) + date |
| Alerte de cours | dès que le seuil est franchi, une fois | titre + cours atteint + seuil |
| Ordre limite | dès que la limite est atteinte, une fois | achat / vente + titre + limite + cours |
| Sauvegarde | 10 jours après la dernière, puis tous les 10 jours | date de la dernière sauvegarde |
| Enveloppe fiscale | le jour des 5 ans du PEA, des 8 ans de l'assurance-vie | compte + durée |
| Pilier 3a | le 1er de chaque mois, si le reste à verser de l'année n'est pas nul ; rappel le 20 décembre | reste à verser + plafond |

La seule autre information envoyée en plus des titres et des seuils est le reste à verser sur le 3a. Aucun autre montant, aucune quantité et aucun nom de compte ne quittent le téléphone.

## Pourquoi le worker

Une PWA fermée n'exécute rien. Les navigateurs ont abandonné les notifications programmées localement. La synchronisation périodique n'existe que sur Chrome Android, à des moments choisis par le système. La seule voie qui marche sur Android et sur iPhone est le **Web Push**. Le téléphone s'abonne auprès du service de push de Google ou d'Apple, qui est gratuit. Un serveur envoie ensuite les messages par ce service.

Ce serveur est le worker Cloudflare `patrimoine-prices`, qui sert déjà de proxy des cours. Une tâche planifiée le réveille toutes les 15 minutes. Aucun ordinateur ne doit rester allumé, et tout tient dans l'offre gratuite de Cloudflare.

## Comment ça marche

```text
Appli (téléphone)                         Worker Cloudflare                         Google / Apple
 Réglages › Notifications ─ ?push=key ──▶  clé publique VAPID
 abonnement du navigateur ─ ?push=subscribe ▶ appareil enregistré (D1)
 plan des rappels ──────── ?push=plan ───▶ rappels + seuils (D1)
                                           toutes les 15 min :
                                            rappels arrivés à l'heure ─────────────▶ notification
                                            cours Yahoo / CoinGecko → seuil franchi ▶ notification
 service worker : affiche, ouvre l'écran ◀──────────────────────────────────────────
```

### Le plan

L'appli rédige elle-même les textes, dans sa langue (français ou anglais). Elle envoie au worker un **plan** qui couvre les 13 prochains mois et contient :

- des **rappels datés** : identifiant stable, date, répétition éventuelle (tous les N jours, X fois), titre, texte et écran à ouvrir ;
- des **seuils de cours** : source (Yahoo ou CoinGecko), symbole, sens (≥ ou ≤), seuil et devise. Le texte du message contient `{price}`, que le worker remplace par le cours atteint.

Le plan est renvoyé dans trois cas :

- à l'ouverture de l'appli ;
- quand l'appli passe en arrière-plan, avec une requête `keepalive`, pour prendre en compte toutes les modifications de la session ;
- à chaque changement de réglage.

Un plan identique à celui déjà envoyé le même jour n'est pas renvoyé. Le worker compare aussi l'empreinte du plan et ne réécrit rien si elle n'a pas changé. En mode démo, rien n'est envoyé.

Le worker garde l'avancement d'un rappel tant que sa date et sa répétition ne changent pas : un rappel déjà envoyé ne repart pas, et une répétition reprend où elle en était. Un rappel qui disparaît du plan n'est plus envoyé. C'est ce qui se passe pour une échéance confirmée, une alerte supprimée ou une sauvegarde faite. Un seuil n'est notifié qu'une fois. Il est réarmé si son niveau change.

### Robustesse

- Un rappel en retard de plus de 24 heures, par exemple après une panne, est abandonné, et une répétition reprend à sa prochaine date.
- Un abonnement expiré (réponse 404 ou 410 du service de push) efface l'appareil et son plan. L'appli affiche alors « réactivez les notifications ».
- Une erreur passagère du service de push est retentée au passage suivant.
- Un passage envoie au plus 40 notifications, à cause de la limite de 50 sous-requêtes de l'offre gratuite. Le reste part 15 minutes plus tard.
- Plafonds : 800 rappels et 200 seuils par appareil, 1 000 appareils au total, 256 Ko par plan.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| [src/js/features/notif-plan.ts](../src/js/features/notif-plan.ts) | Règles pures : préférences, construction du plan, textes FR / EN |
| [src/js/screens/notifications.ts](../src/js/screens/notifications.ts) | Section des Réglages, abonnement, rassemblement des données, envoi du plan, ouverture depuis une notification |
| [src/sw.ts](../src/sw.ts) | Événements `push` (affichage) et `notificationclick` (ouverture de l'écran) |
| [src/public/icons](../src/public/icons) | Icônes PNG des notifications (Android n'affiche pas le SVG) : provisoires, à refaire avec le futur logo |
| [worker/notifications.ts](../worker/notifications.ts) | Routes `?push=…`, validation du plan, stockage D1, tâche planifiée |
| [worker/web-push.ts](../worker/web-push.ts) | Chiffrement RFC 8291 (aes128gcm) et jeton VAPID (RFC 8292), en WebCrypto, sans dépendance |
| [worker/notifications-schema.sql](../worker/notifications-schema.sql) | Schéma de la base D1 |
| [scripts/vapid-keys.mjs](../scripts/vapid-keys.mjs) | Génère une paire de clés VAPID |

### Stockage dans l'appli

- `patrimoine-notif-prefs` : types activés, heure, veille. Il fait partie de la sauvegarde.
- `patrimoine-notif-device` : identifiant et jeton de cet appareil auprès du worker. Il est hors sauvegarde (`BACKUP_EXCLUDE`). Après une restauration sur un autre téléphone, il faut réactiver les notifications.

## Installation sur Cloudflare (une fois)

Ces étapes se font une fois, quand la branche est fusionnée et l'appli publiée. Sans elles, la rubrique affiche « Service de notifications pas encore installé » et rien ne casse.

1. **Base D1** : Cloudflare › Storage & Databases › D1 › Create, par exemple `patrimoine-notifs`. Ouvrir sa Console, coller [worker/notifications-schema.sql](../worker/notifications-schema.sql) et exécuter.
2. **Liaison** : Workers › `patrimoine-prices` › Settings › Bindings › Add › D1 database. Nom de variable : `DB`, avec la base créée.
3. **Clés VAPID** : `node scripts/vapid-keys.mjs`. Dans Settings › Variables and Secrets, ajouter trois secrets :
   - `VAPID_PUBLIC_KEY` ;
   - `VAPID_PRIVATE_KEY` ;
   - `VAPID_SUBJECT`, une adresse de contact sous la forme `mailto:…`.

   Garder la clé privée hors du dépôt. En changer désabonne tous les appareils, qui devront réactiver.
4. **Tâche planifiée** : Settings › Triggers › Cron Triggers › Add, `*/15 * * * *`.
5. **Déploiement** : `npm run build:proxy`, puis coller `dist-proxy/proxy-worker.js` dans l'éditeur du worker et déployer. Le worker compte maintenant trois fichiers sources, et la commande les regroupe en un seul.
6. **Vérification** : sur le téléphone, ouvrir Réglages › Notifications, activer, puis « Envoyer une notification de test ».

## Tests

- `tests/worker/web-push.test.js` : valeurs intermédiaires publiées dans la RFC 8291 (IKM, CEK, NONCE), message de la RFC relu côté navigateur, signature VAPID vérifiée.
- `tests/worker/notifications.test.js` : routes, validation du plan, fuseau horaire et heure d'été, envois uniques et répétés, retard de plus de 24 h, seuils réarmés, abonnement expiré, limite par passage. Les tests tournent sur une vraie base SQLite en mémoire (`node:sqlite`, avec le schéma livré). Ils sont ignorés si le Node utilisé n'a pas SQLite.
- `tests/features/notif-plan.test.js` : plan complet en français et en anglais, accepté par le worker.
- `tests/screens/notifications.test.js` : données rassemblées sans quantité, envoi une fois par jour, mode démo, abonnement expiré, section des Réglages.

La chaîne réelle (abonnement Google ou Apple, réception sur le téléphone) ne se teste qu'après l'installation ci-dessus, sur l'aperçu puis sur l'appli. L'aperçu a son propre abonnement, distinct de celui de l'appli.
