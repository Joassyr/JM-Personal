# Soli

> **Antes se llamaba Sonora Studio.** Soli viene de *Soli Deo Gloria*, «solo a Dios la gloria», la firma con que Bach cerraba sus partituras (SDG); y en música, *soli* significa «solos». Los archivos de proyecto ahora son **`.soli`** (los `.sonora` antiguos se siguen abriendo). Por dentro se conservan los nombres técnicos antiguos (variables `SONORA_*`, la base de datos del navegador) para no perder tu trabajo ni tus ajustes.

Estudio de sonido en el navegador para **teatro y cine**: score, soundtrack, ambientes, foley, walla, voz y narración, diseño sonoro, mezcla, masterización y **la función en vivo**. Incluye el plan completo de la obra **«Se nos ha dado un niño» (Obra navideña 2026)**, transcrito del guion técnico musical v3.

## Cómo abrirlo

**La primera vez (5 minutos):**

1. Instala **Node.js**, versión «LTS», desde https://nodejs.org (siguiente, siguiente, finalizar).
2. Descarga la carpeta `sonora-studio` y guárdala donde quieras, por ejemplo en el Escritorio.
3. Usa **Chrome** o **Edge** como navegador: son los que manejan MIDI y grabación.

**Cada vez que lo uses:**

- **Windows:** doble clic en **`ABRIR SOLI.bat`**.
- **Mac:** doble clic en **`Abrir Soli.command`**. La primera vez: clic derecho → Abrir, porque macOS pide confirmación.
- **Linux:** `./abrir-soli.sh`.

Se abre el navegador con Soli. Deja abierta la ventana negra (la consola): mientras esté abierta, Soli funciona. Para cerrar el programa, ciérrala.

- **La primera vez** Soli te pide crear tu cuenta. Esa cuenta es la del **administrador**. Desde el botón de personas («Usuarios y permisos», a la derecha de la segunda barra) creas después las cuentas de los demás músicos.
- **Si no instalaste Node.js**, el mismo archivo abre Soli en modo «solo en esta PC». Sirve para producir, pero sin trabajo en equipo, control desde el celular ni separación con IA.

**Los otros dos músicos** abren desde su PC, en la misma red, la dirección que muestra la consola, por ejemplo `http://192.168.1.20:8080`. No instalan nada.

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

### Cómo actualizar (sin perder tu proyecto)

1. Cierra la ventana negra de Soli.
2. Descarga la versión nueva (en GitHub: **Code → Download ZIP** de la rama, o el enlace que te comparta el administrador).
3. Descomprímela **encima de la carpeta que ya tienes**, aceptando reemplazar los archivos. Tu carpeta `server/data` (usuarios, proyecto y audio) no viene en el ZIP, así que queda intacta.
4. Abre `ABRIR SOLI.bat`. La ventana negra y la pantalla de inicio muestran la versión («Soli 0.7.1»): si dice otra, abriste la copia vieja.

### Si no abre

1. **¿Quedó abierta una ventana negra de una versión anterior?** Ciérrala (o reinicia la PC) y vuelve a abrir `ABRIR SOLI.bat`. Ahora Soli lo detecta y lo avisa.
2. **¿Descargaste la versión nueva en otra carpeta?** Copia la carpeta `server/data` de la versión anterior a la nueva: ahí están tus usuarios, el proyecto y el audio. Si no la copias, Soli empieza en blanco y te pide crear la cuenta otra vez.
3. **¿La ventana negra muestra un error?** Tómale una foto: el mensaje dice qué pasó. La ventana ya no se cierra sola cuando hay un error.
4. Si el navegador no se abre solo, entra a mano a `http://localhost:8080`.
5. **¿Se queda en «Conectando con el equipo…»?** Era un error de la versión 0.6, corregido en la 0.7. Chrome no deja encender el audio hasta que haces clic, y cuando Soli entraba solo con tu sesión recordada se quedaba esperando ese permiso. Ahora abre igual y enciende el audio con tu primer clic. Si alguna vez algo falla al abrir, Soli muestra el motivo y los botones «Reintentar» y «Entrar de nuevo», en vez de quedarse cargando.

Desde la versión 0.6, Soli abre al instante aunque tengas instalada la separación con IA. Antes revisaba la IA antes de abrir, y eso podía tardar varios minutos con la ventana negra en silencio.

## Lo nuevo (v0.15.2): más seguro y confiable para la función, y exportar en el Arreglo

- **Exportar en el Arreglo:** botón **⤓ Exportar…** en la barra del Arreglo. Eliges **el arreglo completo**, **todas las pistas por separado** (en un ZIP o sueltas), **solo una pista** o **por categoría**; **todo** o **solo la región del bucle**; **44,1 o 48 kHz** y **16 (con dither), 24 o 32 bits**. Cada pista tiene además su botón **⤓** para bajar solo esa.
- **Función al recargar:** si la página se recarga o se cierra en plena función, al volver **no suena nada solo** y queda **en espera la misma cue**. Los audios enlazados por nombre ahora se guardan con el proyecto.
- **Seguridad del servidor:** ya no se cae con direcciones mal escritas; los audios subidos no pueden ejecutar código; la sesión solo vive en una cookie protegida (el navegador ya no guarda el token); 5 intentos fallidos de contraseña → espera; la primera cuenta de administrador solo se crea desde la PC del servidor; OSC puede aceptar **solo las IP de tus controles** (⚙ Control remoto); los datos dañados de otro equipo se ignoran con aviso, sin romper Live ni Función.
- **Si algo falla al abrir**, la pantalla de inicio lo dice y ofrece **Copiar informe** (también en ⚙ → Acerca de). El servidor guarda sus errores en `server/data/errors.log`.
- **Aviso al entrar por la red** (`http://IP`): dice qué desactiva el navegador ahí (micrófono, MIDI, salida de audio…) y que la función se abra con `http://localhost`.
- Arreglado: al borrar una pista en un equipo, los otros no se actualizaban.
- Las pruebas funcionan desde cualquier carpeta (`bash pruebas/suite.sh`).

## Lo nuevo (v0.15.1): Separar descarga por pista y tempo en BPM

- **Descargar pistas:** en *Exportar…* eliges **todas** (un solo ZIP, o archivos sueltos) o **solo una** («Solo una pista»). Cada fila tiene además su botón ⤓ para bajar solo esa pista en WAV.
- **Tempo en BPM:** la barra de abajo muestra el tempo en BPM (se puede escribir) con botones **−5 −1 +1 +5**. Si el BPM detectado está mal (el doble o la mitad), toca «orig. N» y corrígelo.
- Arreglado: si separabas con el tempo o el tono ya cambiados, las pistas podían salir sin ese cambio.

## Lo nuevo (v0.15): interfaz más limpia, ordenada e interactiva

Un solo sistema visual en todos los módulos (hoy la barra superior y el resto usaban paletas distintas). Todo está en `css/polish.css`, que se carga al final.

- **Un solo acento.** El verde azulado de la barra pasa a toda la app (botones, deslizadores, selección, foco). Quien tenía el violeta de fábrica se pasa solo al nuevo; quien eligió otro color en ⚙ → Color de acento lo conserva. Los colores de las categorías de sonido (Score, Ambiente, Foley…) no cambian: identifican contenido.
- **Superficies planas.** Se quitaron degradados y brillos decorativos (botón GO, tecla activa de Live, canal Máster, Piano roll, Pro Tools del Máster).
- **Respuesta al tocar.** Todo botón se hunde un poco al pulsarlo (100–160 ms, curva ease-out) y todo control tiene foco visible con el teclado. Las acciones de teclado repetidas (atajos, cambio de módulo) no se animan. Si el sistema pide «reducir movimiento», no hay animaciones.
- **Estados vacíos que dicen qué hacer:** Arreglo sin clips, Editor sin clip (botón «Ir al Arreglo») y Piano roll sin notas (Importar archivo / Entrada de notas).
- **Arreglo:** el nombre de cada pista deja de ser un bloque de color saturado; el color queda en un cuadrito.
- **Partitura:** herramientas del Piano roll agrupadas en dos filas (herramienta · cuadrícula · vista / edición), listas de pistas sin texto cortado y sin barra lateral de color.
- **Función:** los botones GO selected / Omitir / Pausa todo ya no se salen del panel.
- Texto secundario con contraste ≥ 4,5:1.

