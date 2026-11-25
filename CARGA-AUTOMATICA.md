# Carga automática al entrar en NEXUS-R
20 de octubre de 2026.

Al abrir NEXUS-R con sesión iniciada:
1. Se cargan todas las fichas guardadas de Gaming, Anime e Historias y la conexión Steam.
2. Si existe conexión Steam, se inicia una revisión completa de biblioteca, horas y logros una vez por apertura. Funciona desde Archivo, sin entrar en Gaming ni pulsar botones.
3. Se precargan las portadas y las imágenes de personajes con tres cargas simultáneas, priorizando la primera página de Gaming. Las URLs repetidas no se vuelven a encolar por cada actualización.
4. Se muestra el estado del archivo, el progreso de imágenes y la actualización de Steam en todas las secciones.
5. La web permanece utilizable. Las actualizaciones periódicas continúan desde cualquier sección visible; se evitan trabajos simultáneos de sincronización.

Las imágenes se reutilizan desde la caché cuando procede. Los PDF se solicitan al abrirlos. La precarga registra los archivos no disponibles y continúa con los demás. Cerrar la página detiene la cola de imágenes; una nueva apertura vuelve a preparar la biblioteca. La revisión completa de Steam puede tardar varios minutos.

Validación: TypeScript y compilación correctos; 14 pruebas de Gaming, incluidas deduplicación, límite de concurrencia, continuación tras errores y cancelación de trabajos en cola. No se ha realizado una prueba visual del arranque en navegador.

