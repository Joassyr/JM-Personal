// Configuración de dominio. Cambiar aquí cambia la app entera (útil si otros la usan).

export const AREAS = {
  espiritual: {
    id: 'espiritual', label: 'Espiritual', color: 'var(--c-spirit)', maxGoals: 2,
    hint: 'Discipular, Palabra, oración, ayuno, generosidad.',
    ejemplos: ['Leer el Evangelio de Juan con propósito', 'Discipular a una persona durante 6 meses', 'Ayuno semanal'],
  },
  personal: {
    id: 'personal', label: 'Personal', color: 'var(--c-personal)', maxGoals: 2,
    hint: 'Carácter: alimentación, sueño, ejercicio, lectura, meditación.',
    ejemplos: ['Dormir 7 horas', 'Leer 12 libros este año', 'Entrenar 3 veces por semana'],
  },
  finanzas: {
    id: 'finanzas', label: 'Finanzas', color: 'var(--c-finance)', maxGoals: 2,
    hint: 'Ingresos nuevos, ahorro, deudas, inversión, generosidad.',
    ejemplos: ['Generar mi primer ingreso propio', 'Fondo de emergencia de 3 meses', 'Salir de deudas'],
  },
  suenos: {
    id: 'suenos', label: 'Sueños', color: 'var(--c-dream)', maxGoals: 5,
    hint: 'Las empresas y obras que quieres construir, paso a paso.',
    ejemplos: ['Mi empresa de eventos', 'Una fundación', 'Una finca con vivero'],
  },
};
export const AREA_IDS = Object.keys(AREAS);
// Orden en que se presentan las misiones: lo más importante (y lo que más se descuida) primero.
export const AREA_PRIORITY = ['espiritual', 'personal', 'finanzas', 'suenos'];

// "Empieza con lo poco": límites que crecen solo con constancia demostrada.
export const LIMITS = {
  habitsStart: 3,         // hábitos activos al comenzar
  habitsMax: 7,           // techo absoluto
  perfectDaysPerStep: 14, // cada 14 días "perfectos" se desbloquea +1 hábito
};

// Tipos de prueba que pide una misión al completarse.
export const PROOFS = {
  nota: { label: 'Nota', icon: 'edit', prompt: '¿Qué hiciste o aprendiste? Una frase basta.' },
  foto: { label: 'Foto o captura', icon: 'camera', prompt: 'Sube una foto o captura de pantalla como evidencia.' },
  dato: { label: 'Dato', icon: 'hash', prompt: 'Registra el número.' },
  ninguna: { label: 'Sin prueba', icon: 'check', prompt: '' },
};

// Puntos de experiencia (XP). Todo se calcula del registro: si deshaces algo, el XP se ajusta solo.
export const XP = { mission: 10, stage: 50, perfectDay: 25, focus5: 2, dream: 500 };
export const LEVEL_TITLES = ['Semilla', 'Brote', 'Raíz', 'Tallo', 'Rama', 'Flor', 'Fruto', 'Árbol', 'Huerto', 'Bosque', 'Cedro'];

export const WEEKDAYS = [
  { n: 1, short: 'L', long: 'Lunes' }, { n: 2, short: 'M', long: 'Martes' },
  { n: 3, short: 'X', long: 'Miércoles' }, { n: 4, short: 'J', long: 'Jueves' },
  { n: 5, short: 'V', long: 'Viernes' }, { n: 6, short: 'S', long: 'Sábado' },
  { n: 0, short: 'D', long: 'Domingo' },
];

export const CATEGORIES = {
  expense: ['Vivienda', 'Alimentación', 'Transporte', 'Salud', 'Educación', 'Diezmo y generosidad', 'Negocio', 'Equipo', 'Ocio', 'Deudas', 'Otros'],
  income: ['Salario', 'Comisiones', 'Eventos y servicios', 'Renta de equipo', 'Venta de equipo', 'Inversiones', 'Regalos', 'Otros'],
};
export const GIVING_CATEGORY = 'Diezmo y generosidad';

export const CURRENCIES = ['USD', 'MXN', 'COP', 'EUR', 'ARS', 'PEN', 'CLP', 'DOP', 'GTQ', 'CRC', 'HNL', 'UYU', 'BRL'];

export const FOCUS_MINUTES = [15, 25, 45, 60];