Probado con `test25` (acento y migración, estados vacíos, pulsación, foco, movimiento reducido, texto sin recortar, sin errores) y toda la batería anterior.

## Lo nuevo (v0.14): Partitura (piano roll y partitura), pistas movibles en el Arreglo

### Arreglo: mover y reordenar pistas
- **Arrastra la cabecera de una pista** (o su asa ⋮⋮, a la izquierda) hacia arriba o hacia abajo: una línea marca dónde caerá.
- También: **Alt+↑ / Alt+↓** con la pista seleccionada, o el menú **⋯** de la pista: Subir, Bajar, Mover al inicio, Mover al final.
- Se deshace con Ctrl+Z y el nuevo orden se sincroniza con el equipo.

### Partitura (Estudio → Partitura, tecla 9)
Un módulo para **crear y editar música al detalle** e **importar MIDI y MusicXML**. Tiene tres vistas de la misma música: **Piano roll**, **Partitura** y **Dividida**.

**Importar.** Botón «Importar…» o arrastra el archivo sobre el módulo. Admite `.mid`, `.midi`, `.musicxml`, `.xml`, `.mxl` y `.soli-pieza`, hasta 20 MB.
- Al terminar aparece un **informe** con lo que se importó, lo que se aproximó, lo que se ignoró y los avisos. Se puede guardar como texto.
- El MIDI y el MusicXML de una misma música dan las mismas notas, inicios y duraciones.
- El DOCTYPE de los MusicXML se ignora: Soli no descarga nada de internet.
- Los MIDI SMPTE, los de formato 2 y los MusicXML «timewise» se rechazan con un mensaje claro.

**Piano roll (al estilo FL Studio).**
- **Herramientas:** Lápiz (P), Pincel (B), Seleccionar (E), Borrar (D), Cortar (C) y Unir (J).
- **Con el ratón:**
  - El botón derecho borra.
  - Mayús+arrastrar copia.
  - Alt quita la cuadrícula.
  - Ctrl+arrastrar selecciona.
  - Rueda: desplazar. Ctrl+rueda: zoom horizontal. Alt+rueda: zoom vertical.
- **Cuadrícula:** de 1 compás a 1/64, normal, con puntillo, tresillo, quintillo o septillo. Respeta los cambios de compás.
- **Herramientas de edición:**
  - Cuantizar (Q) con fuerza, ventana y swing, y vista previa.
  - Humanizar, Legato, Staccato y Resolver superposiciones.
  - **Variaciones de motivo:** transponer, ×2, ×½, inversión, retrógrado, y pasar a mayor o a menor.
- **Atajos:**
  - ↑/↓ transponen (con Mayús, una octava).
  - ←/→ mueven por la cuadrícula (con Mayús, un tick).
  - Ctrl+C, X, V y D copian, cortan, pegan y duplican. Ctrl+A selecciona todo.
  - Ctrl+Z y Ctrl+Mayús+Z deshacen y rehacen sin límite; un arrastre se deshace de una sola vez.
- **Carriles:**
  - Velocity, con «Escalar %».
  - CC1, CC7, CC10, CC11 y CC64, pitch bend y presión, con «Reducir puntos».
  - **Tempo:** Mayús+arrastrar dibuja una rampa (accelerando o ritardando).
- **La regla:**
  - Clic: ir a ese punto.
  - Arrastrar: marcar el bucle.
  - Botón derecho: marcador, cambio de tempo, de compás o de tonalidad.
- **Vista:**
  - Notas fantasma de las otras pistas; doble clic en una para ir a su pista.
  - Color por pista, por velocity o por voz.
  - Resaltar y bloquear a una escala.
  - Inspector numérico: inicio, duración, tono, velocity, voz y pentagrama.
  - Deletreo ♯, ♭ o automático.
- **Grabar** (●, R) desde el teclado MIDI, con cuenta atrás, metrónomo y cuantizar al grabar opcional.
- **Paso a paso:** con el teclado MIDI, el teclado en pantalla o las teclas A W S E D F T G Y H U J K.

**Partitura (al estilo MuseScore y Sibelius).**
- La dibuja Verovio, incluido en Soli: funciona sin internet.
- Dibuja claves (también con 8va), armaduras, alteraciones, ligaduras, tresillos, voces, dos pentagramas para piano e instrumentos transpositores.
- Muestra la partitura en panorámica o en páginas, con tamaño, transposición solo de la vista y sonido real o escrito.
- **Clic en una nota** la selecciona también en el piano roll, y al revés.
- Durante la reproducción resalta lo que suena y sigue el cabezal.
- Se exporta a **SVG**, o a **PDF** con «Imprimir».
- **Entrada de notas (N):**
  - Letras A–G: escriben la nota según la armadura.
  - 1–7: duración (5 = negra). «.» pone puntillo; 0, silencio.
  - Mayús+letra: acorde. «+»: ligadura.
  - ↑/↓: semitono (con Ctrl, octava).
  - Alt+1–4: voz.

**Sonido.**
- Los instrumentos General MIDI están sintetizados en Soli, sin descargas. La percusión va por el canal 10.
- También puede usar un **SoundFont (.sf2) tuyo**: Pieza → Sonido.
- Suena por el mismo motor de Soli, por defecto en el bus Score; se puede elegir una pista del Arreglo con sus efectos.
- Las notas se programan con adelanto: aunque la pantalla se trabe 2 segundos, el audio no se corta.

**Exportar y congelar.**
- **Exportar:** MIDI (formato 1, 960 PPQ por defecto, como tu biblioteca de leitmotivs), MusicXML 4.0, `.mxl` y `.soli-pieza`. El `.soli-pieza` guarda todo, sin pérdidas.
- **Congelar a audio:** WAV 48 kHz / 24 bits, completo o un archivo por pista. Queda en la biblioteca (categoría «Partitura») y, si quieres, en una pista nueva del Arreglo, listo para Live o un cue de Función.
- **Para la función usa el audio congelado:** es lo más fiable.

**Guardado.**
- Las piezas viajan con el proyecto (servidor y autoguardado local) y se recuperan al reabrir sin reproducir nada solo.
- Cada pieza guarda motivo, variante y «usado en», por ejemplo C1 ↔ SFX-02-01.

**Límites.**
- Un navegador no puede abrir plugins VST/AU dentro de la Partitura: exporta el MIDI a tu DAW o congela con el SoundFont.
- No incluye maquetación profesional de páginas, partes extraídas, dinámicas ni letra editables, ni abrir `.mscz` o `.sib`. Con MuseScore y Sibelius el intercambio es por MusicXML.

## Lo nuevo (v0.13): plugins de Native Instruments y Spitfire, «Listo» al terminar, pads de adoración, Diseño más real

### Plugins de Native Instruments, Spitfire Audio y otras marcas
Los plugins VST3 / AU son programas nativos de Windows o Mac y ningún navegador puede abrirlos dentro. Soli los usa igual, de dos formas:
- **Plugin externo (Kontakt, Komplete, Spitfire):** en **Instrumento → Sonido**. Soli manda las notas del AKAI (y el sustain, el pitch bend y la rueda) por MIDI a **Kontakt o Komplete Kontrol** abiertos como aplicación, o a cualquier programa que cargue plugins. El sonido vuelve a Soli por un cable de audio virtual y pasa por la pista: efectos, mezcla y grabación.
  - **«Medir latencia»** mide la ida y vuelta. Al grabar, Soli la descuenta y la toma queda en su lugar.
  - **«Cómo conectarlo…»** explica la preparación paso a paso para Windows y Mac. Se hace una sola vez: loopMIDI o el controlador IAC para el MIDI, y VB-CABLE o BlackHole para el audio.
  - Komplete Kontrol también carga instrumentos de otras marcas compatibles con NKS, como muchos de Spitfire.
- **Librería SFZ · SF2 · Decent Sampler:** Soli abre directamente estos formatos abiertos (por ejemplo, las librerías de Pianobook y VSCO o los SoundFonts), sin otro programa.
  - Lee zonas, capas de velocidad, notas alternadas (*round robin*), lazos (también los guardados en el WAV), afinación, volumen, paneo, ataque y relajación.
  - Las librerías quedan guardadas en el navegador: se vuelven a abrir con «Usar».
  - Los formatos cerrados (.nki de Kontakt, librerías de Spitfire) solo los abren sus propios programas: para esos está el plugin externo.

