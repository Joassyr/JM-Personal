# SONORA — Rediseño del Header (instrucciones para Claude Code)

Versión 1 · 21 nov 2026 · Autor de la especificación: Claude (análisis propio + auditoría de una propuesta previa de ChatGPT).
Alcance: solo la barra superior de SONORA (fila de transporte + fila de navegación). Es trabajo visual y de organización de la interfaz. No es un rediseño de la aplicación completa.

Este documento parte de **una captura de pantalla**, no del código. Todo lo que aquí se afirma sobre qué hace cada botón es una inferencia a partir de su icono. La Fase 0 lo verifica contra el código antes de tocar nada.

---

## 0. Reglas que mandan sobre todo lo demás

1. **Primero auditar, luego tocar.** Empieza por la Fase 0 y detente. No escribas código de interfaz hasta que Joao confirme.
2. **El código manda sobre este documento.** Los nombres de módulos, grupos y controles del §4 salen de una captura. Si el código dice otra cosa, sigue el código y repórtalo en la Fase 0. No inventes ni renombres módulos.
3. **No tocar lógica.** No modifiques audio, reproducción, grabación, exportación, atajos de teclado, gestión de proyectos, ni nombres de funciones, eventos, ids o props. Si un cambio visual exige tocar lógica, detente y pregunta.
4. **No eliminar ninguna función.** Cada control actual debe seguir existiendo y funcionando. Si algo parece duplicado o sin uso (por ejemplo dos avatares), repórtalo y propón; no lo ejecutes.
5. **Sin datos simulados.** Si un dato no existe en la aplicación (nombre del proyecto, estado de guardado), no lo muestres con texto de relleno. Reporta que falta.
6. **Respaldo antes de empezar.** Si hay git, crea la rama `diseno-header`. Si no hay git, copia los archivos que vayas a modificar a `_respaldo_header/` antes de editarlos.
7. **Todo funciona sin internet.** SONORA se usará en un teatro, posiblemente sin conexión. Fuentes e iconos se empaquetan en el proyecto. Nada de CDN ni Google Fonts remotos.
8. **El contador no puede costar rendimiento.** La posición se actualiza continuamente durante la reproducción. Debe actualizarse de forma aislada, sin re-renderizar el resto del header y sin provocar reflujo de diseño (ancho fijo, §4.4). La interfaz nunca debe competir con el planificador de audio.
9. **Navegador objetivo: Chrome y Edge.** Puedes usar container queries, `:has()` y `color-scheme`. No te preocupes por Safari ni por navegadores antiguos.
10. **No hay terminado sin verlo.** Que compile no es evidencia. Cada fase termina con capturas reales (§7). Si no puedes ejecutar la aplicación o capturar pantalla, dilo explícitamente y pide capturas a Joao; no declares la fase completada.
11. **Una dependencia nueva requiere aprobación.** Solo se admite una librería de iconos si el proyecto no tiene ya un conjunto coherente. Se pregunta antes de instalarla.
12. **Interfaz en español.**

---

## 1. Diagnóstico: qué está mal hoy

Observaciones tomadas de la captura. Cada una se corrige en las secciones siguientes.

