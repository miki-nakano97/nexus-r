# 9. Mantener este repositorio

[English](en/09-maintaining-this-repository.md) · **Español**

## La idea

Se trabaja **en las carpetas de siempre del PC**, cada una con su propio git. Este repositorio es el archivo común que se sube a GitHub, y se pone al día con un solo script.

| Proyecto | Dónde se trabaja | Rama | Aquí va en |
|---|---|---|---|
| Web | La carpeta NEXUS del PC | `master` | `nexus-r/` |
| Bot | La carpeta `bot-lol-discord` del PC | `main` | `bot-discord/` |
| Búnker | La carpeta de Bunker Diario (sin git) | — | `bunker-diario/` |

No edites `nexus-r/`, `bot-discord/` ni `bunker-diario/` directamente aquí: el siguiente sincronizado podría chocar con esos cambios. Lo que sí se edita aquí son los dos README (`README.md` en inglés y `README.es.md` en español), la carpeta `docs/` (en español, con su versión inglesa en `docs/en/`) y el propio script. Si cambias un documento, cambia también su versión en el otro idioma.

## Ponerlo al día

Desde la carpeta de este repositorio:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File sincronizar.ps1
```

Lo que hace, en orden:

1. Comprueba que aquí no haya cambios a medias.
2. Trae los commits nuevos de la web y del bot, con su historial (`git subtree pull`). Si en alguna de esas carpetas hay cambios sin guardar en un commit, avisa: esos no entran.
3. Copia el código de Bunker Diario si ha cambiado y lo guarda en un commit.
4. **Busca secretos** en todo lo que hay: claves de Riot, tokens de Discord y de GitHub, claves privadas, y archivos que nunca deberían estar (`.env`, `.dev.vars`, bases de datos). Si encuentra algo, se para y no sube nada.
5. Sube a GitHub.

Opciones:

| Parámetro | Para qué |
|---|---|
| `-NoSubir` | Hace todo menos subir. Para mirar antes |
| `-Nexus`, `-Bot`, `-Bunker` | La ruta de cada proyecto, si no están en el sitio por defecto |

Si las carpetas no están donde el script espera, lo dice y explica qué parámetro usar.

## Cuándo sincronizar

Cuando termines algo que quieras tener guardado fuera del PC. No hace falta en cada commit.

## Si cambias un documento de aquí

```powershell
git add -A
```

```powershell
git commit -m "Lo que hayas cambiado"
```

```powershell
git push
```

## Los otros dos repositorios

Los juegos no pasan por este script. Cada uno es un repositorio normal, con su propio GitHub privado, y se sube desde su carpeta:

| Juego | Dónde se trabaja | Repositorio |
|---|---|---|
| Dear Conchi: The Last Chance | La carpeta `dear-conchi` del PC | [`dear-conchi`](https://github.com/miki-nakano97/dear-conchi) |
| Dear Conchi: Hordas | La carpeta `dear-conchi-hordas` del PC | [`dear-conchi-hordas`](https://github.com/miki-nakano97/dear-conchi-hordas) |

Para guardar el trabajo nuevo, desde la carpeta del juego:

```powershell
git add -A
```

```powershell
git commit -m "Lo que hayas cambiado"
```

```powershell
git push
```

Sus `.gitignore` dejan fuera lo que Godot y Unity generan solos y los juegos ya exportados, así que lo que sube es el proyecto, no los ejecutables. GitHub rechaza archivos de más de 100 MB: si algún día un recurso pasa de ahí, hay que dejarlo fuera o usar Git LFS.

## Si algo va mal

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| «Hay cambios sin guardar en este repositorio» | Editaste algo aquí y no hiciste commit | Haz commit o descarta los cambios |
| Conflicto al traer la web o el bot | Se editó su carpeta aquí directamente | `git merge --abort`, deshacer ese cambio aquí y repetir |
| «Posible secreto» | El script ha visto algo con forma de clave | Mira el archivo que dice. Si es una clave de verdad: invalídala primero (ver [Datos, copias y secretos](07-datos-copias-y-secretos.md)) y quítala en el proyecto de origen |
| GitHub pide iniciar sesión | La sesión guardada ha caducado | Inicia sesión en la ventana que se abre |

## Cómo se montó (por si hay que repetirlo)

```powershell
git init -b main
```

```powershell
git subtree add --prefix=nexus-r <carpeta de NEXUS> master
```

```powershell
git subtree add --prefix=bot-discord <carpeta del bot> main
```

`git subtree` mete el historial completo de otro repositorio dentro de una subcarpeta. A diferencia de los submódulos, quien clona este repositorio lo recibe todo de una vez, sin pasos extra.