### Al terminar, «Listo»
- Las acciones muestran que están trabajando y al terminar dicen **«✓ …»**: exportar la mezcla y los stems, ajustar la biblioteca al tempo, cargar kits, exportar MIDI, medir latencia, abrir librerías, y en Diseño asignar, guardar y llevar al arreglo.
- El **conversor MP3 → WAV** termina con **«✓ Listo: N archivos convertidos a WAV»**, dice dónde quedaron y ofrece **Listo**, que cierra la ventana. «Convertir otros» queda aparte, como opción secundaria.
- **Separar** muestra «✓ Listo: N pistas separadas». «Separar otra vez» queda como opción secundaria, no como botón principal.
- Los avisos de algo terminado salen en verde con ✓, y las ventanas aparecen con una transición suave.

### Pads de Live estilo adoración (worship)
- Los timbres de los pads ya no son osciladores en vivo, que sonaban electrónicos. Cada timbre se **renderiza**:
  - varias capas desafinadas que respiran despacio;
  - coro;
  - *shimmer* de octavas que entra y sale;
  - reverb larga de catedral;
  - un bucle de 20 s sin costura.
- Timbres: **Adoración (cálido), Shimmer (celestial), Aire (etéreo), Cuerdas suaves, Profundo (oscuro), Órgano suave y Teclas ambiente**. Todos usan raíz, quinta y octava (sin tercera), así que sirven en mayor y en menor.
- Se preparan en segundo plano al abrir Live; la primera vez puede tardar unos segundos. Los proyectos anteriores pasan solos al timbre equivalente.

### Diseño: sonidos más reales
- Cada sonido de Diseño tiene ahora **«Más real»**:
  - **Grabación real (Freesound.org):** grabaciones reales con licencias libres. Soli arma la búsqueda a partir del sonido y sus perillas (por ejemplo, «Pasos · piedra» busca «footsteps stone walking»). Puedes escuchar cada resultado y traerlo con **«Usar»**. El crédito (nombre, autor, licencia) queda guardado en el plan de la obra para el programa de mano.
  - **Con IA (ElevenLabs):** crea una versión realista con una descripción armada desde las mismas perillas.
  - **Sintético:** el generador de siempre, sin internet, ahora como opción plegada.
- **Freesound es gratis:** crea una cuenta en freesound.org, pide la clave en freesound.org/apiv2/apply y el administrador la pega en Diseño → «Más real». La clave queda solo en la PC del servidor.

## Lo nuevo (v0.12): metales y percusión con el AKAI, MP3 → WAV, barra superior terminada

### Arreglos de metales desde el piano
En **Instrumento → Sonido → Metales**: Trompeta, Trompeta con sordina, Fliscorno, Trombón, Corno francés, Tuba y Sección de metales. Se tocan con el teclado del MPK mini (o el de la pantalla o el del computador).
- **Suenan como metales:** el brillo depende de la fuerza con que tocas, el ataque tiene el «labio» y el soplo del instrumento, y el vibrato entra tarde. La **rueda/joystick de modulación** del MPK (CC1) añade vibrato.
- **Registro real:** las teclas que el instrumento no alcanza se ven apagadas, y Soli avisa si tocas fuera del registro. La tarjeta «Arreglo para…» muestra el registro cómodo.
- **Nota escrita:** al tocar ves la nota que suena y la que se escribe, por ejemplo «Suena Si♭4 · se escribe Do5 (trompeta en Si♭)», y lo mismo para el corno en Fa.
- **Partitura:** con «● Grabar en la pista» se graba el audio **y las notas**. Cada toma se exporta a **MIDI** tal como suena (para MuseScore, Sibelius o un DAW) o **ya transportada** para que el trompetista la lea directamente.

### Percusión y efectos en los pads
- Los **16 pads** están ahora también en **Instrumento** (además de Función → Lanzador). Cada golpe responde a la fuerza con que tocas el pad.
- **Cargar kit…** pone en el banco A, el B o los 16 pads uno de estos kits, sintetizados dentro de Soli (sin archivos ni internet):
  - **Batería:** bombo, caja, hi-hats, toms, platos, aro, palmas, pandereta, shaker, cencerro…
  - **Percusión orquestal:** timbales, bombo de concierto, redoble, platillos, plato en crescendo, gong, triángulo, campana tubular, glockenspiel, woodblock, castañuelas, cajón…
  - **Efectos de obra:** trueno, campanas de iglesia, puerta, pasos, destello, aparición, latidos, rugido, espadas, multitud, viento, lluvia…
- Con **«y en las teclas»** el mismo kit queda también en el teclado (C1 = primer pad).
- En **Diseño**, cualquier sonido que generes va a un pad con **«→ Pad…»**.
- Cargar un kit se deshace con Ctrl+Z.

### Convertir MP3 a WAV
En **Separar → «Convertir MP3 a WAV…»** (o «MP3 → WAV» con una canción abierta):
- **Un archivo, varios o carpetas enteras** (con subcarpetas). Elige o arrastra.
- Cada WAV **conserva la frecuencia original** del MP3 (o la que elijas: 44,1 o 48 kHz) y se guarda en **16 bits** (con dither), **24 bits** o **32 bits flotante**.
- **Dónde se guarda:** en Chrome o Edge, en una carpeta «WAV» dentro de la carpeta original (repitiendo sus subcarpetas) o en la carpeta que elijas. Si no, en un ZIP o como descarga directa.
- Todo se convierte en tu computador; no se sube nada. Si un archivo está dañado se marca y sigue con los demás. Opcional: también M4A, AAC, OGG, OPUS, FLAC y AIFF.

### Barra superior terminada (fases 3 y 4)
- **Segunda fila:** navegación por grupos con una sola marca para la vista activa (línea verde azulada); el número de cada vista va en su tooltip. A la derecha, con iconos: ✦ Asistente · Nuevo · Abrir · ··· · estado · Escucha conjunta · Chat · Usuarios · conectados · tu cuenta. **La lista de conectados ya no te incluye**: tú tienes tu propio botón.
- **Pantallas estrechas:** primero se ocultan las etiquetas de grupo, luego el nombre del proyecto. MIDI, Plugins, Remoto y Ayuda pasan a un menú **···**. Exportar queda solo con su icono y se oculta el TIEMPO. Al final la navegación se desplaza (con un borde desvanecido) y la vista activa se mueve sola a la vista. Transporte, posición, BPM y compás no se ocultan nunca.
- **Teclado:** Tab recorre las dos filas en orden, con foco visible. Enter activa el botón enfocado. Espacio sigue siendo Play / GO.
- Informe y capturas: `docs/diseno_header/informe_final.md`.

## Lo nuevo (v0.11): se llama Soli y la barra superior es nueva

- **Nuevo nombre:** Soli. Cambian el título, el logo, los lanzadores (`ABRIR SOLI.bat`, `Abrir Soli.command`, `abrir-soli.sh`), los mensajes y la extensión de los proyectos (`.soli`).
- **Barra superior, fila 1, rediseñada** según «Soli · Rediseño del Header» (`docs/Sonora_Header_rediseno.md`, fases 1 y 2):
  - Un solo acento verde azulado para «activo»; rojo solo para grabar. Planos, sin degradados ni sombras.
  - **Transporte en dos grupos** (Inicio · Stop · Play · Rec · ▾ y Bucle · Metrónomo). Stop queda marcado cuando está parado; Play muestra pausa al reproducir; al grabar se enrojece el borde del display.
  - **Display unificado:** posición, tiempo, BPM y compás en un solo bloque de ancho fijo.
  - **Nombre del proyecto y estado de guardado** junto al logo (solo con datos reales: «Sincronizado», «Guardando…», «Guardado 21:55»).
  - **Iconos SVG** (conjunto Lucide, local) y **tooltips propios** con el atajo; todos los botones solo-icono tienen etiqueta para lectores de pantalla.
- **Funciona sin internet:** las fuentes Inter y JetBrains Mono ya van dentro del programa (`fonts/`), no se piden a Google.
- Documentación de las fases en `docs/diseno_header/`.

## Lo nuevo (v0.10): Función, motor de cues para teatro

