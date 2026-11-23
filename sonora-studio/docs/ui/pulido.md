# Interfaz 0.15: criterios y decisiones

Modo de diseño: **herramienta de trabajo** (el usuario está en una tarea, no mirando una página). Por eso: familiaridad antes que sorpresa, densidad donde hace falta, movimiento solo como respuesta a una acción.

## Reglas aplicadas

| Regla | Aplicación |
|---|---|
| Un solo acento, para estado y acción | `--accent` (verde azulado `#19b89a`); el texto sobre él es oscuro (`--on-accent`, 7,6:1). Elegible en ⚙. |
| Superficies y texto de un solo sistema | La app usa los tokens `--soli-*` de la barra. `--dim` sube a `#7c8798`. |
| Pulsar responde | `scale(.97)` en `:active`, 120 ms. |
| Curvas fuertes, nunca ease-in | `cubic-bezier(.23, 1, .32, 1)`; transiciones de propiedades concretas, nunca `all`. |
| Duraciones | Pulsación 120 ms, hover 140 ms, ventanas y menús 140–180 ms. |
| Lo que se repite no se anima | Atajos de teclado y cambio de módulo sin animación. |
| Foco visible | Anillo de 2 px en el acento en todos los controles. |
| Reducir movimiento | `prefers-reduced-motion` anula transiciones y animaciones. |
| Sin decoración | Sin degradados, brillos ni barras laterales de color; el color de una pista es un cuadrito. |
| Estados vacíos | Dicen qué es y qué hacer, con la acción a mano. |
| Elementos del navegador | Selección, barras de desplazamiento y casillas con el acento. |

## Qué no se tocó

- Colores de categoría (Score, Soundtrack, Ambiente, Foley, Walla, Voz, SFX): son datos.
- La barra superior: ya cumplía estas reglas (fases 1 a 4).
- Los atajos de teclado.

## Fuentes de criterio

Guías públicas leídas como referencia: *frontend-design* (Anthropic), *Impeccable* (P. Bakaus), *Taste Skill* (L. Leonxlnx, pensada para sitios web de empresa: solo se aplicó lo que sirve a una app), *emil-design-eng* y *animate* (E. Kowalski), *UI UX Pro Max* (nextlevelbuilder).
