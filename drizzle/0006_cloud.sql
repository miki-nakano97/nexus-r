-- NEXUS-R en internet (30/11/2026). Aditiva e idempotente, como 0002-0005.
-- profiles: nombre y usuario de PSN de cada cuenta (antes, «Miki» y «miki48v» fijos en la interfaz).
-- bunker_links: la clave con la que el Bunker Diario de cada persona envía su resumen; solo el SHA-256.
-- bunker_snapshots: el último resumen recibido de ese búnker (el JSON de /v1/resumen, validado).
--   Las fotos de progreso van a R2 en bunker/<user>/<nombre>.
CREATE TABLE IF NOT EXISTS profiles (user TEXT PRIMARY KEY, data TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bunker_links (
 token_hash TEXT PRIMARY KEY, user TEXT NOT NULL UNIQUE, created TEXT NOT NULL, last_sync TEXT
);
CREATE TABLE IF NOT EXISTS bunker_snapshots (user TEXT PRIMARY KEY, data TEXT NOT NULL, updated TEXT NOT NULL);