Basado en la especificación «Soli · Cue Engine para teatro» (inspirada en Show Cue Systems). **Live** queda para tocar con la banda en los servicios; **Obra → Función** es para obras, teatro y presentaciones.

### La lista de cues

- Cada cue tiene **sub-cues**: audio, control de otras cues (stop, fade-out y stop, soltar bucle, hibernar, reanudar, **PÁNICO**), cambio de nivel, crossfade, ir a, invocar, envío a la consola (OSC o MIDI), acción de Soli (por ejemplo, Live) y nota o memo.
- **Activación:** manual (GO), auto-start (después del inicio, después del final o X s antes del final de otra cue, con retardo), tecla rápida (disparo, alternar o mientras se mantiene), invocable (hasta 4 parámetros, `$nombre`) o marcador de otra cue.
- **Audio:** inicio y fin, fades con curva lineal o logarítmica, **bucle sin costura** con número de vueltas o infinito y **soltar bucle**, nivel y pan **por zona**, nivel bajo diálogo, envolvente de nivel e inicio relativo o «al terminar el audio anterior» (stinger + cama con un solo GO). Los archivos nunca se modifican.
- **Zonas:** frente, sub, laterales, atrás y arriba. En estéreo se mezclan en 1‑2; con una interfaz (o la X32 por USB) de más canales, cada zona sale por sus canales (mapa editable). Máster con mute y dim, y medidores peak y RMS por zona.
- **Estados** con color e icono: en espera, agendada, sonando, fundiendo, en pausa, hibernando, terminada, omitida, deshabilitada y error.

### Operar

| Tecla | Acción |
|---|---|
| Espacio | GO: dispara la cue en espera y pasa a la siguiente manual |
| Enter | Go selected (la cue resaltada, sin mover la espera) |
| S | Omitir |
| Esc | **STOP ALL** (con rampa de 8 ms, sin chasquido) |
| Shift + Esc | Fade All (1 s, configurable) |
| Ctrl + U | Pausa y reanudar todo |
| Ctrl + Espacio | GO aunque suene una cue exclusiva |
| ↑ ↓ Inicio Fin · Ctrl + F | Mover la espera · buscar |
| Num + / − / * · Shift + Num − | Máster ±2 dB / 0 dB · mute |
| Alt + 1…8 | Banco de teclas rápidas |

- **Modo función** bloquea la edición; **modo ensayo** la permite. Cues **exclusivas** (bloquean GO) y con **confirmación** (dos GO).
- Las cues **en vivo** se ven como alerta, con botón de **respaldo**.
- Panel **Teclas** (Quick Hits) con volumen, repetir y parar; avisa de teclas repetidas o que chocan con los atajos.
- **Avisos:** archivo faltante, pico por encima de −1 dBFS, dispositivo desconectado, audio detenido y pérdida del foco del teclado (barra roja).
- **Registro** de todo lo que pasó (exportable a CSV), tiempos de la función, de la escena y lo que le queda a la cue.
- **Consola:** en modo **simulado** no se envía nada, solo se registra. GO, STOP ALL, Fade All y demás también se asignan al AKAI o al celular.

### Preparar

- **Importar** el guion técnico en JSON (campos de la especificación: `id`, `descripcion`, `escena`, `pagina`, `disparo`, `activacion`, `subcues`…) o una tabla CSV. Los archivos se enlazan por nombre con los sonidos del plan o de la biblioteca.
- Edición en grupo (nivel, fades, zona, escena), **renumerar** (actualiza las referencias), copiar y pegar, arrastrar para reordenar, deshacer, columnas a elegir e imprimir la lista.
- **Guardar versión de ensayo** con nombre, entre las copias de seguridad.
- El **lanzador por capas** sigue en la pestaña «Lanzador».

### Probado

Las pruebas de aceptación de la especificación pasan en el navegador:
- 12 sonidos a la vez con fades: sin clics, sin cortes y sin bloquear la interfaz.
- Con la interfaz congelada 5 s, un auto-start de +4 s sonó a tiempo (a menos de 1 ms); 100 auto-starts agendados con error < 1 ms.
- Bucle: cada vuelta exacta a la muestra, sin hueco, y soltar bucle sigue hasta el final.
- Escena I: fade-in de 8 s, BOOM que corta la crecida sin cola, eco que se apaga en 1 s, crossfade de 6 s sin detener lo demás, stinger + cama con un GO.
- Nacimiento: tras el PÁNICO hay silencio digital real (< −90 dBFS) y el llanto entra limpio y a tiempo.
- Omitir dos cues no rompe el siguiente auto-start; archivo faltante, dispositivo desconectado y pérdida de foco avisan sin caerse.

## Lo nuevo (v0.9): Live v2, como un reproductor de secuencias profesional

Basado en la especificación «Soli · módulo LIVE v2».

### Fase 0: banco de pruebas de tu equipo

Antes de mandar audio por varias salidas físicas hay que medir qué permite tu navegador con tu interfaz. Abre **http://localhost:8080/lab/live-bench.html** con Chrome o Edge y la interfaz conectada, y corre las pruebas:

| Prueba | Qué mide |
|---|---|
| T1 Canales | Cuántos canales expone la interfaz; suena un tono por canal y tú marcas dónde salió |
| T2 Loop | Un loop de 8 compases a 66 BPM durante 1 o 10 min: el desvío debe ser 0 muestras |
| T3 Memoria | 24 (o 48) stems estéreo de 5 min en RAM |
| T4 Segundo plano | Si se pierden saltos con la pestaña oculta o minimizada |
| T5 MIDI | Precisión de los cues MIDI (con loopMIDI en Windows) |
| T6 Dos salidas | Cuánto se separan los relojes de dos interfaces |
| T7 Inventario | Navegador, Node, Python y si hay Rubber Band (pedalboard o ffmpeg) |

**Copiar informe** da un JSON con la ruta recomendada (**A** canales discretos, **B1** Auto-Pan, **B2** dos interfaces). Pégalo en el chat y eliges la ruta. Mientras tanto, Live usa la ruta B1: monitor a un lado y sala al otro, como la «salida dividida».

### El motor

- Un solo reloj (el del audio). Un Worker despierta al planificador cada 20 ms: no lo frenan las pestañas de fondo.
- Cada salto, loop o cambio de sección **se agenda una sección antes**, así que **si la interfaz se congela, el audio salta igual y a tiempo**. Está probado congelando la página 1,5 s justo durante un salto.
- Los cambios cruzan en 8 ms: sin clic.

### Operar

| Tecla | Acción |
|---|---|
| Espacio | Reproducir / pausar |
| Return / Esc | Confirmar / cancelar el salto en cola |
| ← → | Mover el salto entre secciones |
| Shift + ← → | Canción anterior / siguiente (solo selecciona) |
| L | Loop: repetir la sección una vez más (con contador) |
| I | Loop infinito (también se puede dejar fijo por sección) |
| F | Fade: baja la música; click y guía siguen |
| P | Pad de tonalidad on/off |
| 1–9 | Seleccionar canción: no interrumpe la que suena |
| Shift + número | Crossfade en vivo a esa canción (2 s para cancelar con Esc) |

- **Clic en una sección = EN COLA** (parpadea); **Return** confirma y **Esc** cancela. El salto cae **al final de la sección**, en el **próximo compás** o en el **próximo tiempo**, según elijas.
- **Pausa** guarda la posición; **Stop** vuelve al inicio y cancela la cola.
- **Modo Escenario:** pantalla grande y oscura con metrónomo visual, secciones grandes, tiempo de la canción y del setlist, siguiente canción, notas del operador y acciones rápidas (silenciar click, bajar música, fade, detener todo). Mantiene la pantalla encendida.
- **Stage Lock:** mientras suena, no se puede editar ni reordenar. Se desbloquea con confirmación; el **PÁNICO** nunca se bloquea.
- **PÁNICO** con dos pulsaciones: corta Live, Función y los pads a la vez.

### Preparar canciones

