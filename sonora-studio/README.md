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

## Lo nuevo (v0.3)

| Qué | Dónde | Notas |
|---|---|---|
| **Separar pistas, tono y tempo** | Estudio → *Separar* | mp3, wav, m4a, flac, ogg y mp4 (audio del video). Voz · Batería · Bajo · Otros, con mezclador propio. Detecta BPM y tonalidad. |
| **Instrumento + arpegiador** | Estudio → *Instrumento* | 9 sonidos, arpegiador sincronizado al tempo, teclado en pantalla, del computador o MIDI; graba en una pista. |
| **Plugins** | 🔌 en la barra y en el panel de cada pista | 5 efectos incluidos + los tuyos en `.js` (ejemplo en `plugins/`). |
| **Importar guion técnico** | Obra → *Producción* → «Importar guion técnico» | Lee `.docx`, `.txt` o `.md` y arma escenas, catálogos y cues. |
| **Live** | Escenario → *Live* | Setlist, secciones con salto en cola, click, voces guía y salida dividida guía/secuencia. |
| **Visual** | Escenario → *Visual* | Capas y columnas de video, imagen, texto, audio y generadores para la pantalla LED. |
| **Pads** | En Live y Visual | 16 pads con funciones asignables (2 bancos de 8, como el AKAI MPK mini). |
| **MIDI** | 🎹 en la barra | Teclas → Instrumento, pads → Pads, perillas → volúmenes; modo «Aprender». |
| **Control desde el celular y OSC** | 📱 en la barra | Página web para el celular y puente OSC (TouchOSC, etc.). Requiere el servidor. |
| **Interfaz personalizable** | ⚙ en la barra | Temas, acento, tamaño, paneles que se mueven y redimensionan; se guarda por usuario. |
| **Autoguardado** | Modo local | El proyecto se guarda solo en el navegador; al volver aparece «Continuar». |

### Separación de pistas: dos métodos

- **Rápida (incluida):** análisis de señal en tu navegador (separación armónico‑percusiva + extracción del centro estéreo). No instala nada. Funciona mejor cuando la voz está al centro de una mezcla estéreo; con archivos mono o mezclas densas deja restos. Es útil para ensayar y armar pistas, no iguala a las apps de IA.
- **IA · Demucs (opcional):** el mismo tipo de modelo que usan las apps comerciales. Se instala una vez en la PC del servidor y aparece la opción en *Separar*:

```bash
pip install demucs
```

Necesita Python y descarga el modelo la primera vez (varios cientos de MB). Sin tarjeta gráfica tarda unos minutos por canción.

El **cambio de tono y tempo** usa *phase vocoder* con enganche de fase: conserva la duración al transponer y el tono al cambiar la velocidad. No conserva formantes: con cambios grandes las voces se notan procesadas, como ocurre en cualquier programa sin esa función.

### Live: reproducir secuencias

1. Agrega una canción: pistas sueltas (stems), desde *Separar* o desde el *Arreglo*.
2. Pon el **BPM** correcto y marca las **secciones** (Intro, Verso, Coro…) con «+ Marcar aquí» mientras suena, o en «Editar secciones» por número de compás.
3. En la función, toca una sección: queda **en cola** (parpadea) y entra **al terminar la sección actual** (o en el próximo compás, o de inmediato). «Repetir sección» la mantiene en bucle.
4. **Salida dividida:** la guía (click y voces) sale por un lado y la secuencia, en mono, por el otro. Con un cable en Y o una interfaz de 2 salidas mandas la guía a los in‑ear y la secuencia a la consola. Las **voces guía** se graban con tu voz (1,5 s cada una); si no grabas, suenan dos tonos de aviso.

### Visual: pantalla LED

Arrastra generadores, imágenes, videos o sonidos a las celdas. Cada fila es una capa (opacidad, fusión, fundido); cada columna lanza todas las capas a la vez. «Abrir salida» crea la ventana para la pantalla: arrástrala al monitor LED y pulsa «Pantalla completa». Una cue de la **Función** puede cambiar la columna visual o saltar de sección en Live (Inspector → «Al disparar, además»).

### MIDI (AKAI MPK mini)

Conéctalo por USB y abre 🎹. Viene preajustado: pads en el canal 10 (notas 36–51), perillas K1–K8 (CC 70–77) y sustain. Si tu MPK usa otro programa, usa «Aprender». Requiere Chrome o Edge (Safari y Firefox tienen soporte MIDI limitado).

### Control desde el celular y OSC

Con el servidor iniciado: en la PC de la función abre 📱 y activa «Este equipo recibe el control remoto». En el celular abre `http://IP-del-servidor:8080/remote.html`. Para apps OSC, el administrador activa el puerto UDP (9000 por defecto) en ese mismo diálogo, donde está la lista de direcciones (`/sonora/go`, `/sonora/pad/1`, `/sonora/section/2`…).

### Plugins

Sonora corre en el navegador y **no puede cargar VST/AU**. En su lugar tiene una API de plugins en JavaScript (Web Audio). `plugins/ejemplo-eco-pingpong.js` está comentado paso a paso. Instala solo plugins de confianza: son código.

### Donaciones (preparado, apagado)

`config.js` tiene `support.url` (enlace de donación) y `support.reminder` (recordatorio amable cada N aperturas, al estilo WinRAR). Hoy están vacíos: no aparece nada. `SonoraEdition.has()` es el único punto donde una edición futura consultaría una licencia; hoy siempre devuelve verdadero y ninguna función depende de un pago.

### Instalar como aplicación

Con el servidor iniciado, Chrome y Edge ofrecen «Instalar Sonora Studio» (ícono en la barra de direcciones): queda con su propio ícono y ventana.

## Vistas

**Escenario**
- **9 · Live** y **0 · Visual**: ver arriba.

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
- **Instrumento** y **Separar**: ver arriba.

## Sobre las recetas y los generadores

Las recetas ✦ son **sugerencias** de Sonora para empezar. El guion no las define: se proponen a partir de su descripción de cada sonido. Sirven para ensayar y como base de diseño. Para lo que el guion marca como clave, conviene grabar o usar audio real con licencia: el **llanto del bebé (FX-47)** sintético es solo un marcador de ensayo. Los leitmotivs los compones y tocas tú (Fase 1 del guion).

## Estructura

```
sonora-studio/
├── index.html · remote.html (celular) · config.js · css/style.css
├── js/engine.js         motor de audio, canales, máster, biblioteca, WAV
├── js/dsp.js            worker: tono/tempo, separación, BPM y tonalidad
├── js/sfxgen.js         generadores de diseño sonoro y procesos de voz
├── js/obra-template.js  plan de la obra (guion técnico v3)
├── js/app.js            estudio: arreglo, sesión, mezcla, editor, máster
├── js/plugins.js        API de plugins y efectos incluidos
├── js/production.js     Producción, Diseño y Función
├── js/script-import.js  importar guion técnico (.docx / .txt)
├── js/stems.js · instrument.js · pads.js · live.js · visual.js · midi.js
├── js/remote.js         receptor del control remoto
├── js/layout.js         personalización, «Acerca de», edición
├── js/collab.js         acceso, permisos, sincronización, autoguardado
├── plugins/             ejemplo de plugin
├── server/server.js     servidor: equipo, audio, OSC, Demucs (Node.js, sin dependencias)
└── iniciar-servidor.bat / .sh
```
