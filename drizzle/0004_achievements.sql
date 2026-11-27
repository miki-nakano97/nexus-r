-- Achievement log: every Steam achievement of every verified game, with its unlock time and global rarity.
-- Steam is the source of truth, so this table is a cache that each achievement review refreshes.
-- unlocktime: Unix seconds (NULL when Steam did not give a date); percent: share of players who have it (0-100).
CREATE TABLE IF NOT EXISTS steam_achievements (
 user TEXT NOT NULL, steam_id TEXT NOT NULL, appid INTEGER NOT NULL, apiname TEXT NOT NULL,
 name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', icon TEXT NOT NULL DEFAULT '', icon_gray TEXT NOT NULL DEFAULT '',
 hidden INTEGER NOT NULL DEFAULT 0, achieved INTEGER NOT NULL DEFAULT 0, unlocktime INTEGER, percent REAL, updated TEXT NOT NULL,
 PRIMARY KEY(user,steam_id,appid,apiname)
);
CREATE INDEX IF NOT EXISTS steam_achievements_unlock ON steam_achievements(user,steam_id,achieved,unlocktime);
