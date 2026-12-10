// Configuración de dominio. Cambiar aquí cambia la app entera (útil si otros la usan).

export const AREAS = {
  espiritual: {
    id: 'espiritual', label: 'Espiritual', color: 'var(--c-spirit)',
    hint: 'Discipular, Palabra, oración, ayuno, generosidad.',
    ejemplos: ['Leer el Evangelio de Juan con propósito', 'Discipular a una persona durante 6 meses', 'Ayuno semanal'],
  },
  personal: {
    id: 'personal', label: 'Personal', color: 'var(--c-personal)',
    hint: 'Carácter: alimentación, sueño, ejercicio, lectura, meditación.',
    ejemplos: ['Dormir 7 horas', 'Leer 12 libros este año', 'Entrenar 3 veces por semana'],
  },
  finanzas: {
    id: 'finanzas', label: 'Finanzas', color: 'var(--c-finance)',
    hint: 'Ahorro, deudas, inversión, ingresos, generosidad.',
    ejemplos: ['Fondo de emergencia de 3 meses', 'Salir de deudas', 'Aportar a KINGDOM cada mes'],
  },
  suenos: {
    id: 'suenos', label: 'Sueños', color: 'var(--c-dream)',
    hint: 'Lo que hoy parece lejos, convertido en ruta.',
    ejemplos: ['Publicar mi libro', 'Viajar con mi familia', 'Abrir mi centro de formación'],
  },
};
export const AREA_IDS = Object.keys(AREAS);

// "Empieza con lo poco": límites que crecen solo con constancia demostrada.
export const LIMITS = {
  habitsStart: 3,      // hábitos activos al comenzar
  habitsMax: 7,        // techo absoluto
  perfectDaysPerStep: 14, // cada 14 días "perfectos" se desbloquea +1 hábito
  goalsPerArea: 2,     // metas activas por área
};

export const WEEKDAYS = [
  { n: 1, short: 'L', long: 'Lunes' }, { n: 2, short: 'M', long: 'Martes' },
  { n: 3, short: 'X', long: 'Miércoles' }, { n: 4, short: 'J', long: 'Jueves' },
  { n: 5, short: 'V', long: 'Viernes' }, { n: 6, short: 'S', long: 'Sábado' },
  { n: 0, short: 'D', long: 'Domingo' },
];

export const CATEGORIES = {
  expense: ['Vivienda', 'Alimentación', 'Transporte', 'Salud', 'Educación', 'Diezmo y generosidad', 'Negocio', 'Ocio', 'Deudas', 'Otros'],
  income: ['Salario', 'Negocio / ventas', 'Inversiones', 'Regalos', 'Otros'],
};
export const GIVING_CATEGORY = 'Diezmo y generosidad';

export const CURRENCIES = ['USD', 'MXN', 'COP', 'EUR', 'ARS', 'PEN', 'CLP', 'DOP', 'GTQ', 'CRC', 'HNL', 'UYU', 'BRL'];

export const FOCUS_MINUTES = [15, 25, 45, 60];
