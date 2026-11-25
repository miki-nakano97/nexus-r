# Gaming: revisión completa y estadísticas

Actualizado el 19 de octubre de 2026.

## Sincronización
Al pulsar «Sincronizar ahora» se actualiza la biblioteca Steam y sus horas, se invalida la caché de logros y se revisan todos los juegos por lotes consecutivos de hasta ocho. Solo el primer lote reinicia la revisión. El botón permanece ocupado y muestra cuántos juegos se han revisado y cuántos faltan. Cada lote actualiza las fichas, las categorías y las tablas.

La página debe permanecer abierta. Si se cierra o falla una petición, los datos ya obtenidos quedan guardados y la cola pendiente se retoma automáticamente en Gaming. Las revisiones automáticas normales siguen comprobando la cola cada 30 segundos; no reinician toda la biblioteca en cada intervalo.

Guardar una conexión desde el formulario también inicia una revisión completa después de importar los juegos. La clave permanece cifrada en el servidor.

## Categorías
- **No jugados:** cero horas y ningún logro desbloqueado confirmado.
- **100 %:** todos los logros de Steam verificados, con un total mayor que cero.
- **En progreso:** cualquier otro juego con tiempo o logros registrados.

Las categorías son excluyentes. En Steam, la etiqueta manual de la ficha no altera la clasificación automática. Se conservan las horas exactas recibidas en minutos para que un minuto jugado nunca se redondee a «No jugados». Los valores visibles se formatean con hasta dos decimales.

Los datos de logros pendientes o no disponibles se señalan como provisionales. Las respuestas erróneas o privadas nunca generan un 100 %. Los juegos sin logros no se consideran completados al 100 %. PlayStation mantiene datos manuales y no verifica trofeos.

## Tablas
- **Más horas jugadas:** orden descendente por horas; excluye juegos con cero horas.
- **Más cerca del 100 %:** orden descendente por porcentaje real de logros. En empate, primero el que tiene menos logros pendientes. Excluye los ya completados, juegos sin logros, sin logros desbloqueados o con datos no verificables. Muestra porcentaje, recuento y logros restantes.

Ambas tablas muestran inicialmente diez filas y permiten desplegar todas. Pulsar un título abre su ficha. El selector de plataforma se aplica también a estadísticas y tablas; la búsqueda y el filtro de estado filtran las portadas. La cercanía por logros no estima dificultad ni tiempo restante.

## Verificación
- 50 pruebas de regresión, incluida la precisión de un minuto jugado.
- 8 pruebas específicas de Gaming: clasificación, ranking, revisión completa sin reinicios, errores, continuidad automática y marcado HTML de tablas.
- 20 comprobaciones HTTP locales, con limpieza de los datos de prueba.
- TypeScript y compilación de producción correctos.
- No se ha realizado revisión visual mediante navegador.


Revisión real finalizada: 596 de 596 juegos analizados, cero pendientes en esta pasada. 510 juegos con recuentos verificables y 86 sin datos de logros verificables, señalados para reintento. La revisión utilizó la conexión cifrada existente sin extraer ni mostrar la clave.


Actualización del 20 de octubre de 2026: se han añadido consultas alternativas, contraste con la tienda, normalización de identificadores de Steam Community y diagnóstico de casos no verificables. Detalles y pruebas en REVISION-LOGROS.md.