1. **Tres colores de acento compiten, más el rojo de grabar.** Violeta (botón Exportar, contorno del botón ✦, aro del avatar), verde azulado (contador, punto verde) y dorado (pestaña activa). Además el logo es multicolor. Un solo acento debe significar "activo/seleccionado". El violeta es, además, uno de los rasgos más reconocibles de las interfaces generadas por IA.
2. **Todo es una caja redondeada con borde.** Cada icono, campo y botón tiene su propio recuadro con radio de 6–8 px. El resultado es "tarjetas pequeñas" en vez de superficies de un instrumento. El software profesional agrupa controles en paneles planos separados por líneas finas.
3. **Alturas y radios inconsistentes.** El pill de transporte, el contador, el campo BPM, el selector Compás, los iconos de la derecha y el botón Exportar tienen alturas y radios distintos.
4. **El contador es un elemento más, no el centro.** "1.1.1" y "00:00.000" flotan separados de BPM y Compás, que parecen campos de formulario web con la etiqueta suelta a la izquierda. Posición, tiempo, tempo y compás son una sola unidad funcional y deben presentarse como un único display.
5. **El ancho del contador es variable.** "1.1.1" pasará a "12.3.1" y desplazará lo que tenga al lado.
6. **Ambigüedad de iconos.** El icono junto al botón rojo (probablemente loop) es una flecha curva casi idéntica a la de deshacer. El ♩ y el ✦ parecen caracteres de texto, no iconos de un conjunto. El pequeño ▾ bajo el botón de grabar no tiene etiqueta ni una función evidente.
7. **El botón Exportar WAV es el elemento más llamativo del header** (relleno violeta sólido), por encima de Play. Exportar es una acción poco frecuente.
8. **La pestaña activa tiene doble marca.** Caja dorada con contorno más subrayado. Una sola marca es suficiente y más limpia.
9. **Las etiquetas de grupo (ESTUDIO, OBRA, ESCENARIO) son casi ilegibles.** Muy pequeñas, de bajo contraste. "ESTUDIO" parece pegada o cortada en el borde izquierdo: la fila 2 no comparte el margen de 16 px de la fila 1.
10. **El racimo derecho de la fila 2 mezcla tres cosas** sin separarlas: acciones de archivo (+ Nuevo, Abrir, ···), colaboración (sincronizar, chat, personas) y dos avatares "J" distintos, más un botón ✦ aislado.
11. **No se ve el nombre del proyecto ni su estado de guardado**, algo básico en un DAW.
12. **Los iconos solos no tienen tooltips visibles** (piano, enchufe, teléfono, ✦, sincronizar, chat, personas, ?).

Lo que ya está bien y se conserva: dos filas, fondo oscuro, rojo para grabar, agrupación de módulos en tres grupos, contador con dígitos monoespaciados.

---

## 2. Dirección visual

Nombre: **PROFESSIONAL STUDIO / DARK INDUSTRIAL**.

Referencias de *principios*, no de píxeles: Pro Tools, Cubase y Studio One comparten densidad, un display unificado de posición/tempo/compás, pestañas planas y controles planos agrupados con líneas finas. No se copia ninguna interfaz.

Jerarquía visual, de mayor a menor peso: **1.** transporte y display, **2.** navegación de módulos, **3.** herramientas, **4.** acciones poco frecuentes (exportar, archivo, colaboración).

Prohibido en el header: glassmorphism, neumorfismo, degradados, `box-shadow` decorativo o luminoso, `backdrop-filter`, botones con aspecto de tarjeta, radios mayores de 4 px, animaciones decorativas, mezcla de estilos de iconos, colores fuera de los tokens, emojis, caracteres Unicode como iconos.

---

## 3. Sistema de diseño

### 3.1 Tokens

Define estos tokens una sola vez, en el archivo de variables que ya exista (o en uno nuevo importado desde la hoja global). Prefijo `--sonora-`.

```css
:root {
  /* Superficies */
  --sonora-bg-main:     #111318;
  --sonora-bg-nav:      #14171C;  /* fila 2, un punto más oscura que la fila 1 */
  --sonora-bg-header:   #171A20;  /* fila 1 */
  --sonora-bg-display:  #0C0E12;  /* display de posición: parece "hundido" */
  --sonora-bg-surface:  #1D222A;
  --sonora-bg-elevated: #242A33;
  --sonora-bg-hover:    rgba(255,255,255,0.05);
  --sonora-bg-pressed:  rgba(255,255,255,0.09);

  /* Bordes */
  --sonora-border:        #303640;
  --sonora-border-subtle: #252B34;

  /* Texto */
  --sonora-text-primary:   #E1E5EB;
  --sonora-text-secondary: #929BA8;
  --sonora-text-muted:     #7C8798;  /* AJUSTADO, ver 3.2 */

  /* Acento único */
  --sonora-accent:       #19B89A;
  --sonora-accent-hover: #22C9A8;
  --sonora-accent-dim:   rgba(25,184,154,0.14);

  /* Semánticos (no son acentos) */
  --sonora-record:     #E05252;
  --sonora-record-dim: rgba(224,82,82,0.16);
  --sonora-warning:    #D8A64D;  /* solo advertencias reales, p. ej. "sin guardar" */
}
```

