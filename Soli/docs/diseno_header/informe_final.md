# Rediseño del header · informe final (fases 3 y 4)

## Archivos modificados

| Archivo | Qué cambió |
|---|---|
| `css/header.css` | Fila 2 completa (navegación, grupos, activo, racimo derecho, avatares), menú `[···]`, reglas de ancho. |
| `css/style.css` | Se retiraron las reglas viejas de la fila 2 (violeta, dorado, verde de grupo, caja del activo). El resto de la app no se tocó. |
| `index.html` | Sin cambios de marcado en la fila 2 (la navegación ya existía). |
| `js/layout.js` | Menú de desbordamiento `[···]` de la fila 1 · tooltip con el atajo numérico de cada vista · `aria-current="page"` en la vista activa · desplazamiento automático hasta la vista activa · borde desvanecido · etiquetas de grupo que se ocultan solo cuando ya no caben. |
| `js/collab.js` | `renderPeople()` y `projectButtons()`: mismo contenido y manejadores, con iconos SVG; la lista de conectados ya no te incluye (tu cuenta sigue en su botón). |
| `js/assistant.js` | El ✦ pasa a SVG, sin contorno violeta. |
| `js/app.js` · `js/cueengine.js` | Una línea cada uno: Enter sobre un control del header con foco lo activa en vez de disparar el atajo de la vista (en Función, «GO seleccionado»). |
| `js/icons.js` | Un icono más (auriculares, para «Escucha conjunta»). |

## Decisiones

- **Escucha conjunta (⇄) → auriculares.** La especificación lo llama «Sincronizar», pero el código hace escucha conjunta (todos reproducen desde el mismo punto). El tooltip dice su nombre real.
- **«Personas» = «Usuarios y permisos»** (solo administradores).
- **Etiquetas de grupo:** la especificación dice «por debajo de ~1280 px» y pide medir. Medido, con tres personas conectadas, la navegación deja de caber con las etiquetas hacia los 1400 px. Por eso se ocultan solo cuando con ellas habría que desplazar. Se calcula en vivo, sin un número fijo.
- **Orden de colapso medido** (1920 → 1100): etiquetas · nombre del proyecto · `[···]` · Exportar solo icono · TIEMPO · Nuevo/Abrir solo icono y navegación desplazable. Transporte, POSICIÓN, BPM y COMPÁS no se ocultan nunca.
- **Espacio sigue siendo Play / GO** aunque el foco esté en un botón del header. El §6 pide que Espacio active botones, pero el §9 prohíbe cambiar atajos, y en la Función Espacio es el GO: un operador no puede perderlo por tener el foco en otro sitio. Enter sí activa el botón enfocado.

## Criterios del §8

Comprobados con `test19` (fila 1) y `test20` (fila 2, responsive y QA).

| # | Criterio | Resultado | Evidencia |
|---|---|---|---|
| 1 | Alturas iguales por clase | Cumple | Fila 1: 52 · transporte 32 · display 40 · herramientas 28. Fila 2: 36 · navegación 36 · fantasmas 28 · avatares 24. |
| 2 | Solo colores de los tokens; sin violeta ni dorado | Cumple | Script sobre todos los colores computados de las dos filas. |
| 3 | Radios 0/2/4, sin sombras decorativas, degradados ni backdrop | Cumple, con una excepción del §5 | La única «sombra» es la línea de 2 px del activo, que pide el §4.6. El único degradado es la máscara del borde desvanecido, que pide el §5.6; no es un color. |
| 4 | Display igual con compases 1, 99 y 999 | Cumple | test19. |
| 5 | Sin solapes ni recortes a 1920, 1600, 1536, 1366, 1280 y 1100 | Cumple | `fase4_<ancho>.png` y test20. |
| 6 | Mismos controles y manejadores | Cumple | Inventario completo. MIDI desde el menú `[···]` abre lo mismo que el botón. |
| 7 | Contraste | Cumple | Texto de la fila 2 ≥ 4,94:1; acento 7,15:1. |
| 8 | Teclado completo | Cumple (Espacio, ver arriba) | Tab recorre 36 paradas en orden visual con foco visible. Enter activa vistas, ✦ y botones. El menú `[···]` se maneja con flechas, Inicio, Fin, Enter y Escape (Escape devuelve el foco). |
| 9 | Estados distinguibles | Cumple | `fase2_hoja_de_estados.png`. |
| 10 | Cero errores nuevos en consola | Cumple | test19 y test20. |
| 11 | Durante la reproducción solo cambia el contador | Cumple | Fila 2: 0 cambios en 2 s de reproducción. |
| 12 | Sin dependencias nuevas | Cumple | Sin package.json. Iconos Lucide (aprobado) copiados como trazos, con su licencia en `icons/`. |
| 13 | Comparación con `antes_original.png` | Pendiente | No está esa captura en el repositorio. La comparación se puede hacer con `fase0_*.png` (antes) y `fase4_*.png` (después), que son de los mismos anchos. |

## Capturas

- `fase3_activo_<vista>.png`: las 10 vistas activas, una por una, con la marca idéntica.
- `fase4_<ancho>.png`: los 6 anchos de prueba.
- `fase4_1100_live.png`: Live activo a 1100 px, desplazado a la vista.
- `fase4_menu.png`: el menú `[···]`.

## Pendiente

- **Unificar el tema** del resto de la app: Mezcla, Editor, Live y las demás vistas siguen en violeta. Se decide ahora que el header está terminado (§9).
- El criterio 13, si se agrega `antes_original.png`.
- Reservado, sin implementar (§9): los indicadores de audio/MIDI/guardado entre el display y las herramientas, y el PANIC de Live en el header. El layout los admite.
