// Capa de persistencia desacoplada.
// Un "adapter" solo necesita load() y save(state). Hoy: localStorage.
// Mañana: Google Drive (appDataFolder) / Sheets / Calendar sin tocar el resto de la app.

const KEY = 'rumbo.state.v1';

export const localAdapter = {
  name: 'local',
  load() {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
  },
  save(state) {
    localStorage.setItem(KEY, JSON.stringify(state));
  },
};

/**
 * PLANTILLA (no implementado) para la futura conexión con Google Workspace:
 *  - Drive appDataFolder: respaldo/sincronización del JSON completo del estado.
 *  - Calendar: crear eventos recurrentes para los hábitos (hora + recordatorio).
 *  - Sheets: exportar movimientos financieros para tu contabilidad.
 * Requiere un OAuth client ID de Google Cloud (scopes drive.appdata, calendar.events, spreadsheets).
 */
export const googleAdapter = {
  name: 'google',
  available: false,
  async load() { throw new Error('Google Workspace aún no está conectado.'); },
  async save() { throw new Error('Google Workspace aún no está conectado.'); },
};

export let adapter = localAdapter;
