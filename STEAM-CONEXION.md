# Steam: conexión guardada y actualización automática

Implementado el 19 de octubre de 2026 en la carpeta NEXUS del escritorio.

## Uso
1. Abre NEXUS-R y entra en Conexiones.
2. Introduce tu clave Web API de Steam una última vez y pulsa Guardar conexión e importar.
3. Una vez aceptada por Steam, se guarda cifrada en el servidor. El formulario pasa a mostrar Conexión guardada y no devuelve la clave.
4. Gaming actualiza juegos y horas al entrar y cada 15 minutos mientras esa sección esté abierta y visible. El servidor evita repetir las actualizaciones automáticas dentro del intervalo.
5. Sincronizar ahora permite una actualización manual. Olvidar clave guardada elimina la conexión y conserva las fichas.

La actualización automática requiere que NEXUS-R esté abierto; no hay un servicio programado que sincronice con la web cerrada.
La conexión automática de PlayStation/PSNProfiles sigue pendiente.

## Almacenamiento
La clave de Steam se almacena con AES-GCM en la tabla steam_connections, asociada a la identidad y al SteamID.
La clave de cifrado local está en .dev.vars, excluido de Git. Debe conservarse junto con la base de datos para poder recuperar las conexiones guardadas; no incluir este archivo en paquetes de código ni publicarlo.
En un despliegue alojado, configurar NEXUS_SECRET como secreto de Sites antes de usar el guardado. La configuración local no se publica automáticamente.

## Verificación
38 pruebas de regresión correctas, incluyendo cifrado, ausencia de secretos en las respuestas, reutilización sin volver a enviar la clave, separación entre usuarios, sustitución inválida, borrado, intervalo automático y conservación de notas editadas durante una importación.
20 comprobaciones HTTP locales y pruebas de reinicio correctas.
TypeScript y compilación correctos.
GET /api/steam confirma que el almacenamiento cifrado local está preparado.
No se ha recuperado ni almacenado una clave antigua: la versión anterior no la persistía. El usuario debe guardarla mediante el formulario.
La validación de Steam se prueba con respuestas simuladas; la nueva configuración del usuario se valida contra Steam al pulsar Guardar conexión e importar.


## Logros automáticos
La sincronización de logros y el filtro 100 % ya están implementados. Consulta LOGROS-STEAM.md para los intervalos, límites y pruebas actualizadas. La conexión guardada del usuario se ha confirmado y se ha realizado una consulta real de logros con éxito.

