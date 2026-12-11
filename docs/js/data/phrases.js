// Frases de cierre del día. Escritas para Rumbo (by: 'Rumbo') salvo las que citan la Escritura (RVR1960).
// kind 'victoria' = día completo · 'constancia' = día incompleto (la meta es volver, no castigar).
import { dayOfYear } from '../lib/date.js';

export const PHRASES = {
  victoria: [
    { text: 'Hoy fuiste fiel en lo pequeño. Así se construyen los imperios que nadie ve nacer.', by: 'Rumbo' },
    { text: 'Cumplir lo que te prometiste vale más que cualquier aplauso. Hoy te honraste a ti mismo y honraste a Dios.', by: 'Rumbo' },
    { text: 'La disciplina de hoy es la libertad de tu mañana. Descansa: lo ganaste.', by: 'Rumbo' },
    { text: 'Un día completo no es un día perfecto; es un día entregado. Y Dios honra lo entregado.', by: 'Rumbo' },
    { text: 'Cada misión cumplida es un ladrillo. Hoy pusiste otro en la obra que Dios te encargó.', by: 'Rumbo' },
    { text: 'Hoy dejaste de ser el que quería y fuiste el que hizo. Mañana, otra vez.', by: 'Rumbo' },
    { text: 'La constancia silenciosa es el idioma de los constructores. Hoy hablaste con fluidez.', by: 'Rumbo' },
    { text: 'No fue suerte ni ánimo: fue decisión. Repite esa decisión mañana a la misma hora.', by: 'Rumbo' },
    { text: 'Tu carácter se forja en días como hoy: sin público y con evidencia.', by: 'Rumbo' },
    { text: 'Terminaste lo que empezaste. Esa es la semilla de todos tus sueños.', by: 'Rumbo' },
    { text: 'Guarda esta sensación: es la paga de la disciplina, y vale cada esfuerzo.', by: 'Rumbo' },
    { text: 'Hoy sembraste. La cosecha aún no se ve, pero la tierra no miente.', by: 'Rumbo' },
    { text: 'El que es fiel en lo muy poco, también en lo más es fiel.', by: 'Lucas 16:10' },
    { text: 'No nos cansemos, pues, de hacer bien; porque a su tiempo segaremos, si no desmayamos.', by: 'Gálatas 6:9' },
  ],
  constancia: [
    { text: 'Hoy no salió completo. No importa: lo que no se rinde, se levanta. Mañana, empieza por la versión mínima.', by: 'Rumbo' },
    { text: 'Un día incompleto no borra el camino recorrido. Lo borra abandonar, y tú no abandonas.', by: 'Rumbo' },
    { text: 'Porque siete veces cae el justo, y vuelve a levantarse.', by: 'Proverbios 24:16' },
    { text: 'No necesitas un día perfecto; necesitas volver. Vuelve mañana, aunque sea con lo mínimo.', by: 'Rumbo' },
    { text: 'Nuevas son cada mañana; grande es tu fidelidad.', by: 'Lamentaciones 3:23' },
    { text: 'Los grandes proyectos no se pierden por un mal día, sino por la racha rota que no se retoma. Retómala.', by: 'Rumbo' },
    { text: 'Lo importante no es lo que dejaste pendiente hoy, sino lo primero que decides hacer mañana.', by: 'Rumbo' },
    { text: 'Cansado no es derrotado. Descansa, ora, y mañana empieza por lo más pequeño.', by: 'Rumbo' },
    { text: 'Hiciste algo, y algo es infinitamente más que nada. Sumemos eso y sigamos.', by: 'Rumbo' },
    { text: 'Sé amable contigo: estás construyendo algo grande, y eso toma años, no días.', by: 'Rumbo' },
    { text: 'Porque los que menospreciaron el día de las pequeñas cosas se alegrarán.', by: 'Zacarías 4:10' },
  ],
};

export function pickPhrase(kind, key) {
  const list = PHRASES[kind];
  const seed = [...key].reduce((a, c) => a + c.charCodeAt(0), 0) + dayOfYear();
  return list[seed % list.length];
}
