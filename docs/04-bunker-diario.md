# 4. Bunker Diario

[English](en/04-bunker-diario.md) · **Español**

Carpeta: [`bunker-diario/`](../bunker-diario/). Son tres archivos: `BunkerDiario.cs` (todo el programa, unas 6000 líneas), `instalar.bat` y `desinstalar.bat`.

## Qué hace

A la hora que tú elijas (por defecto, las 08:00), el PC se bloquea con una pantalla que no se puede cerrar hasta que cumplas las tareas del día. La idea es que lo primero del día sean tus hábitos y no el ordenador.

### Tipos de tarea

| Tipo | Cómo se cumple |
|---|---|
| Simple | Marcarla como hecha |
| Temporizador | Dejar pasar los minutos indicados, en tiempo real |
| Foto | Hacer una foto con el móvil o con la cámara del PC |
| Texto | Escribir un mínimo de palabras |
| Rutina de ejercicio | Igualar o superar tu marca anterior |
| Pesaje semanal | Apuntar tu peso el día de la semana elegido, con foto si lo pides |

### Qué lleva la cuenta

- **Rachas**: días seguidos completados y tu mejor racha.
- **Comodines**: días de descanso por semana (uno por defecto) que no suman pero no rompen la racha.
- **Peso, medidas y fotos de progreso**, con un comparador de antes y después y un resumen semanal.
- **Frases**: 102 incluidas más las tuyas, en rotación sin repetir.

Cada día queda con un estado: completado, comodín, saltado con el código de emergencia, o fallado.

### Las páginas del programa

Inicio, Tareas, Ejercicio, Progreso, Recordatorios, Frases, Ajustes, Historial y Guía. La Guía es la que se abre la primera vez: explica cómo funciona, qué hacer el primer día y dónde se guardan los datos.

## Por qué es difícil saltárselo

Un bloqueo que se quita con dos clics no sirve. Por eso:

- **Mientras está activo**, engancha el teclado y desactiva el Administrador de tareas.
- **Un vigilante** lo vuelve a abrir si se cierra.
- **Los cambios de configuración se aplican al día siguiente.** No puedes borrar una tarea para librarte de ella hoy.
- **El estado va firmado** (HMAC-SHA256) y con copia en el registro de Windows. Si se manipula, la racha se reinicia.
- **El reloj está protegido**: cambiar la hora del PC no engaña al programa.
- **Código de emergencia**: lo creas tú el primer día. Sirve para saltar un día de verdad necesario; queda apuntado como saltado.

## Fotos desde el móvil

Para las tareas de foto, el programa enseña un código QR. El móvil abre con él una página servida por el propio PC en la Wi-Fi de casa y sube la foto. El generador de QR está escrito a mano dentro del programa (NEXUS-R usa una copia exacta para emparejar móviles).

## Cómo está hecho

- **Un único archivo C# 5** con WinForms y `System.Drawing`. Toda la interfaz está dibujada a mano.
- **Sin dependencias**: se compila con el `csc.exe` de .NET Framework 4 que ya trae Windows.

```powershell
csc /target:winexe /out:BunkerDiario.exe BunkerDiario.cs
```

No hace falta escribirlo: `instalar.bat` lo hace.

## Instalar

Doble clic en `instalar.bat`. Lo que hace:

1. cierra versiones anteriores y compila `BunkerDiario.cs`;
2. quita la marca de «descargado de internet» para que SmartScreen no avise;
3. avisa si el «Control inteligente de aplicaciones» de Windows está activado, porque bloquea cualquier programa sin firma comercial y no admite excepciones;
4. pide permiso de administrador **una sola vez**, para poder desactivar el Administrador de tareas mientras el búnker está activo y para dejar pasar las fotos del móvil en tu red privada. Sin ese permiso todo funciona, salvo ese bloqueo;
5. lo añade al arranque de Windows y lo inicia. Queda en la bandeja del sistema.

`desinstalar.bat` lo deshace.

## Dónde guarda todo

En `%LOCALAPPDATA%\BunkerDiario`:

| Archivo o carpeta | Qué es |
|---|---|
| `config.ini` | La configuración: hora, días activos, tareas, comodines, medidas. Se puede leer y editar a mano |
| `estado.dat` | El estado firmado: días, rachas |
| `registros\` | Historial en archivos CSV legibles |
| `registros\fotos\` | Las fotos |
| `errores.log` | Lo que haya fallado |

Nada de esto está en este repositorio. Las copias automáticas de NEXUS-R incluyen esta carpeta.

## Su relación con NEXUS-R

Desde la versión 2.2, Bunker Diario ofrece una dirección local de solo lectura, `http://127.0.0.1:47913/v1/`, con un resumen (hoy, racha, días, comodines, ejercicios, peso, medidas, frase) y las fotos de progreso. NEXUS-R lo lee y lo enseña en la sección Disciplina.

Desde la 2.3 puede además enviar ese resumen a un NEXUS-R desplegado en internet, con una clave de vínculo que se crea en NEXUS (Conexiones → Bunker Diario) y que el búnker guarda protegida con DPAPI de Windows.

NEXUS-R nunca escribe en el búnker ni en sus archivos, y el bloqueo solo existe en el PC. Detalle en [Cómo se hablan entre sí](05-como-se-hablan.md).
