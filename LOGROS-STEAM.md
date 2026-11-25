# Logros y juegos al 100 % — NEXUS-R

Implementado y validado el 19 de octubre de 2026.

- Gaming muestra un filtro «100 %» y una insignia «100 % · Steam».
- El 100 % exige al menos un logro y todos los logros desbloqueados. Se contrasta GetSchemaForGame con GetPlayerAchievements, incluidos los logros ocultos.
- «Completado» sigue siendo un estado personal editable. Un juego verificado al 100 % también aparece como completado, sin sobrescribir ese estado personal.
- Cada ficha muestra el recuento y la fecha de la última consulta. Una respuesta privada, incompleta o fallida no verifica el 100 %. Se conservan los últimos recuentos internamente, indicando que no están disponibles.
- Los juegos sin logros confirmados nunca cuentan como 100 %. Si Steam no proporciona un catálogo interpretable, se muestra como no disponible.
- Las consultas se guardan en la base de datos. Se procesan hasta ocho juegos por petición, con cuatro consultas simultáneas y tiempos de espera acotados.
- Mientras Gaming esté visible y sin un editor o Conexiones abiertos, la cola avanza cada 30 segundos. Las horas y biblioteca se actualizan cada 15 minutos.
- Los resultados correctos se renuevan cada seis horas; un cambio de horas provoca una nueva consulta. Las consultas fallidas se reintentan tras 30 minutos.
- Desde el 25 de noviembre de 2026, el límite temporal de Steam (429) no se trata como un fallo del juego. La ficha conserva su resultado anterior, incluido el 100 % verificado. La cola se pausa el tiempo indicado por Steam (dos minutos si no lo indica) y continúa sola después. «Sincronizar ahora» se detiene con un aviso en vez de marcar el resto de la biblioteca como no disponible.
- «Sincronizar ahora» actualiza la biblioteca e inicia una nueva revisión de logros. El resto de la cola continúa automáticamente.
- La primera revisión de una biblioteca grande puede tardar decenas de minutos. Se muestra cuántos juegos quedan pendientes. Cerrar la web pausa el proceso; al volver a Gaming continúa desde los datos guardados.
- La clave Steam permanece cifrada en el servidor. Las fichas no pueden falsificar ni sobrescribir los logros verificados al guardar cambios manuales.
- PlayStation sigue con registro manual; todavía no hay sincronización de trofeos PSN.

## Validación
TypeScript y compilación de producción correctos. 49 pruebas de regresión y 20 comprobaciones HTTP locales superadas.
Casos añadidos: 100 %, caché, edición concurrente/obsoleta, verificación falsificada, nuevos logros bloqueados, ausencia de logros, respuesta incompleta, errores de red, perfil privado, cambio de horas y continuación por lotes.
La conexión real guardada se ha utilizado sin extraer ni mostrar la clave: el primer lote de 8 juegos devolvió 6 respuestas verificadas y 2 no disponibles; quedaron 588 en cola. «Verificada» significa que se obtuvieron los recuentos, no que el juego esté al 100 %.
No se ha realizado verificación visual mediante navegador en esta revisión.

Documentación oficial: https://partner.steamgames.com/doc/webapi/ISteamUserStats


## Actualización: revisión completa por pulsación
Sincronizar ahora procesa todos los lotes consecutivamente hasta finalizar, con contador y barra de progreso. Añadidas categorías automáticas No jugados / En progreso / 100 % y tablas de horas y proximidad al 100 %. Ver GAMING-SINCRONIZACION.md para el comportamiento y las pruebas actuales.