### 3.2 Decisiones de color y por qué

- **Un solo acento: verde azulado `#19B89A`.** Significa "activo/seleccionado/encendido" y nada más. Se retiran el violeta y el dorado. El dorado queda reservado a advertencias (es la convención de audio), y el violeta se elimina del header.
- **`--sonora-text-muted` pasa de `#687382` a `#7C8798`.** El valor original da 3,62:1 sobre `#171A20`, por debajo del 4,5:1 mínimo para texto pequeño. El nuevo da 4,79:1 sobre el header, 4,94:1 sobre la fila 2 y 5,31:1 sobre el display. **No uses `muted` sobre `--sonora-bg-elevated`** (queda en 3,97:1): ahí usa `secondary` (5,14:1).
- Contrastes ya medidos (texto sobre `#171A20`): primary 13,78 · secondary 6,20 · acento 6,94 · rojo 4,56. Verifica de nuevo con script en la Fase 4.
- **El rojo es solo para grabar** y estados de error. Nada más.
- **Logo: monocromo dentro del DAW.** Mantén su forma; píntalo con `--sonora-text-primary`. Es lo único que se decide aquí por criterio estético y no por funcionalidad; déjalo detrás de una sola clase para que Joao pueda revertirlo con una línea.
- **Alcance de los tokens (importante).** Crea los tokens y aplícalos solo al header. **No reasignes variables que otros módulos ya usan.** Durante la transición el header tendrá verde azulado y otros módulos pueden seguir con violeta: es esperado. En la Fase 0 reporta cuántos usos de violeta/dorado hay fuera del header para decidir después una unificación global.

### 3.3 Escala de dimensiones

| Elemento | Valor |
|---|---|
| Altura fila 1 | 52 px |
| Altura fila 2 | 36 px |
| Total | 88 px (igual que hoy; no crece) |
| Margen lateral (ambas filas, mismo valor) | 16 px |
| Botón de transporte | 36 × 32 px |
| Display de posición | 40 px de alto |
| Botones de herramienta e inputs | 28 px de alto |
| Elemento de navegación | 36 px de alto (toda la fila) |
| Radio de controles | 4 px (agrupaciones y display) |
| Radio de etiquetas pequeñas | 2 px |
| Radio de pestañas | 0 |
| Espaciado | múltiplos de 4 px |
| Borde | 1 px |
| Separador interno | 1 px × 16 px, color `--sonora-border-subtle` |

Todas las superficies llevan `1px solid` con `--sonora-border` o `--sonora-border-subtle`. Una línea de 1 px separa la fila 1 de la fila 2 y otra cierra la fila 2 por abajo.

### 3.4 Tipografía

- Usa la sans que ya esté integrada, siempre que sea apropiada y esté empaquetada localmente. Si es Inter, mantenla.
- Todos los números llevan `font-variant-numeric: tabular-nums;` (además `slashed-zero` en el contador). Si la fuente actual no soporta números tabulares, empaqueta una fuente monoespaciada **solo** para el contador y repórtalo.
- Escala:

| Uso | Tamaño / peso |
|---|---|
| Palabra SONORA | 13 px / 600, mayúsculas, tracking 0.14em |
| Posición (contador principal) | 22 px / 600 |
| Tiempo (mm:ss.mmm) | 16 px / 500, color secondary |
| Valor BPM y Compás | 18 px / 600 |
| Etiquetas de celda del display | 10 px / 600, mayúsculas, tracking 0.08em, color `muted` |
| Elementos de navegación | 13 px / 500 |
| Etiquetas de grupo | 10 px / 600, mayúsculas, tracking 0.10em, color `muted` |
| Texto de botones | 12 px / 500 |
| Tooltips | 12 px / 400 |

