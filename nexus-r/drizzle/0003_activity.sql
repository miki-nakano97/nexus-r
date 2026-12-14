-- Gaming history. Steam only reports cumulative playtime, so NEXUS-R records what changes between syncs.
-- kind: 'playtime' (delta = hours added), 'achievements' (delta = achievements unlocked, total = unlocked now)
--       or 'perfect' (the game reached 100 %; delta = total achievements).
-- source: 'steam' or 'manual' (hours edited by hand on non-Steam games).
CREATE TABLE IF NOT EXISTS game_activity (
 user TEXT NOT NULL, id TEXT NOT NULL, game TEXT NOT NULL, title TEXT NOT NULL,
 kind TEXT NOT NULL, at TEXT NOT NULL, since TEXT, delta REAL NOT NULL, total REAL NOT NULL, source TEXT NOT NULL,
 PRIMARY KEY(user,id)
);
CREATE INDEX IF NOT EXISTS game_activity_at ON game_activity(user,at);
CREATE INDEX IF NOT EXISTS game_activity_game ON game_activity(user,game,at);
