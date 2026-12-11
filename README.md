# JM-Personal

Aquí estarán todos los proyectos que me ayudan en mi agenda personal.

## Rumbo (`/app`)

App personal para vivir con propósito: **espíritu, carácter, patrimonio y sueños**, con un sistema diario pequeño.
PWA (se instala en el celular desde el navegador y funciona sin conexión), pensada primero para móvil y con vista de escritorio.

### Cómo probarla

```bash
cd app
python3 -m http.server 8000     # o cualquier servidor estático
# abrir http://localhost:8000
```

En el celular: publícala (GitHub Pages sirve: la carpeta `docs/`) y usa **Compartir → Agregar a pantalla de inicio**.
Sin build, sin dependencias, sin cuentas. Los datos viven en el dispositivo (`localStorage`); respaldo en Ajustes → Exportar.

### Qué incluye (Fase 1)

| Pantalla | Qué hace |
|---|---|
| **Hoy** | Versículo (RVR1960) y frase del día de autores reales; solo los hábitos que tocan hoy; anillo de progreso; "compuerta" de redes. |
| **Hoy** | Asistente con *misiones del día*, nivel/XP y racha. Cada misión pide una **prueba** (nota, foto/captura o dato) que se guarda en la **Bitácora**. Al cerrar el día, una frase de cierre (completo o no). |
| **Sueños** | Cada sueño es un **camino por niveles** (estilo Duolingo): etapas que se desbloquean en orden, con desafío y prueba. "Sembrar mis sueños" carga una plantilla editable (`docs/js/data/seed.js`). Metas de las otras áreas: máx. 2 por área; Sueños: 5. |
| **Finanzas** | Entidades separadas (Personal, KINGDOM, emprendimientos…), ingresos/gastos, activos/pasivos, patrimonio neto, ahorro y % de generosidad, metas financieras. Todo se calcula del registro: siempre al día. |
| **Enfoque** | Sesiones de 15–60 min a pantalla completa, "primero lo primero" (requiere hábitos del día), lista de distracciones y guía para bloqueo nativo. |

### Anti-sobrecarga (decisión de diseño)

- Máximo **2 metas activas por área** (5 en Sueños).
- Empiezas con **3 hábitos activos**; se desbloquea **+1 cada 14 días perfectos** (hasta 7). Ver `js/data/config.js › LIMITS`.
- Cada hábito pide **disparador** ("después de…") y **versión mínima de 2 minutos** (intenciones de implementación, Gollwitzer; hábitos diminutos, B. J. Fogg).

### Límite técnico honesto: bloqueo de redes

Una PWA **no puede bloquear otras apps** del teléfono (ni iOS ni Android lo permiten desde el navegador). Hoy Rumbo hace lo posible:
compuerta de hábitos, temporizador y guía para activar *Concentración/Tiempo en pantalla* (iOS) o *Bienestar digital* (Android).
El bloqueo automático real requiere empaquetarla como app nativa (Fase 3).

### Estructura (para que otros puedan usarla / contribuir)

```
docs/
  index.html · manifest.webmanifest · sw.js   PWA instalable y offline
  css/styles.css                              tokens de diseño + componentes
  js/
    main.js                                   router (hash) + shell
    store.js                                  estado único, persistencia, suscripciones
    sync/index.js                             ADAPTADORES de persistencia (local hoy, Google mañana)
    data/config.js · content.js               áreas, límites, categorías · versículos y frases
    domain/{goals,habits,finance}.js          reglas de negocio (sin DOM)
    ui/{today,goals,finance,focus,settings,sheet}.js   pantallas
    lib/{dom,date,icons}.js                   utilidades
```

Regla: `domain/` no toca el DOM; `ui/` no contiene reglas. Cambiar áreas, límites, categorías o contenido se hace en `data/`.

### Hoja de ruta

1. **Fase 1 (hecha):** PWA con metas, hábitos, finanzas y enfoque.
2. **Fase 2 — Google Workspace:** OAuth + adaptador `googleAdapter` (ya esbozado en `sync/index.js`): respaldo/sync en Drive (`appDataFolder`), hábitos en Calendar, movimientos a Sheets.
3. **Fase 3 — Nativa (Capacitor):** bloqueo real de apps, notificaciones, widget.
4. **Más adelante:** planes de ayuno/generosidad/oración con plantillas, lectura bíblica con plan, revisión semanal, multi-idioma, cuentas para compartir con otros.

### Notas de contenido y licencias

- Versículos: Reina-Valera 1960 (© Sociedades Bíblicas), uso personal. Para distribuir a terceros, cambiar a versión de dominio público o API licenciada.
- Frases: autores y obras reales con traducción libre al español; verifica la cita exacta en tu edición antes de publicarla.


## Novedades (v2)
- KINGDOM y otras entidades pueden **bloquearse hasta una fecha** (no cuentan como "disponible hoy"); ingresos nuevos por fuente.
- Enfoque: botón que lanza un **Atajo de iPhone** (Concentración) y descanso al terminar la sesión.
- Salud/pulsera: un Atajo puede abrir `…/#/dato?tipo=pasos&valor=8000` y Rumbo registra el dato. Lectura directa de HealthKit requiere la app nativa (Fase 3).
- Las fotos viven en este dispositivo (IndexedDB) y **no** entran en el respaldo JSON.