No reduzcas el tamaño de fuente para que algo quepa. El mínimo absoluto son 10 px, y solo para etiquetas en mayúsculas.

### 3.5 Iconos

- **Un solo conjunto.** Usa el que ya tenga el proyecto. Si hay varios o ninguno coherente, propón uno antes de instalarlo (Lucide, local y por importación individual, es una opción razonable).
- Transporte: glifos **rellenos** (convención universal en DAWs: ▶ ■ ● ⏮). Esta es la única mezcla relleno/línea justificada.
- Herramientas: **línea**, trazo 1.5 px, rejilla de 16 px, mismo tamaño y alineación óptica.
- Reemplaza por SVG todo icono que hoy sea un carácter Unicode (♩, ✦, ⇄ u otros). Los caracteres cambian según fuente y sistema operativo.
- Loop y deshacer deben distinguirse a simple vista: loop usa el icono de "repetir" (flechas en rectángulo); deshacer/rehacer usan flecha curva. Metrónomo: icono de metrónomo si el conjunto lo tiene; si no, conserva el actual convertido a SVG.

### 3.6 Movimiento

- Transiciones de 80–120 ms solo sobre `background-color`, `color`, `border-color` y `opacity`.
- Sin `transform`, sin escalas, sin brillos, sin animación en el contador.
- Respeta `prefers-reduced-motion` (sin transiciones).
- Los tooltips aparecen a los 400 ms con un fundido de 100 ms como máximo.

---

## 4. Especificación del layout

Hoy el header ya tiene dos filas. **No hay que reestructurarlo, hay que reordenarlo, unificarlo y limpiarlo.** Mantén el orden izquierda→derecha actual salvo donde se indique.

### 4.1 Estructura

