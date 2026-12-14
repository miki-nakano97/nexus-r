-- 0001 · Fase 2: jugadores, cuentas de Riot, retos de vinculación y auditoría.
-- Las migraciones aplicadas son inmutables: un cambio de esquema va en un archivo nuevo.

-- Un usuario de Discord. Es global: las estadísticas por servidor salen de las partidas.
CREATE TABLE players (
  discord_id   TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;

-- Cuentas de Riot vinculadas. Desvincular no borra la fila (unlinked_at), para conservar el historial.
CREATE TABLE riot_accounts (
  id               INTEGER PRIMARY KEY,
  discord_id       TEXT NOT NULL REFERENCES players(discord_id),
  puuid            TEXT NOT NULL,
  game_name        TEXT NOT NULL,
  tag_line         TEXT NOT NULL,
  platform         TEXT NOT NULL,
  verification     TEXT NOT NULL,
  verified_at      TEXT NOT NULL,
  linked_at        TEXT NOT NULL,
  unlinked_at      TEXT,
  ranks            TEXT NOT NULL DEFAULT '[]',
  ranks_updated_at TEXT
) STRICT;

-- Como mucho una cuenta activa por usuario, y cada cuenta de Riot activa en un solo usuario.
CREATE UNIQUE INDEX riot_accounts_active_player ON riot_accounts(discord_id) WHERE unlinked_at IS NULL;
CREATE UNIQUE INDEX riot_accounts_active_puuid  ON riot_accounts(puuid)      WHERE unlinked_at IS NULL;
CREATE INDEX riot_accounts_by_player ON riot_accounts(discord_id);

-- Reto pendiente de /vincular: el jugador debe ponerse el icono indicado. Uno por usuario.
CREATE TABLE link_challenges (
  discord_id       TEXT PRIMARY KEY REFERENCES players(discord_id),
  puuid            TEXT NOT NULL,
  game_name        TEXT NOT NULL,
  tag_line         TEXT NOT NULL,
  platform         TEXT NOT NULL,
  required_icon_id INTEGER NOT NULL,
  created_at       TEXT NOT NULL,
  expires_at       TEXT NOT NULL
) STRICT;

-- Historial de modificaciones: quién cambió qué, con el valor anterior y el nuevo (JSON).
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  guild_id    TEXT,
  actor_id    TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  before      TEXT,
  after       TEXT,
  reason      TEXT,
  created_at  TEXT NOT NULL
) STRICT;

CREATE INDEX audit_log_by_entity ON audit_log(entity_type, entity_id);
