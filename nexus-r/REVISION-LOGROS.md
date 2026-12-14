# Revisión de casos sin logros verificables
Fecha: 20 de octubre de 2026.

## Cambios
- Dos intentos ante errores transitorios de red o respuestas 5xx, con tiempos de espera acotados. Los errores 429 detienen las consultas alternativas de ese juego. Desde el 25/11/2026 también pausan la cola sin degradar la ficha (ver LOGROS-STEAM.md).
- Si el catálogo no contiene estadísticas, se contrasta con la ficha completa de la tienda del mismo AppID. Cuando no anuncia logros, se registra cero con origen «store» y la etiqueta «Sin logros anunciados en Steam». Es una conclusión basada en ambas respuestas, no un porcentaje obtenido del jugador.
- Se rechazan fichas de tienda redirigidas a otro AppID, respuestas fallidas y fichas que anuncien logros.
- Si GetPlayerAchievements falla, se consulta GetUserStatsForGame, validando la identidad y la lista de desbloqueados contra el catálogo.
- Como última alternativa para juegos con catálogo, se lee la respuesta XML pública de Steam Community. Se exige perfil público, SteamID y AppID correctos, documento completo y correspondencia exacta de todos los identificadores.
- Steam Community convierte algunos identificadores a minúsculas. La comparación normaliza ese caso, pero rechaza colisiones y duplicados.
- Los errores persistentes quedan registrados con un motivo acotado y legible. Gaming muestra una lista de esos juegos y un botón «Reintentar no verificados».
- Todos los juegos conservan sus horas y su clasificación. Un resultado no disponible nunca se convierte en 100 % ni en cero logros por defecto.

## Verificación
57 pruebas de regresión, 8 de Gaming y 20 comprobaciones HTTP locales superadas.
TypeScript y compilación de producción correctos.
Las pruebas nuevas cubren catálogo vacío contrastado con tienda, fichas redirigidas, metadatos que sí anuncian logros, reintentos, consulta alternativa, diferencias de mayúsculas, identidad incorrecta, respuestas incompletas, duplicados y límites de Steam.
No se ha realizado comprobación visual mediante navegador.

Referencia oficial de las consultas: https://partner.steamgames.com/doc/webapi/ISteamUserStats


## Resultado real
Revisión completa: 596 juegos analizados, 588 resueltos y 8 sin catálogo verificable. Los 86 casos inicialmente no verificables se han reducido a 8.

- The Dark Pictures Anthology: Little Hope - Friend's Pass (AppID 1537710): Catálogo de logros no disponible.
- Tom Clancy's Rainbow Six Siege - Test Server (AppID 623990): Catálogo de logros no disponible.
- LEGO® Harry Potter: Years 5-7 (AppID 204120): Catálogo de logros no disponible.
- Hitman: Sniper Challenge (AppID 205930): Catálogo de logros no disponible.
- Counter-Strike: Condition Zero Deleted Scenes (AppID 100): Catálogo de logros no disponible.
- F.E.A.R.: Extraction Point (AppID 21110): Catálogo de logros no disponible.
- F.E.A.R.: Perseus Mandate (AppID 21120): Catálogo de logros no disponible.
- LEGO® Harry Potter: Years 1-4 (AppID 21130): Catálogo de logros no disponible.