```
┌ FILA 1 (52 px · --sonora-bg-header) ────────────────────────────────────────────────┐
│ [A Identidad]  [B Transporte]  [C Display unificado]            [D Herramientas]    │
├ FILA 2 (36 px · --sonora-bg-nav) ───────────────────────────────────────────────────┤
│ [Navegación por grupos ................................]  [Archivo · Sesión]          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

La fila 1 es un contenedor `container-type: inline-size` para que el responsive dependa del ancho del header y no del viewport.

### 4.2 Zona A — Identidad (fila 1, izquierda)

- Marca de SONORA (20 px) + palabra SONORA, ambas en `--sonora-text-primary`.
- Después de un separador: nombre del proyecto/sesión (13 px / 500, truncado con elipsis a 200 px máximo) y debajo el estado de guardado (10 px, color `muted`; "Sin guardar" con punto `--sonora-warning`).
- **Solo si esos datos existen en la aplicación.** Si no existen, no los inventes: omite este bloque y repórtalo en la Fase 0.

### 4.3 Zona B — Transporte (fila 1)

- **Dos grupos segmentados**, no botones sueltos: `[Inicio · Stop · Play · Rec]` y, a 8 px, `[Loop · Click/metrónomo]`. Mismo orden y funciones que hoy.
- Cada grupo: un solo contenedor con borde 1 px `--sonora-border`, fondo `--sonora-bg-surface`, radio 4 px, `overflow: hidden`. Botones de 36 × 32 con separadores de 1 px entre ellos. Los botones no llevan borde ni radio propios.
- El ▾ bajo Rec: averigua en la Fase 0 qué hace. Si abre un menú (opciones de grabación), conviértelo en un segmento propio de 20 px con chevron a la derecha de Rec. Si no hace nada, repórtalo; no lo elimines por tu cuenta.

Estados (obligatorios todos):

| Control | Reposo | Hover | Pulsado | Activo / encendido | Deshabilitado |
|---|---|---|---|---|---|
| Inicio | icono secondary | + bg-hover, icono primary | bg-pressed | — | opacity 0.4 |
| Stop | icono secondary | igual | bg-pressed | transporte detenido: bg-pressed fijo, icono primary | opacity 0.4 |
| Play | icono secondary | igual | bg-pressed | reproduciendo: bg accent-dim, icono accent | opacity 0.4 |
| Rec | icono `--sonora-record` | + bg-hover | bg-pressed | grabando/armado: bg record-dim, icono record, y el borde del display pasa a `--sonora-record` | opacity 0.4 |
| Loop, Click | icono secondary | igual | bg-pressed | encendido: bg accent-dim, icono accent | opacity 0.4 |

Si la aplicación tiene un estado de pausa o armado que no figura aquí, trátalo con la misma lógica y repórtalo. Además: foco por teclado visible (`:focus-visible`, contorno 2 px `--sonora-accent`, desplazamiento −2 px hacia dentro).

### 4.4 Zona C — Display unificado (fila 1, centro)

Un **único** contenedor de 40 px de alto, fondo `--sonora-bg-display`, borde 1 px `--sonora-border`, radio 4 px, sin sombra ni degradado. Dentro, cuatro celdas separadas por líneas de 1 px `--sonora-border-subtle`, cada una con etiqueta de 10 px encima del valor:

| Celda | Etiqueta | Valor | Notas |
|---|---|---|---|
| 1 | POSICIÓN | compás.tiempo.subdivisión | 22 px / 600, color primary. **Ancho fijo** (`min-width` en `ch`) para que no se desplace al cambiar de dígitos. Mismo dato y misma precisión que hoy. |
| 2 | TIEMPO | mm:ss.mmm | 16 px / 500, color secondary. Ancho fijo. |
| 3 | BPM | valor editable | `input` sin borde ni fondo en reposo. Hover: bg-hover (indica que es editable). Foco: contorno 1 px `--sonora-accent`. Sin flechitas del navegador (`appearance: textfield`). Mantén el comportamiento actual; solo cambia el estilo. |
| 4 | COMPÁS | selector (p. ej. 4/4) | `select` con `appearance: none` y chevron SVG propio; `color-scheme: dark` para que el desplegable nativo sea oscuro. Mantén el comportamiento actual. |

Reglas de ancho: ninguna celda cambia de ancho durante la reproducción. Verifícalo con compases 1, 99 y 999.

Los dígitos de la posición **no cambian de color** al reproducir (evita parpadeo visual). El estado de reproducción lo indica el botón Play.

### 4.5 Zona D — Herramientas (fila 1, derecha)

- Botones **fantasma** de 28 × 28: sin borde ni fondo en reposo; hover `--sonora-bg-hover`; pulsado `--sonora-bg-pressed`; activo (si es un conmutador) `accent-dim` + icono accent.
- Agrupados con separadores de 1 px × 16 px: `[Deshacer · Rehacer] | [Piano · Enchufe · Teléfono] | [Configuración · Ayuda]`. Mismo orden actual. **La función de piano, enchufe y teléfono se confirma en la Fase 0** (inferencia: teclado virtual, dispositivos MIDI/audio, control remoto).
- **Exportar WAV:** botón secundario, no primario. 28 px de alto, padding horizontal 12 px, fondo `--sonora-bg-elevated`, borde 1 px `--sonora-border`, icono de descarga + texto de 12 px/500 en primary, radio 4. Hover: fondo `--sonora-bg-pressed`. Sin relleno de acento: debe pesar menos que Play. Va al extremo derecho, tras un separador.

### 4.6 Fila 2 — Navegación

- Fondo `--sonora-bg-nav`. El primer elemento arranca a 16 px del borde (alineado con la marca de la fila 1).
- **Grupos:** etiqueta de grupo + sus módulos, separados entre grupos por una línea de 1 px × 18 px con 4 px de margen. Los grupos y módulos son **los que existan en el código** (la captura muestra ESTUDIO: Arreglo, Mezcla, Editor, Máster, Instrumento, Separar · OBRA: Producción, Diseño, Función · ESCENARIO: Live). No reordenes, no renombres, no muevas módulos entre grupos.
- **Elemento de navegación:** 36 px de alto, padding 0 14 px, 13 px / 500, color secondary, radio 0, sin borde.
  - Hover: color primary + `--sonora-bg-hover`.
  - **Activo:** color primary, fondo `--sonora-bg-header`, y una línea de 2 px `--sonora-accent` en el borde inferior (`box-shadow: inset 0 -2px 0`). **Sin caja, sin contorno, sin segundo indicador.** Conserva la semántica actual (`aria-current`/`role="tab"`).
  - Foco por teclado: igual que en 4.3.
- **Etiquetas de grupo:** 10 px/600, mayúsculas, tracking 0.10em, `--sonora-text-muted`. Se ocultan por debajo de 1280 px (§5), nunca se truncan.
- **Racimo derecho**, en este orden y con separadores entre bloques, todo fantasma de 28 px:
  1. `[✦]` — convertido a SVG, sin contorno violeta. Tooltip con su nombre real (se confirma en la Fase 0). Si abre un panel, estado activo = acento.
  2. `[+ Nuevo] [Abrir] [···]` — icono + texto de 12 px.
  3. `[Sincronizar] [Chat] [Personas]` y el/los avatar(es).
- **Avatares:** 24 px, fondo `--sonora-bg-elevated`, borde 1 px `--sonora-border`, inicial en primary. El punto de estado usa `--sonora-accent` (6 px). **Hoy hay dos avatares "J" distintos** (uno con punto verde, otro con aro violeta). No elimines ninguno: averigua en la Fase 0 qué representa cada uno y propón.

---

## 5. Responsive

Prioridad: **transporte y display siempre visibles.** Mide los umbrales reales con el código; no los supongas. Usa container queries sobre el header.

Orden de colapso al reducir el ancho:

1. Se ocultan las etiquetas de grupo de la fila 2 (por debajo de ~1280 px).
2. El nombre del proyecto se trunca más y luego se oculta (queda la marca).
3. Piano, enchufe, teléfono y Ayuda pasan a un menú de desbordamiento `[···]` con el mismo orden y tooltips.
4. Exportar WAV pasa a solo icono (con tooltip y etiqueta accesible).
5. La celda TIEMPO del display se oculta (POSICIÓN, BPM y COMPÁS no se ocultan nunca).
6. En la fila 2, el racimo derecho pasa a solo iconos y la navegación permite **desplazamiento horizontal** con degradado de borde indicando que hay más; el módulo activo se desplaza a la vista automáticamente.

Anchos de prueba (px CSS): **1920, 1600, 1536 (1920 con escala del sistema al 125 %), 1366, 1280, 1100.**

Prohibido: reducir fuentes globalmente, apilar el transporte en dos líneas, o recortar el contador.

---

## 6. Accesibilidad e interacción

- **Todo botón solo-icono** lleva `aria-label` y tooltip con el nombre de la función y, si existe, su atajo de teclado. **Lee los atajos del mapa de teclas existente; no los inventes.**
- Si ya hay un componente de tooltip, reutilízalo. Si no, crea uno mínimo. No uses solo el atributo `title` nativo.
- Orden de tabulación = orden visual. `Enter` y `Espacio` activan botones.
- Contraste: texto ≥ 4,5:1; iconos y contornos de controles ≥ 3:1.
- El área pulsable mínima es 28 px de alto aunque el icono sea de 16 px.
- Los campos BPM y Compás conservan su comportamiento de teclado actual.

---

## 7. Fases (con paradas)

Trabaja **una fase por vez**. Al terminar cada una: guarda capturas, escribe un resumen de 5 líneas como máximo y **detente** hasta que Joao responda.

**Convención de capturas.** Carpeta `docs/diseno_header/`. Nombre `faseN_<ancho>.png`. Usa Playwright (Node está instalado; Chromium de Playwright) o la herramienta de capturas que ya exista. Las capturas se ven y se comparan; no basta con generarlas.

**Captura de referencia.** Joao colocará su captura original en `docs/diseno_header/antes_original.png`. Si no existe, pídesela.

### Fase 0 — Auditoría (solo lectura, cero cambios de código)

Entrega `docs/diseno_header/auditoria.md` con:

1. Mapa de archivos: componente del header, transporte, navegación, hojas de estilo y variables CSS.
2. Árbol de componentes del header y cómo se gestiona el módulo activo.
3. **Inventario de controles** (tabla): control · icono/etiqueta visible · archivo/componente · manejador o evento · qué hace realmente · condiciones de estado (habilitado, activo, deshabilitado). Incluye de forma explícita: ▾ junto a Rec, piano, enchufe, teléfono, ✦, ⇄, chat, personas, ambos avatares, ···, ?.
4. Módulos y grupos **tal como existen en el código**, y diferencias con la captura.
5. Inventario de color: de dónde sale cada color del header; dónde se definen el violeta, el dorado y el verde azulado; cuántos usos de ellos hay fuera del header.
6. Librería de iconos y fuentes: cuáles son, si están empaquetadas localmente, si la fuente tiene números tabulares.
7. Cómo se adapta hoy el header a distintos anchos.
8. Si el proyecto muestra nombre y estado de guardado, y de dónde sale ese dato.
9. Cómo se actualiza el contador de posición y qué componentes re-renderiza (riesgo de rendimiento).
10. Capturas "antes" en los seis anchos de prueba.
11. Lista de riesgos y cómo cada uno se mitiga.

Detente.

### Fase 1 — Tokens y componentes base

Crea los tokens (§3.1) y las clases/componentes base reutilizables: botón de transporte segmentado, botón fantasma, botón secundario, campo en celda, separador, elemento de navegación, tooltip. **Sin cambios de layout todavía.** Aplica tokens solo al header (§3.2). Captura 1920 y 1366.

### Fase 2 — Fila 1 completa (checkpoint principal)

Zonas A, B, C y D según §4.2–4.5. Entrega además una **hoja de estados**: captura de transporte con parado, reproduciendo, grabando, loop activo, click activo y un control deshabilitado. Verifica que el ancho del display no cambia con los compases 1, 99 y 999. Captura 1920, 1536 y 1366. **Este es el punto donde Joao debe aprobar la dirección visual.**

### Fase 3 — Fila 2 completa

Navegación, grupos, estado activo y racimo derecho según §4.6. Captura con **cada módulo activo, uno por uno** (la marca activa debe ser idéntica en todos). Captura 1920, 1536 y 1366.

### Fase 4 — Responsive, accesibilidad y QA

§5 y §6, más los criterios del §8. Entrega el informe final.

**Informe final:** archivos modificados · decisiones tomadas · resultado de cada criterio del §8 (cumple/no cumple, con evidencia) · desviaciones respecto a este documento y por qué · pendientes (incluida la unificación global del tema).

---

## 8. Criterios de aceptación (medibles)

Cada punto se comprueba con evidencia (script, captura o diff), no con "se ve bien".

1. Los controles de la misma clase miden exactamente la misma altura (28 / 32 / 40 / 36 px). Verifícalo leyendo `getBoundingClientRect` desde Playwright.
2. Los colores computados únicos del header pertenecen todos a los tokens del §3.1. No aparece violeta, dorado ni degradado alguno. Un script extrae los colores computados y los compara.
3. Radios solo de 0, 2 y 4 px. Ningún `box-shadow` decorativo, `gradient` ni `backdrop-filter` en el CSS del header (búsqueda por texto).
4. El ancho del display es idéntico con compases 1, 99 y 999. Ningún vecino se desplaza.
5. A los seis anchos de prueba no hay solapamientos ni recortes: sin intersección entre rectángulos de controles y `scrollWidth ≤ clientWidth` en la fila 1.
6. Todos los controles del inventario de la Fase 0 siguen presentes, con los mismos manejadores. El diff no muestra cambios en lógica, solo en marcado, clases y estilos.
7. Contrastes calculados por script: texto ≥ 4,5:1, iconos y contornos ≥ 3:1.
8. Navegación por teclado completa (Tab recorre todo en orden visual; foco visible; Enter/Espacio activan).
9. Los estados de transporte (parado, reproduciendo, grabando, loop, click, deshabilitado) son distinguibles en las capturas sin leer etiquetas.
10. Cero errores o avisos nuevos en la consola.
11. Durante la reproducción, solo el contador se actualiza; el resto del header no se re-renderiza (confirmado con el profiler o con un contador de renders).
12. Sin dependencias nuevas, salvo la de iconos si Joao la aprobó.
13. Comparación visual lado a lado con `antes_original.png`: el resultado se ve como un instrumento, no como una fila de tarjetas.

---

## 9. Fuera de alcance (no lo hagas ahora)

- Unificar el tema de los demás módulos (Mezcla, Editor, Live…). Se decide después de ver el header terminado.
- Cambiar atajos, comportamiento de campos o flujo de proyectos.
- Añadir funciones nuevas al header.
- **Reservado para más adelante, no implementar:** un grupo de indicadores de estado (audio, MIDI, guardado automático) entre el display y las herramientas, y el botón PANIC de Live. Solo evita decisiones de layout que lo impidan.

---

## Apéndice A — Registro de decisiones

| Decisión | Motivo |
|---|---|
| Un solo acento (verde azulado) | Tres acentos distintos (violeta, verde azulado, dorado) eran lo que más delataba la interfaz como "generada"; el violeta es un rasgo muy típico. |
| Muted `#687382` → `#7C8798` | El original medía 3,62:1 sobre el header. El nuevo, 4,79:1. |
| Display único con cuatro celdas | Posición, tiempo, tempo y compás son una unidad funcional. Sueltos parecen un formulario. |
| Botones planos agrupados, no tarjetas | Es lo que separa un DAW profesional de un panel web. |
| Exportar como botón secundario | Es una acción poco frecuente; no puede pesar más que Play. |
| Pestaña activa con una sola marca | La doble marca (caja + subrayado) ensucia la lectura. |
| Logo monocromo | Un logo multicolor en un header monocromático se lee como accidente. Reversible con una clase. |
| Tokens solo en el header por ahora | Reasignar variables compartidas puede romper otros módulos. La unificación global se aprueba después. |
| Fases con parada y capturas | Joao no es diseñador y necesita aprobar la dirección antes de que se aplique a todo. |
| Sin CDN | SONORA debe funcionar sin internet en el teatro. |
| Contador aislado | La UI no debe competir con el planificador de audio. |

