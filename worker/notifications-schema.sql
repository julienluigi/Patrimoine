-- Base D1 des notifications (worker patrimoine-prices, binding « DB »).
-- À exécuter une fois : Cloudflare › Storage & Databases › D1 › (la base) › Console, coller ce fichier, « Execute ».
-- Ré-exécutable sans risque (IF NOT EXISTS). Détails : docs/notifications.md.

-- Un appareil = un navigateur abonné (téléphone, aperçu…). Le jeton n'est gardé que haché.
CREATE TABLE IF NOT EXISTS devices (
  id          TEXT PRIMARY KEY,
  token_hash  TEXT NOT NULL,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  tz          TEXT NOT NULL,          -- fuseau de l'appareil (Europe/Paris)
  hour        INTEGER NOT NULL,       -- heure des rappels datés (0 à 23)
  locale      TEXT NOT NULL,          -- fr-FR ou en-GB (format des cours)
  plan_hash   TEXT,                   -- empreinte du dernier plan reçu (évite de réécrire un plan identique)
  created_at  INTEGER NOT NULL,
  seen_at     INTEGER NOT NULL
);

-- Rappels datés (DCA, échéances de crédit, sauvegarde, enveloppes, 3a), éventuellement répétés.
CREATE TABLE IF NOT EXISTS reminders (
  device_id   TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  base        TEXT NOT NULL,          -- « date|répétition|nombre » tel que reçu : sert à garder l'avancement
  next_on     TEXT NOT NULL,          -- prochain envoi (AAAA-MM-JJ, heure locale de l'appareil)
  every_days  INTEGER NOT NULL,       -- 0 : envoi unique
  left        INTEGER NOT NULL,       -- envois restants (0 : terminé)
  fire_at     INTEGER NOT NULL,       -- prochain envoi, instant UTC en ms
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  go          TEXT,                   -- écran à ouvrir au toucher
  acc         TEXT,                   -- compte à ouvrir (go = account)
  PRIMARY KEY (device_id, item_id)
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (left, fire_at);

-- Seuils de cours (alertes de cours, ordres limite) : notifiés une seule fois.
CREATE TABLE IF NOT EXISTS watches (
  device_id   TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  sig         TEXT NOT NULL,          -- source|symbole|devise|sens|seuil : un seuil modifié est réarmé
  src         TEXT NOT NULL,          -- yahoo ou cg (CoinGecko)
  sym         TEXT NOT NULL,
  vs          TEXT,                   -- devise CoinGecko (eur, usd, chf)
  op          TEXT NOT NULL,          -- gte : cours ≥ seuil ; lte : cours ≤ seuil
  level       REAL NOT NULL,
  ccy         TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,          -- « {price} » remplacé par le cours atteint
  go          TEXT,
  notified_at INTEGER,
  PRIMARY KEY (device_id, item_id)
);
CREATE INDEX IF NOT EXISTS watches_open ON watches (notified_at);
