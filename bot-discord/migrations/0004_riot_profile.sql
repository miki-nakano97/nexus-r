-- 0004 · Perfil de Riot de cada cuenta vinculada, para /perfil.
--
-- JSON con lo que Riot da de la cuenta además de la clasificación: nivel de invocador, icono y
-- los campeones con más maestría. Es una caché: se rehace sola cada 30 minutos al consultar el
-- perfil, y vacía ('{}') solo significa «todavía no se ha pedido».
ALTER TABLE riot_accounts ADD COLUMN profile TEXT NOT NULL DEFAULT '{}';
