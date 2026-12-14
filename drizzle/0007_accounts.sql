-- NEXUS-R en internet con «Entrar con Google» (14/12/2026). Aditiva e idempotente, como 0002-0006.
-- accounts: una fila por cuenta que ha entrado alguna vez. Solo el id (`cf_` + hash del email),
--   cuándo se creó y cuándo entró por última vez: ni el email ni el nombre se guardan aquí.
--   Sirve para saber cuántas cuentas hay (tope opcional NEXUS_MAX_ACCOUNTS) y para borrar una entera.
CREATE TABLE IF NOT EXISTS accounts (user TEXT PRIMARY KEY, created TEXT NOT NULL, last_seen TEXT NOT NULL);
