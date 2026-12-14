-- 0003 · Fase 4: resultados de las partidas.

-- El ganador se escribe en la propia partida. Las estadísticas se calculan siempre a partir de
-- las partidas terminadas: no hay contadores de victorias que puedan descuadrarse.
--   result_source: 'vote' (confirmado por los jugadores) o 'admin' (fijado o corregido por un administrador).
ALTER TABLE matches ADD COLUMN winner TEXT CHECK (winner IN ('blue', 'red'));
ALTER TABLE matches ADD COLUMN result_source TEXT CHECK (result_source IN ('vote', 'admin'));

CREATE INDEX matches_finished ON matches(guild_id, finished_at) WHERE status = 'finished';

-- Propuesta de resultado: un jugador dice quién ganó y falta que lo confirme el otro equipo.
--   status: pending → accepted | rejected | superseded (un administrador fijó el resultado o anuló la partida).
--   proposed_by y resolved_by son ids de Discord sin clave foránea: puede ser un administrador que no juega.
CREATE TABLE result_proposals (
  id          INTEGER PRIMARY KEY,
  match_id    INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  winner      TEXT NOT NULL CHECK (winner IN ('blue', 'red')),
  proposed_by TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'rejected', 'superseded')),
  created_at  TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT
) STRICT;

-- Como mucho una propuesta pendiente por partida: es la última barrera contra resultados duplicados.
CREATE UNIQUE INDEX result_proposals_one_pending ON result_proposals(match_id) WHERE status = 'pending';
CREATE INDEX result_proposals_by_match ON result_proposals(match_id);

-- Jugadores que han confirmado una propuesta. Uno por jugador y propuesta.
CREATE TABLE result_confirmations (
  proposal_id INTEGER NOT NULL REFERENCES result_proposals(id) ON DELETE CASCADE,
  discord_id  TEXT NOT NULL REFERENCES players(discord_id),
  created_at  TEXT NOT NULL,
  PRIMARY KEY (proposal_id, discord_id)
) STRICT;
