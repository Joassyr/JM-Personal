# Sonora Studio

Estudio de sonido en el navegador para **teatro y cine**: score, soundtrack, ambientes, foley, walla, voz y narración, diseño sonoro, mezcla, masterización y **la función en vivo**. Incluye el plan completo de la obra **«Se nos ha dado un niño» (Obra navideña 2026)**, transcrito del guion técnico musical v3.

## Dos formas de usarlo

### 1. Solo, en tu computadora
Abre `index.html` en Chrome, Edge, Firefox o Safari. El proyecto se guarda en un archivo `.sonora` con **⤓ Guardar** y se abre con **⤒ Abrir** (barra de vistas, a la derecha).

### 2. En equipo, en tiempo real (recomendado)
Una computadora hace de servidor y el resto entra desde el navegador.

1. Instala **Node.js** (https://nodejs.org). No hace falta instalar nada más.
2. Inicia el servidor:
   - Windows: doble clic en `iniciar-servidor.bat`
   - Mac / Linux: `./iniciar-servidor.sh` (o `node server/server.js`)
3. La consola muestra las direcciones, por ejemplo `http://192.168.1.20:8080`. Los demás músicos la abren desde su PC en la misma red.
4. La **primera persona** que entra crea la cuenta de **administrador**. Desde **👥 Equipo** crea las cuentas de los demás y asigna permisos.

**Fuera de la red de la iglesia:** usa un túnel seguro, como Tailscale (gratuito, crea una red privada entre sus equipos) o Cloudflare Tunnel. La grabación con micrófono exige `https` o `localhost`. Con Tailscale o Cloudflare Tunnel (https), o en la propia PC del servidor, funciona sin cambios.

Los datos del servidor (usuarios, proyecto y audio) quedan en `server/data/`. **Haz copia de esa carpeta** antes de la función.

### Roles y permisos

| Rol | Por defecto puede |
|---|---|
| Administrador | Todo, más crear y quitar usuarios y cambiar permisos |
| Productor | Editar todo el proyecto, mezcla, máster, producción y la función |
| Músico | Editar **sus** pistas (las que crea y las que le asigne el administrador), mezcla de sus pistas, producción y subir audio |
| Operador de función | Solo la vista Función (disparar cues) |
| Oyente | Ver y escuchar |

Cada permiso se puede activar o desactivar por persona. El servidor valida cada cambio: si alguien edita algo sin permiso, el cambio se revierte en su pantalla.

**En tiempo real:** los cambios se sincronizan por pista en menos de medio segundo, junto con el audio. Además hay presencia (quién está en qué pista), chat del equipo y **⇄ Escucha conjunta**: cuando alguien da Play, reproducen todos los que la tengan activa. Cada persona escucha el audio en su propia computadora; el servidor no transmite el sonido en vivo.

## Vistas

**Obra**
- **6 · Producción**: tablero con los 78 sonidos de la obra (leitmotivs, AMB-01…11, ST-00…20, TR-01…03, VOZ y las cues FX que llevan pista). Cada uno tiene estado, responsable, audio vinculado y una **receta sugerida** ✦. También incluye mapa de escenas, lista de cues, leitmotivs y su evolución, decisiones pendientes y una **Guía para empezar**.
- **7 · Diseño**: 28 generadores procedurales (viento, noche, fogata, sala de piedra con los 3 estados de AMB-01, templo, multitud/walla, susurros, risas, pasos, puerta, taller, pergaminos, apariciones celestiales, barridos de luz y sombra, latidos, rugidos, espadas, choque con corte seco…), con capas. También tiene **Narración**: teleprompter con el texto de Isaías, grabación de tomas, procesos de voz (narrador, celestial, tinieblas, fuera de escena) y una voz de referencia del sistema.
- **8 · Función**: reproductor de cues para el operador. Botón **GO** (Espacio), cue en espera con su disparo («“Sin Dios”») y la siguiente, protección contra doble GO, cue de **SILENCIO** (FX-46) que corta todo, resaltado de la **cadena clave del choque al nacimiento**, fundidos, bucles, encadenado, **Fundir todo** (Esc) y **Pánico** (Shift+Esc).

**Estudio**
- **1 · Arreglo**: multipista; cada pista tiene una categoría (SC, ST, AMB, FOL, WAL, VOZ, SFX) que la envía a su bus.
- **2 · Sesión**: clips en bucle y escenas, al estilo Ableton.
- **3 · Mezcla**: canales, **buses por categoría** y máster.
- **4 · Editor**: edición por muestras, con procesos de voz, cambio de tono que conserva la duración y loop sin costura.
- **5 · Máster**: cadena de masterización con presets, exportación de la mezcla y de **stems por pista o por categoría**.

## Sobre las recetas y los generadores

Las recetas ✦ son **sugerencias** de Sonora para empezar. El guion no las define: se proponen a partir de su descripción de cada sonido. Sirven para ensayar y como base de diseño. Para lo que el guion marca como clave, conviene grabar o usar audio real con licencia: el **llanto del bebé (FX-47)** sintético es solo un marcador de ensayo. Los leitmotivs los compones y tocas tú (Fase 1 del guion).

## Estructura

```
sonora-studio/
├── index.html · css/style.css
├── js/engine.js         motor de audio, canales, máster, biblioteca, WAV
├── js/sfxgen.js         generadores de diseño sonoro y procesos de voz
├── js/obra-template.js  plan de la obra (guion técnico v3)
├── js/app.js            estudio: arreglo, sesión, mezcla, editor, máster
├── js/production.js     Producción, Diseño y Función
├── js/collab.js         acceso, permisos, sincronización, chat, archivo local
├── server/server.js     servidor de colaboración (Node.js, sin dependencias)
└── iniciar-servidor.bat / .sh
```
