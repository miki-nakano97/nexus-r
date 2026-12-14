# Revisión de NEXUS-R
Fecha de cierre: 19 de octubre de 2026.
Carpeta de trabajo: C:\Users\jvila\OneDrive\Escritorio\NEXUS

## Resultado
La aplicación local compila y responde correctamente. Se han superado 53 comprobaciones:
- 30 pruebas de regresión de los controladores y reglas de validación.
- 20 comprobaciones HTTP contra el servidor local, con D1 y R2 emulados por Cloudflare.
- 3 comprobaciones del acceso directo, reinicio y recuperación de la inicialización.
TypeScript sin errores y compilación de producción completada.

Esto no garantiza la ausencia de cualquier fallo. Las interacciones visuales, la compatibilidad entre navegadores, la lectura visual del PDF y los servicios externos requieren las verificaciones indicadas al final.

## Fallos corregidos
1. JSON malformado y tipo de contenido incorrecto: respuestas 400/415 comprensibles en lugar de errores internos genéricos.
2. Tamaño de peticiones: límite durante la lectura del cuerpo, incluso sin Content-Length.
3. Validación de fichas: nombres vacíos, identificadores, URLs inválidas, plataforma de juegos, notas y progreso de temporadas.
4. Adjuntos: comprobación de propietario, existencia y tipo antes de guardar. Un PDF no puede convertirse en portada ni una imagen en manuscrito.
5. Subidas: comprobación del contenido, rechazo de archivos vacíos/truncados y comprobación del uso previsto.
6. PDF: soporte HEAD, Content-Length y rangos de bytes; respuestas 206/416 e If-Range.
7. Archivos: endpoint para eliminar subidas propias que no estén referenciadas; impide eliminar un adjunto utilizado.
8. Steam: diferencia entre biblioteca vacía y perfil privado; valida respuestas antes de escribir; detecta respuesta incompleta, límites de consultas y problemas de red.
9. Steam: importa sin duplicados, convierte minutos a horas y conserva notas, estados, valoraciones y portada personalizada. Si falla tras un lote, informa de la importación parcial.
10. Editor: bloqueo de campos durante subidas/guardado, aviso al abandonar cambios sin guardar y mensajes claros ante desconexión o sesión caducada.
11. Diálogos: fondo inerte mientras están abiertos y borrado de la clave de Steam al cerrar con Escape.
12. Importación: no presenta una actualización de pantalla fallida como si la lista se hubiera cargado correctamente.
13. Acceso directo: exclusión mutua para evitar arranques simultáneos, comprobación de identidad y salud del servidor, detección de puerto ocupado y recuperación del marcador sin recrear una tabla existente.
14. Configuración TypeScript: exclusión de copias de seguridad y archivos generados.
15. Dependencias: actualizaciones compatibles de Next.js, React/RSC, Vite, sharp, ws, undici, image-size y varias dependencias transitivas.

## Verificado
- Crear, editar y eliminar fichas sin duplicados.
- Temporadas agrupadas, caracteres Unicode y límites de progreso.
- Guardar historias con portada, PDF y personajes.
- Subir y recuperar PNG/PDF sin alterar sus bytes.
- Rechazo de adjuntos ajenos, inexistentes o de un tipo incorrecto.
- Sesiones, separación entre usuarios, CSRF y rechazo local de cabeceras de identidad falsificadas.
- Importación de Steam con respuestas simuladas: éxito, biblioteca vacía, privada, datos inválidos, errores de red y límites de consultas.
- Conservación de datos reales locales al reiniciar y reutilización del servidor al abrir dos veces el acceso directo.
- Eliminación de todas las fichas y subidas temporales creadas por las pruebas de esta revisión.

## Auditoría de dependencias
npm audit --omit=dev: 0 avisos.
npm audit completo: 12 avisos restantes, 8 altos y 4 moderados. Se agrupan en dos dependencias transitivas:
- braces: agotamiento de pila con patrones profundamente anidados. Afecta a cadenas de globbing de herramientas como ESLint y Vinext. No se encontró una versión corregida compatible en el registro consultado.
- esbuild antiguo, transitivo de @esbuild-kit / drizzle-kit: aviso sobre su servidor de desarrollo. NEXUS-R no inicia ese servidor de esbuild; usa Vinext/Vite.
El árbol completo NO está libre de avisos. Vinext interviene en el desarrollo local, de modo que no debe interpretarse el resultado de producción como garantía global de seguridad.
No se ejecutó npm audit fix --force: las propuestas restantes incluían retrocesos de versiones mayores de Drizzle, ESLint y Vinext. No se aplicaron degradaciones incompatibles para ocultar los avisos.
Se conservan los informes JSON completos en .sites-runtime/audit-final-all.json y .sites-runtime/audit-final-production.json.

## Límites pendientes
- Navegador: la política de acceso denegó abrir http://127.0.0.1:5173. No se realizó comprobación visual ni automatización de clics en navegador; no se recurrió a una vía alternativa para eludir el bloqueo.
- Steam real: esta revisión prueba el adaptador con respuestas simuladas y valida credenciales incorrectas en HTTP. No utiliza ni solicita tu clave. Los resultados de una importación real dependen de Steam y la privacidad del perfil.
- PSNProfiles: la sincronización automática sigue sin implementar. Se conserva el enlace de perfil y el registro manual de juegos.
- Publicación: el sitio sigue siendo local. No se ha verificado un despliegue alojado.
- Archivos abandonados: las subidas que no se guardan en una ficha pueden conservarse; no hay una limpieza automática programada.
- PDF: se edita la ficha y sus personajes, no el texto interno del PDF.

## Repetir las comprobaciones
Dentro de NEXUS, con Node.js y npm disponibles:
- npm run test:regression
- npm run test:local (requiere el servidor iniciado)
- node tests/launcher-restart.mjs (reinicia el servidor local y crea una ficha temporal que elimina al terminar)
- npx tsc --noEmit
- npm run build

Los resultados de esta ejecución están en .sites-runtime/regression-results.log, .sites-runtime/integration-results.log y .sites-runtime/launcher-results.log.
Copia de fuentes anterior a la revisión: .sites-runtime/audit-backup.

