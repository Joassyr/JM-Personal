# Fase 2 · fila 1 (resumen)

Hecho: tokens `--soli-*` (`css/tokens.css`), fuentes Inter y JetBrains Mono locales (`fonts/`), iconos Lucide locales (`js/icons.js`), tooltip propio (`js/tooltip.js`), hoja `css/header.css` y nuevo marcado de la fila 1 (identidad, transporte segmentado, display unificado, herramientas, Exportar secundario).

Cambios de código fuera del marcado (todos mínimos):
- `js/app.js`: se quitó la línea que cambiaba el texto de Play (▶/❚❚); ahora lo hace el CSS con la clase `.on`. Misma función, otro icono.
- `js/layout.js`: los cuatro botones creados por JS usan SVG y llevan separadores; bloque de nombre y estado de guardado.
- `js/collab.js`: `setSync` y `setSaved` avisan al bloque de identidad (una llamada añadida a cada una; la lógica de guardado no cambia).

Criterios del §8 comprobados por script (`test19`): 1, 2, 3, 4, 5 (1920/1536/1366/1280/1100), 6, 7, 9, 10 y 11. Quedan para la Fase 4: 8 completo (fila 2), 12 y 13.

Capturas: `fase2_1920.png`, `fase2_1536.png`, `fase2_1366.png` (y 1280 y 1100), `fase2_hoja_de_estados.png` (parado, reproduciendo, loop+click, grabando; el deshabilitado en `fase2_estado_deshabilitado.png`), `fase2_tooltip.png`, `fase2_foco_teclado.png`.
