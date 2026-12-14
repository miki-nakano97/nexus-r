-- La Forja: chapters written inside NEXUS-R and the writing history.
-- story_chapters: one row per chapter; revision guards against two tabs overwriting each other (409).
-- writing_log: one row per writing session (saves within 30 minutes of each other on the same chapter merge);
--   delta = net words added in the session, total = chapter words after it. Rows keep the titles, so they
--   survive deleting the chapter or the story, like game_activity.
CREATE TABLE IF NOT EXISTS story_chapters (
 user TEXT NOT NULL, id TEXT NOT NULL, story TEXT NOT NULL, position REAL NOT NULL,
 title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', words INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'Borrador',
 created TEXT NOT NULL, updated TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(user,id)
);
CREATE INDEX IF NOT EXISTS story_chapters_story ON story_chapters(user,story,position);
CREATE TABLE IF NOT EXISTS writing_log (
 user TEXT NOT NULL, id TEXT NOT NULL, story TEXT NOT NULL, chapter TEXT NOT NULL, story_title TEXT NOT NULL, title TEXT NOT NULL,
 started TEXT NOT NULL, at TEXT NOT NULL, delta INTEGER NOT NULL, total INTEGER NOT NULL,
 PRIMARY KEY(user,id)
);
CREATE INDEX IF NOT EXISTS writing_log_at ON writing_log(user,at);
CREATE INDEX IF NOT EXISTS writing_log_chapter ON writing_log(user,chapter,at);