### Revisión de la propuesta previa de ChatGPT

**Se conserva:** auditar antes de modificar, no tocar la lógica de audio, la lista de cosas prohibidas, el sistema de tokens con rejilla de 4 px, el protagonismo del contador, los estados hover/active/disabled, la prioridad del transporte en el responsive y el menú de desbordamiento, la validación visual obligatoria, "sin datos simulados".

**Se corrige:**
- Trataba como módulos las palabras "Estudio", "Obra" y "Escenario", que en la captura son etiquetas de grupo, y renombró dos grupos (ENTORNO, PRODUCCIÓN). Habría producido un grupo "PRODUCCIÓN" con un módulo "Producción". Aquí el código manda y los nombres no se tocan.
- No mencionaba el racimo derecho de la fila 2 (✦, Nuevo, Abrir, ···, avatares, sincronizar, chat, personas), que es donde más desorden hay.
- Muted con 3,62:1 de contraste.
- Acento verde azulado sin justificarlo; aquí se justifica (retirar violeta y dorado).
- "Exportar no demasiado llamativo" sin definir cómo; aquí se define.
- Sin orden de colapso concreto ni anchos de prueba; aquí sí, con escala del sistema al 125 %.
- Sin paradas intermedias; aquí fases con capturas.
- Pedía "comparar con la captura original" sin dársela a Code; aquí se guarda en el repositorio.
- No mencionaba rendimiento del contador, fuentes locales ni accesibilidad (aria, foco, tooltips con atajos).

**Se descarta:** ejecutar las nueve fases en una sola pasada tras una auditoría breve, sin que Joao pueda aprobar la dirección visual antes de que se aplique a todo el header.