- **Mapa** por compás, con notas y loop infinito por sección. **Arreglo**: el orden en que se tocan, con secciones repetidas o quitadas (‹ › −). **Arreglos con nombre** para reutilizar.
- **Tono** −6 a +6 y **tempo** ±20 BPM (admite decimales). Se **pre-renderizan** con **⚙ Preparar**, sin tocar los originales: con **Rubber Band** si tu PC lo tiene (Python `pedalboard` o FFmpeg con `rubberband`), si no, con el motor de Soli. Mientras haya pistas sin preparar, la canción no arranca. La batería y la percusión no se transponen (casilla ♯ por pista).
- **Buses:** Click, Guía, Pad, Música, Voces, FX, Ambiente y Aux. Cada uno tiene fader (80 % por defecto), M, S, medidor y zona (sala o monitor). Al agregar pistas, Soli las asigna por nombre («Click», «Drums», «Vox BGV»…).
- **Master por canción**, pan por pista.
- **Click del motor:** madera, digital, cencerro o aro; subdivisiones; acento; cuenta al iniciar. Si la canción trae click grabado, suena uno de los dos.
- **Guía dinámica:** cada sección anuncia la siguiente con su clip (voz grabada o el clip que elijas) un compás antes; si no cabe, no suena y la música no espera.
- **Transiciones al terminar:** parar, activar la siguiente, mantenerse, **AutoLink**, **Sobreponer** o **Crossfade** (potencia constante).
- **Pads por canción:** manual, con la canción, solo intro, solo final o mantener entre canciones; siguen la tonalidad de la canción que suena.
- **Automatizaciones** por compás, instantáneas o graduales (N compases), sobre el volumen o el silencio de cada bus. Al saltar, la mezcla queda en el estado correcto.
- **Cues MIDI de salida:** nota, CC o cambio de programa, en 8 buses con nombre (Letras, Luces 1 y 2…), cada uno con su puerto, canal y compensación. Se disparan en cada repetición, una vez, al entrar o al salir.
- **✓ Check Show:** archivos faltantes, stems de distinta duración, tono/tempo sin preparar, memoria, salida y MIDI.
- **⤓ Registro:** archivo con todo lo que pasó en la función.

### Función ↔ Live y la consola

- Una cue de Función puede **tocar una canción de Live** («Live: tocar canción…»), saltar de sección, hacer loop, fade o stop.
- **Enviar a la consola (OSC):** cada cue puede mandar mensajes a la consola al dispararse, una línea por mensaje (`/ch/01/mix/on 0`, `/main/st/mix/fader ,f 0.75`).
- La consola se configura en **🎚 Consola…**: IP y puerto, 10023 en Behringer X32 / Midas M32. Las PreSonus StudioLive no usan este protocolo: con ellas, usa los cues MIDI de Live.

## Lo nuevo (v0.8)

### Tu trabajo ya no se pierde

- **Refrescar o cerrar la pestaña** sin querer: el navegador pregunta antes de salir, y Soli guarda lo pendiente en ese momento.
- **«Atrás»** (en el navegador o en el botón del mouse) no sale de la app.
- Si al volver eliges empezar otro proyecto encima de uno guardado, Soli lo pregunta, y el anterior queda en **Copias de seguridad**.
- **Copias de seguridad automáticas** cada 10 minutos (si hubo cambios), y siempre antes de crear o restaurar un proyecto. En el modo equipo las guarda el servidor (`server/data/backups`, las últimas 48); en el modo local, el navegador (las últimas 15). Se recuperan en **⋯ → Copias de seguridad**.

### Nuevo proyecto

**＋ Nuevo**, junto a **⤒ Abrir**, crea un proyecto:

- vacío, con una pista por categoría;
- en blanco;
- o con la plantilla de la obra.

El proyecto actual se guarda antes como copia. En el modo equipo lo crea el administrador y todos los conectados pasan al nuevo.

### Función: lanzador por capas + cues con GO (Sesión quedó integrada aquí)

Función, en «Obra», es ahora el lugar desde donde se tira todo durante la obra:

- **Arriba, el lanzador:** una capa por pista (Score, Soundtrack, Ambientes, Foley, Walla, Voz, SFX) y columnas para cada momento de la obra.
  - Clic en una celda la dispara; otro clic la para con su fundido.
  - **▶ en la cabecera de una columna** dispara todas sus celdas a la vez.
  - Cada capa tiene volumen, **M** (silencio) y **✕** (parar).
  - Clic derecho en una celda abre sus ajustes: volumen, fade in/out y bucle. Los ambientes van en bucle por defecto.
  - **Más… → Llenar con los sonidos del plan** coloca automáticamente el audio de cada cue en su escena y su capa.
- **Abajo, la lista de cues con GO** (espacio) y el inspector. Los **pads de efectos** (opcionales) también están aquí.
- **Fundir todo** (Esc) y **PÁNICO** (Shift+Esc) también detienen el lanzador.

La vista **Sesión** desapareció de «Estudio». Las teclas de las vistas quedan: 1 Arreglo, 2 Mezcla, 3 Editor, 4 Máster, 5 Producción, 6 Diseño, 7 Función, 8 Live.

### Live: pads de tonalidad

Live ya no tiene pads de efectos: ahora tiene **pads de tonalidad**, el colchón armónico continuo de las apps de secuencias.

- 12 tonalidades. Tocar otra cruza en fundido; tocar la misma la apaga.
- Timbres: Cálido, Brillante, Aire (coro), Shimmer, Cuerdas, Órgano suave y Oscuro.
- Controles de volumen, fundido (0,2–10 s), tono (oscuro ↔ brillante) y octava.
- Suenan raíz + quinta + octava, sin tercera, así que sirven en mayor y en menor.
- **Seguir la tonalidad de la canción:** cada canción del setlist tiene ahora su **Tonalidad**; al cambiar de canción, el pad pasa a la suya.
- **Mi sonido:** elige un pad grabado por ti y di en qué tonalidad está; Soli lo afina a las 12.
- Se pueden asignar al AKAI: «Pad de tonalidad: tocar…», «…la de la canción», «…apagar», «…siguiente timbre» y el volumen en una perilla.

### Separar, como una app de práctica

- La canción arriba con su **BPM, tonalidad y duración**; el tipo de separación en una lista y **⤓ Exportar…** (pistas WAV, mezcla con tus niveles, → Live, → Arreglo, biblioteca).
- Una fila por instrumento con su onda, que se ilumina mientras suena, más M, S, volumen y panorama. Clic en la onda para saltar.
- **Barra inferior fija:**
  - reproducir (también con Espacio) y línea de tiempo;
  - **Tono − / +** y **Velocidad − / +**, que se aplican solos;
  - **Voz natural** (cambia de nota sin cambiar el timbre) y **Original** para volver.

### Máster, como un canal de mezcla

- **A la izquierda, el canal máster:**
  - **Inserts A–E:** EQ, Saturación, Compresor, Imagen estéreo, Limitador. Clic en uno abre su ventana; **⏻** lo puentea sin perder sus ajustes, y la exportación también lo respeta.
  - I/O, preset y **fader vertical** junto a los medidores L/R; doble clic en el fader lo vuelve a 0 dB.
  - Pico, RMS y pico máximo.
- **A la derecha:** analizador, ventana del plugin, loudness (LUFS) y exportación.

### Arreglo, como un DAW de clips

- Las **cabeceras de pista van a la derecha**.
  - Cada una tiene la barra de color con el nombre, el **activador numerado** (amarillo = suena; clic = silenciar), **S**, **●** (grabar), la categoría y el volumen en dB.
- La línea de tiempo empieza en el borde izquierdo.
- Los clips tienen la barra de título de su color y la onda oscura.

### Diseño: sonidos creados con IA

**✦ Sonido con IA (describe)**: escribes lo que quieres oír («pasos de soldados romanos sobre piedra con eco») y la IA de efectos de sonido de **ElevenLabs** lo crea.

- Pide 1 a 3 **tomas** de hasta 30 s, elige la mejor y asígnala a la obra como cualquier otro sonido.
- Marca **En bucle** para los ambientes.
- **Libre ↔ Literal** controla cuánto se apega al texto.
- **✦ Mejorar con Claude** convierte tu descripción en un prompt detallado en inglés. Necesita el asistente activado.
- Al abrir un sonido desde Producción, la descripción del plan ya viene escrita.

**Activarlo (una vez, el administrador):** crea una cuenta en elevenlabs.io (el plan gratis trae créditos de prueba). En tu perfil, ve a «API Keys» y crea una clave con permiso de **Sound Effects**. Pégala en **Diseño → ✦ Sonido con IA**.

