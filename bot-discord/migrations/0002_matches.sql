-- 0002 · Fase 3: servidores, partidas y participantes.

-- Un servidor de Discord. Guarda el contador de partidas (#001, #002…) y su configuración (JSON).
CREATE TABLE guilds (
  guild_id          TEXT PRIMARY KEY,
  name              TEXT NOT NULL DEFAULT '',
  next_match_number INTEGER NOT NULL DEFAULT 1,
  settings          TEXT NOT NULL DEFAULT '{}',
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
) STRICT;

-- Una partida organizada con el bot.
--   format_size: jugadores por equipo pedidos al crearla (5 = 5 vs 5).
--   team_size:   jugadores por equipo reales; baja si se cierra con menos gente (8 jugadores = 4 vs 4).
--   status:      open → closed → teams → in_progress → awaiting_result → finished; o cancelled.
--   season, mode: sin uso todavía (temporadas y modos futuros).
CREATE TABLE matches (
  id            INTEGER PRIMARY KEY,
  guild_id      TEXT NOT NULL REFERENCES guilds(guild_id),
  number        INTEGER NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('open', 'closed', 'teams', 'in_progress', 'awaiting_result', 'finished', 'cancelled')),
  format_size   INTEGER NOT NULL CHECK (format_size BETWEEN 1 AND 5),
  team_size     INTEGER NOT NULL CHECK (team_size BETWEEN 1 AND 5),
  created_by    TEXT NOT NULL REFERENCES players(discord_id),
  channel_id    TEXT,
  message_id    TEXT,
  team_strategy TEXT,
  season        TEXT,
  mode          TEXT,
  created_at    TEXT NOT NULL,
  closed_at     TEXT,
  teams_at      TEXT,
  started_at    TEXT,
  finished_at   TEXT,
  cancelled_at  TEXT,
  UNIQUE (guild_id, number)
) STRICT;

CREATE INDEX matches_by_guild_status ON matches(guild_id, status);

-- Quién juega cada partida. `team` y `slot` se rellenan al sortear los equipos.
CREATE TABLE match_participants (
  id         INTEGER PRIMARY KEY,
  match_id   INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL REFERENCES players(discord_id),
  team       TEXT CHECK (team IN ('blue', 'red')),
  slot       INTEGER,
  joined_at  TEXT NOT NULL,
  UNIQUE (match_id, discord_id)
) STRICT;

CREATE INDEX match_participants_by_player ON match_participants(discord_id);