La clave se guarda solo en la PC del servidor (`server/data/soundai.json`). Cada segundo de sonido usa unos 40 créditos de ElevenLabs. Los generadores propios de Diseño siguen en la lista para quien los quiera.

## Lo nuevo (v0.7): asistente con Claude dentro de Soli

El botón **✦ Asistente** (arriba a la derecha) abre un panel para hacer consultas y pedir textos sin salir de la app. El asistente ve tu plan de producción, tus pistas, los efectos de cada clip y lo que tengas seleccionado, así que puedes preguntarle:

- «¿Qué me falta para la función?»: assets y cues pendientes por escena, y los próximos pasos.
- «Receta para una risa de Satanás en catedral»: generador, capas de efectos, valores y orden.
- «Ordena este guion técnico»: pega el texto o adjúntalo con 📎 y lo devuelve en tablas por escena (cues, assets por categoría y pendientes).
- La hoja de cues para el operador, un plan de grabación o una revisión de la mezcla.

La lista **Consultas rápidas** tiene estas preguntas listas. **Normal / Rápido / A fondo** elige cuánto piensa: «A fondo» tarda y cuesta más. Si desmarcas **Incluir el proyecto**, la pregunta va sin datos de la obra. Cada respuesta se puede **Copiar** o **Descargar .md**, y la conversación queda guardada en tu navegador. ⟲ empieza una nueva.

**Activarlo (una vez, lo hace el administrador):**

1. La primera vez que abres `ABRIR SOLI` con internet, se instala solo el componente del asistente (el SDK oficial de Claude). Si no hay internet, Soli abre igual y lo instala la próxima vez.
2. Entra a [platform.claude.com](https://platform.claude.com), agrega créditos y crea una clave en «API Keys». **La API se paga por uso y es aparte de la suscripción de claude.ai.**
3. En Soli: ✦ Asistente → pega la clave → Guardar. Soli la comprueba antes de guardarla.

La clave se guarda solo en la PC del servidor (`server/data/assistant.json`). El navegador y el equipo nunca la reciben, y solo el administrador puede cambiarla o quitarla (⚙). Los demás miembros pueden hacer consultas, y el costo va a la cuenta de esa clave.

El asistente usa Claude Opus 5.5. Si Claude rechaza una consulta por seguridad, Soli reintenta automáticamente con un modelo de respaldo (función «fallbacks» de la API). No recuerda las conversaciones de otros chats: solo lo que hay en el panel y el contexto del proyecto.

### Los efectos afectan solo lo que eliges

- Una capa en la pestaña **Clip** suena solo en ese clip: una distorsión en el clip de la guitarra no toca la voz ni las otras pistas.
- La pestaña **Pista** afecta solo a esa pista.
- El **Máster** afecta a todo.

Esto está comprobado en las pruebas de esta versión.

## Lo nuevo (v0.6): efectos por clip, en capas

Es como en Premiere: haz **clic en un clip** del Arreglo y el panel de abajo muestra la pestaña **Clip**.

| Qué | Cómo |
|---|---|
| **Volumen del clip** | Perilla «Volumen» (−40 a +12 dB), independiente del volumen de la pista |
| **Fundidos en los bordes** | Perillas «Fade in / Fade out», o arrastra las esquinas superiores del clip |
| **Recortar** | Arrastra los bordes izquierdo o derecho del clip, o usa «Dividir» en el cursor |
| **Duplicar** | Botón «Duplicar», o Alt + arrastrar el clip |
| **Loop** | Marca «Repetir (loop)» y arrastra el borde derecho: el sonido se repite tanto como lo alargues |
| **Capas de efectos** | «+ Agregar efecto…»: Reverb de sala, Reverb catedral, Eco, Ecualizador, Filtro, Teléfono/radio, Distorsión, Chorus, Trémolo, Auto-pan y los plugins que instales |

**Las capas no tocan el audio.** Se aplican al reproducir y al exportar, así que:

- **◉** apaga o enciende una capa: el efecto deja de sonar, pero la capa y sus ajustes quedan guardados.
- **◀ ▶** cambian el orden (no es lo mismo eco y luego catedral que catedral y luego eco).
- **✕** quita la capa. El audio original sigue intacto y no hace falta deshacer nada.

La pestaña **Pista** sigue teniendo los efectos de toda la pista, que se aplican después de los del clip. El **Editor**, en cambio, sirve para cambios que sí crean audio nuevo: recortar, cambiar el tono, voces procesadas. Esos quedan en **Versiones**, así que también se pueden revertir.

## Lo nuevo (v0.5): más ordenado

| Qué | Dónde | Notas |
|---|---|---|
| **Visual quitado** | — | Soli se enfoca en el sonido. La proyección queda para un programa dedicado. |
| **Sesión oculta** | Integrada en Función (v0.8) | Su cuadrícula es ahora el lanzador por capas de Función. |
| **Pantalla limpia** | Todo el programa | La biblioteca y el panel de la pista solo aparecen donde se usan (Arreglo, Mezcla, Producción). El Editor y el Máster quedan despejados, como en Pro Tools. |
| **Más listas desplegables** | Editor, Máster, Instrumento, Live, pistas | El Editor tiene 6 acciones a la vista y el resto en los menús Ganancia, Tono, Voz y Efectos. Presets, sonidos y «Agregar canción» son listas. Cada pista tiene un menú ⋯ (renombrar, duplicar, exportar, eliminar con confirmación). |
| **Live como Playback** | Live | Setlist a la izquierda; la canción y sus secciones al centro; las pistas abajo; los pads plegados. Salida, click y guía se configuran en su propia ventana (🎧). |
| **Loudness (LUFS)** | Máster → «Medir loudness» | Mide en LUFS integrados (EBU R128), pico real y rango, y compara con el objetivo: streaming −14, voz −16, sala −18, cine −23. El botón «Ajustar salida» corrige la ganancia. |
| **Techo del máster corregido** | Máster | Antes la ganancia de salida se sumaba después del limitador y la mezcla exportada podía pasar de 0 dBFS. Ahora el orden es ganancia → limitador → techo, y ninguna muestra supera el techo. |
| **Mis sonidos (sampler)** | Instrumento → Sonido → 🔌 Mis sonidos | Toca tus propias grabaciones o archivos con el teclado o los pads (detalle abajo). |
| **Importar carpeta** | Biblioteca → 📁 Carpeta | Importa un pack de sonidos completo; cada subcarpeta queda como categoría. |

### Mis sonidos: tus sonidos como instrumento

1. Ve a **Instrumento** y en **Sonido** elige **🔌 Mis sonidos (sampler)**.
2. Agrega sonidos: de la biblioteca (lista «+ Agregar un sonido…») o con **Importar archivos**.
3. Elige el modo:
   - **Cromático:** el sonido se afina en todas las teclas, como un piano hecho con tu sonido. Si el nombre del archivo trae la nota («Violin A4.wav», «Flauta Do4», «Bajo 36»), se ubica solo. Con varios sonidos, cada tecla usa el más cercano, como un instrumento multimuestra.
   - **Kit:** un sonido por tecla. El primero queda en C1, que es el pad A1 del AKAI MPK mini; el siguiente en C#1, que es el pad A2, y así.
4. Ajusta el ataque, la relajación y el volumen. Activa «Repetir en bucle» para pads o drones largos.

Lo que tocas pasa por la pista destino (con sus efectos) y se puede grabar. La configuración se guarda con el proyecto y la ve todo el equipo.

**Plugins en JavaScript:** además de «Mis sonidos», 🔌 → «Instalar plugin (.js)» agrega efectos o instrumentos escritos para Soli. Hay un ejemplo comentado en `plugins/`. Los VST y AU no se pueden cargar en un navegador.

## Novedades de v0.4

| Qué | Dónde | Notas |
|---|---|---|
| **Abrir con doble clic** | `ABRIR SOLI.bat` / `.command` | Arranca el servidor y abre el navegador. Si ya estaba abierto, solo abre la ventana. |
| **El controlador MIDI como controlador general** | 🎹 → «Asignar un control del aparato a una función» | Cualquier tecla, pad o perilla hace lo que le asignes: más de 45 funciones de botón y 30 continuas (detalle abajo). |
| **Separación completa** | Separar → «IA · Completa» | Voz principal, coros, batería, bajo, guitarras, piano, vientos y otros. Se instala una vez con `instalar-separacion-ia`. |
| **Grabación de calidad** | ▾ junto al botón ● | Sin pérdida (24 bits). Eliges la entrada de la interfaz, ves el medidor, tienes cuenta previa, compensación de latencia, tomas y punch con el bucle. |
| **Tono sin deformar** | Separar y Editor | Conserva los formantes en las voces y cuida los golpes de la batería al estirar. |
| **Edición no destructiva** | Editor → Versiones | Cada edición crea una versión. El original nunca se borra y puedes volver a cualquier versión. |
| **Pads para efectos** | Live → Pads (plegado: ▸ para abrirlo) | 4 capas que suenan a la vez, cada una con su volumen. Por pad: volumen, fundido al parar, modo exclusivo. Cualquier pad puede llevar otra función. |

### El controlador MIDI (AKAI MPK mini)

Conéctalo por USB y abre 🎹. El preajuste ya trae esto:

- **Pads A1–A8:** efectos (Impacto, Whoosh, Riser, Downlifter, Braaam, Sub Drop, Drone en loop, Campanas).
- **Pads B1–B8:** GO, Fundir, Pánico, Play/pausa, Live ▶/■, Siguiente sección, Repetir, Parar pads.
- **Perillas K1–K8:** máster, volumen de la pista seleccionada, bus SFX, bus Ambiente, capa 1 y capa 2 de pads, volumen de secuencia y de guía en Live.
- **Teclas:** tocan el Instrumento. El joystick afina (pitch bend) y el pedal hace sustain.

**Para asignar otra cosa:** en 🎹 eliges la función, pulsas **Aprender** y tocas la tecla, el pad o mueves la perilla. Lo que asignas ahí manda sobre todo lo demás: una tecla del teclado puede ser «Reproducir» en lugar de una nota. Las funciones disponibles:

- **Transporte:** reproducir, play/pausa, detener, grabar, bucle, metrónomo, un compás atrás o adelante, ir al inicio, deshacer, rehacer.
- **Pistas:** siguiente, anterior, mute, solo, armar. Perillas: volumen y paneo de la pista seleccionada, y volumen de las pistas 1 a 8.
- **Instrumento:** sonido siguiente o anterior, elegir sonido, arpegiador on/off, octava + y −, sustain, grabar. Perillas: filtro y volumen.
- **Mezcla:** máster y volumen de cada bus de categoría. También silenciar una categoría.
- **Función:** GO, fundir todo, pánico, disparar una cue concreta.
- **Live, pads y vistas:** reproducir y parar, cambiar sección o canción, tocar o parar pads y capas, ir a una vista.

Si tus perillas giran sin tope (encoders), elige «Relativa» en su fila.

### Grabar

1. Arma la pista con ● en su cabecera. Si no hay ninguna armada, Soli crea una pista «Grabación».
2. En **▾**, junto al botón de grabar, elige la entrada (tu interfaz y la entrada 1, la 2 o las dos en estéreo). Revisa que el medidor no llegue al rojo.
3. Pulsa ● o la tecla R. Con la cuenta previa suenan 1 o 2 compases de click antes de grabar.
4. ¿No salió? Graba encima. Cada intento queda como **toma** del mismo clip, y en Editor → Versiones eliges la mejor.
5. Para regrabar solo una parte, marca un **bucle** (L): la grabación se detiene sola al final del bucle.

Se graba sin compresión y se guarda en WAV de 24 bits. La latencia se corrige sola. Si al escuchar la toma la notas un poco corrida respecto al click, ajusta los ms en **▾**.

### Edición no destructiva

Nada de lo que haces en el Editor borra audio. Cada operación (normalizar, recortar, cambiar el tono, procesar la voz…) crea una **versión nueva** del clip. La barra **Versiones** muestra todas: Original, Tono +2, Normalizado… Un clic vuelve a cualquiera, y «↺ Volver al original» deshace todo de golpe. Además, el archivo que importas nunca se modifica, y Ctrl+Z sigue funcionando.

## Novedades anteriores (v0.3)

| Qué | Dónde | Notas |
|---|---|---|
| **Separar pistas, tono y tempo** | Estudio → *Separar* | mp3, wav, m4a, flac, ogg y mp4 (audio del video). Voz · Batería · Bajo · Otros, con mezclador propio. Detecta BPM y tonalidad. |
| **Instrumento + arpegiador** | Estudio → *Instrumento* | 9 sonidos, arpegiador sincronizado al tempo, teclado en pantalla, del computador o MIDI; graba en una pista. |
| **Plugins** | 🔌 en la barra y en el panel de cada pista | 5 efectos incluidos + los tuyos en `.js` (ejemplo en `plugins/`). |
| **Importar guion técnico** | Obra → *Producción* → «Importar guion técnico» | Lee `.docx`, `.txt` o `.md` y arma escenas, catálogos y cues. |
| **Live** | Escenario → *Live* | Setlist, secciones con salto en cola, click, voces guía y salida dividida guía/secuencia. |
| **Pads** | En Live | 16 pads con funciones asignables (2 bancos de 8, como el AKAI MPK mini). |
| **MIDI** | 🎹 en la barra | Teclas → Instrumento, pads → Pads, perillas → volúmenes; modo «Aprender». |
| **Control desde el celular y OSC** | 📱 en la barra | Página web para el celular y puente OSC (TouchOSC, etc.). Requiere el servidor. |
| **Interfaz personalizable** | ⚙ en la barra | Temas, acento, tamaño, paneles que se mueven y redimensionan; se guarda por usuario. |
| **Autoguardado** | Modo local | El proyecto se guarda solo en el navegador; al volver aparece «Continuar». |

### Separación de pistas

| Método | Pistas | Necesita |
|---|---|---|
| Rápida | voz, batería, bajo, otros | nada, funciona en el navegador |
| IA · 4 pistas | voz, batería, bajo, otros | separación con IA instalada |
| IA · 6 pistas | + guitarras, piano y teclados | separación con IA instalada |
| **IA · Completa** | voz principal, **coros**, batería, bajo, guitarras, piano, **vientos**, otros | separación con IA instalada |

**Para instalar la IA (una sola vez):**

1. Instala **Python** desde https://www.python.org/downloads/. En Windows, marca «Add python.exe to PATH» en el instalador.
2. Doble clic en **`instalar-separacion-ia.bat`** (en Mac o Linux: `instalar-separacion-ia.sh`). Instala Demucs y audio-separator, los mismos tipos de modelo que usan las apps comerciales.
3. Vuelve a abrir Soli. La primera separación descarga los modelos (varios cientos de MB).

La separación corre en la PC donde abriste Soli, con barra de progreso. Sin tarjeta gráfica, la completa tarda varios minutos por canción. Soli le envía el audio ya decodificado, así que sirve igual para mp3, m4a o el audio de un video mp4.

**Límites honestos:**

- **Violines y cuerdas:** no existe un modelo libre fiable para aislarlos, así que quedan dentro de «Otros». Si en el futuro consigues un modelo de cuerdas compatible con audio-separator, actívalo con la variable `SONORA_STRINGS_MODEL=<archivo del modelo>` y aparecerá su pista.
- **Coros:** la separación entre voz principal y coros funciona mejor cuando los coros están en armonía o paneados.
- **Método rápido:** funciona mejor cuando la voz está al centro de una mezcla estéreo. Con archivos mono o mezclas densas deja restos; sirve para ensayar, no iguala a la IA.

### Cambiar el tono sin deformar

Soli usa un *phase vocoder* con enganche de fase. Al transponer conserva la duración, y al cambiar la velocidad conserva el tono. Además:

- **Formantes:** con «Voces naturales» activado, la voz cambia de nota sin cambiar su timbre, así que no suena a ardilla al subir ni a monstruo al bajar. En Separar se aplica solo a las pistas de voz y coros; los instrumentos se transponen tal cual.
- **Golpes:** en los transitorios (batería, ataques) la fase se reinicia, para que al estirar no suenen «lavados».
- **Sin pérdida acumulada:** siempre se calcula desde el original, por muchas veces que cambies el tono.

Hasta ±3 o ±4 semitonos el resultado es muy natural. Con cambios de una octava se nota el proceso, como en cualquier programa.

### Live: reproducir secuencias

1. Agrega una canción: pistas sueltas (stems), desde *Separar* o desde el *Arreglo*.
2. Pon el **BPM** correcto y marca las **secciones** (Intro, Verso, Coro…) con «+ Marcar aquí» mientras suena, o en «Editar secciones» por número de compás.
3. En la función, toca una sección: queda **en cola** (parpadea) y entra **al terminar la sección actual** (o en el próximo compás, o de inmediato). «Repetir sección» la mantiene en bucle.
4. **Salida dividida:** la guía (click y voces) sale por un lado y la secuencia, en mono, por el otro. Con un cable en Y o una interfaz de 2 salidas mandas la guía a los in‑ear y la secuencia a la consola. Las **voces guía** se graban con tu voz (1,5 s cada una); si no grabas, suenan dos tonos de aviso.

### MIDI (AKAI MPK mini)

Conéctalo por USB y abre 🎹. Viene preajustado: pads en el canal 10 (notas 36–51), perillas K1–K8 (CC 70–77) y sustain. Si tu MPK usa otro programa, usa «Aprender». Requiere Chrome o Edge (Safari y Firefox tienen soporte MIDI limitado). Ver «El controlador MIDI» arriba para asignar funciones.

### Control desde el celular y OSC

Con el servidor iniciado: en la PC de la función abre 📱 y activa «Este equipo recibe el control remoto». En el celular abre `http://IP-del-servidor:8080/remote.html`. Para apps OSC, el administrador activa el puerto UDP (9000 por defecto) en ese mismo diálogo, donde está la lista de direcciones (`/sonora/go`, `/sonora/pad/1`, `/sonora/section/2`…).

### Plugins

Soli corre en el navegador y **no puede cargar VST/AU**. En su lugar tiene una API de plugins en JavaScript (Web Audio). `plugins/ejemplo-eco-pingpong.js` está comentado paso a paso. Instala solo plugins de confianza: son código.

### Donaciones (preparado, apagado)

`config.js` tiene `support.url` (enlace de donación) y `support.reminder` (recordatorio amable cada N aperturas, al estilo WinRAR). Hoy están vacíos: no aparece nada. `SonoraEdition.has()` es el único punto donde una edición futura consultaría una licencia; hoy siempre devuelve verdadero y ninguna función depende de un pago.

### Instalar como aplicación

Con el servidor iniciado, Chrome y Edge ofrecen «Instalar Soli» (ícono en la barra de direcciones): queda con su propio ícono y ventana.

## Vistas

**Escenario**
- **9 · Live**: ver arriba.

**Obra**
- **5 · Producción**: tablero con los 78 sonidos de la obra (leitmotivs, AMB-01…11, ST-00…20, TR-01…03, VOZ y las cues FX que llevan pista). Cada uno tiene estado, responsable, audio vinculado y una **receta sugerida** ✦. También incluye mapa de escenas, lista de cues, leitmotivs y su evolución, decisiones pendientes y una **Guía para empezar**.
- **6 · Diseño**: **✦ Sonido con IA** (ElevenLabs, ver v0.8) y 28 generadores procedurales (viento, noche, fogata, sala de piedra con los 3 estados de AMB-01, templo, multitud/walla, susurros, risas, pasos, puerta, taller, pergaminos, apariciones celestiales, barridos de luz y sombra, latidos, rugidos, espadas, choque con corte seco…), con capas. También tiene **Narración**: teleprompter con el texto de Isaías, grabación de tomas, procesos de voz (narrador, celestial, tinieblas, fuera de escena) y una voz de referencia del sistema.
- **7 · Función**: lanzador por capas (la antigua Sesión) y reproductor de cues para el operador. Botón **GO** (Espacio), cue en espera con su disparo («“Sin Dios”») y la siguiente, protección contra doble GO, cue de **SILENCIO** (FX-46) que corta todo, resaltado de la **cadena clave del choque al nacimiento**, fundidos, bucles, encadenado, **Fundir todo** (Esc) y **Pánico** (Shift+Esc).

**Estudio**
- **1 · Arreglo**: multipista; cada pista tiene una categoría (SC, ST, AMB, FOL, WAL, VOZ, SFX) que la envía a su bus.
- **2 · Mezcla**: canales, **buses por categoría** y máster.
- **3 · Editor**: edición por muestras, con procesos de voz, cambio de tono que conserva la duración y loop sin costura.
- **4 · Máster**: canal máster con inserts A–E, fader y medidores; presets, exportación de la mezcla y de **stems por pista o por categoría**.
- **Instrumento** y **Separar**: ver arriba.

## Sobre las recetas y los generadores

Las recetas ✦ son **sugerencias** de Soli para empezar. El guion no las define: se proponen a partir de su descripción de cada sonido. Sirven para ensayar y como base de diseño. Para lo que el guion marca como clave, conviene grabar o usar audio real con licencia: el **llanto del bebé (FX-47)** sintético es solo un marcador de ensayo. Los leitmotivs los compones y tocas tú (Fase 1 del guion).

## Estructura

```
sonora-studio/
├── index.html · remote.html (celular) · config.js · css/style.css · css/tokens.css · css/header.css
├── fonts/ · icons/      Inter, JetBrains Mono y licencias (Lucide) locales
├── js/engine.js         motor de audio, canales, máster, biblioteca, WAV
├── js/dsp.js            worker: tono/tempo, separación, BPM y tonalidad
├── js/sfxgen.js         generadores de diseño sonoro y procesos de voz
├── js/obra-template.js  plan de la obra (guion técnico v3)
├── js/app.js            estudio: arreglo, sesión, mezcla, editor, máster
├── js/plugins.js        API de plugins y efectos incluidos
├── js/clipfx.js         capas de efectos por clip (eco, salas, filtro, EQ…)
├── js/production.js     Producción, Diseño y Función
├── js/script-import.js  importar guion técnico (.docx / .txt)
├── js/ui.js (estados trabajando → ✓ listo) · realsound.js (Freesound e IA en Diseño)
├── js/stems.js · instrument.js · sampler.js · pads.js · kits.js (kits de percusión y efectos) · convert.js (MP3 → WAV) · extplug.js (plugins externos y librerías SFZ/SF2/Decent Sampler) · live.js · midi.js
├── js/remote.js         receptor del control remoto
├── js/layout.js         personalización, «Acerca de», edición
├── js/recorder.js       grabación sin pérdida, entrada, latencia, tomas
├── js/loudness.js       medición LUFS del máster
├── js/store.js          autoguardado local (IndexedDB)
├── js/collab.js         acceso, permisos, sincronización, autoguardado, copias de seguridad
├── js/launcher.js       Función: lanzador por capas
├── js/icons.js · js/tooltip.js   iconos SVG y tooltips de la barra superior
├── js/score-core.js     Partitura: modelo, deshacer, MIDI, MusicXML, MXL, .soli-pieza (sin DOM; también corre en Node)
├── js/score-synth.js    Partitura: instrumentos General MIDI, SoundFont, planificador y congelado
├── js/partitura.js · pianoroll.js · scoreview.js · score-worker.js   Partitura: interfaz, piano roll, partitura (Verovio) y Worker
├── vendor/verovio/      Verovio 6.4.1 (LGPL-3.0), dibuja la partitura sin internet
├── js/keypads.js        Live: pads de tonalidad (timbres de adoración renderizados)
├── js/cueengine.js      Función: motor de cues para teatro
├── lab/live-bench.html  Fase 0: banco de pruebas del navegador y la interfaz
├── js/soundai.js        Diseño: sonido con IA
├── js/assistant.js      panel ✦ Asistente (consultas con Claude)
├── plugins/             ejemplo de plugin
├── server/server.js     servidor: equipo, audio, OSC, separación IA (Node.js)
├── server/assistant.js  asistente: guarda la clave y habla con la API de Claude (SDK oficial)
├── server/soundai.js    sonido con IA: guarda la clave y llama a ElevenLabs
├── server/freesound.js  sonidos reales: guarda la clave y busca/descarga en Freesound
├── ABRIR SOLI.bat · Abrir Soli.command · abrir-soli.sh   abrir con doble clic
└── instalar-separacion-ia.bat / .sh                             instalar la IA (opcional)
```
