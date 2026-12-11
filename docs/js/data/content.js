// Versículo y frase del día. Se elige por día del año → todos los días cambia, sin red.
// NOTAS:
//  - Versículos: Reina-Valera 1960 (RVR1960), © Sociedades Bíblicas. Para uso personal.
//    Si la app se distribuye a otros, cambiar a una versión de dominio público o a una API con licencia.
//  - Frases: autores y obras reales; traducciones al español libres (marcadas). Verifica la cita
//    exacta contra tu edición antes de compartirla públicamente.
import { dayOfYear } from '../lib/date.js';

export const VERSES = [
  { ref: 'Josué 1:9', text: 'Mira que te mando que te esfuerces y seas valiente; no temas ni desmayes, porque Jehová tu Dios estará contigo en dondequiera que vayas.' },
  { ref: 'Proverbios 16:3', text: 'Encomienda a Jehová tus obras, y tus pensamientos serán afirmados.' },
  { ref: 'Mateo 6:33', text: 'Mas buscad primeramente el reino de Dios y su justicia, y todas estas cosas os serán añadidas.' },
  { ref: 'Filipenses 4:13', text: 'Todo lo puedo en Cristo que me fortalece.' },
  { ref: 'Salmo 119:105', text: 'Lámpara es a mis pies tu palabra, y lumbrera a mi camino.' },
  { ref: 'Proverbios 4:23', text: 'Sobre toda cosa guardada, guarda tu corazón; porque de él mana la vida.' },
  { ref: 'Mateo 28:19', text: 'Por tanto, id, y haced discípulos a todas las naciones, bautizándolos en el nombre del Padre, y del Hijo, y del Espíritu Santo.' },
  { ref: '2 Timoteo 2:2', text: 'Lo que has oído de mí ante muchos testigos, esto encarga a hombres fieles que sean idóneos para enseñar también a otros.' },
  { ref: 'Santiago 1:5', text: 'Y si alguno de vosotros tiene falta de sabiduría, pídala a Dios, el cual da a todos abundantemente y sin reproche, y le será dada.' },
  { ref: 'Proverbios 21:5', text: 'Los pensamientos del diligente ciertamente tienden a la abundancia; mas todo el que se apresura alocadamente, de cierto va a la pobreza.' },
  { ref: 'Lucas 16:10', text: 'El que es fiel en lo muy poco, también en lo más es fiel.' },
  { ref: 'Gálatas 6:9', text: 'No nos cansemos, pues, de hacer bien; porque a su tiempo segaremos, si no desmayamos.' },
  { ref: 'Isaías 40:31', text: 'Pero los que esperan a Jehová tendrán nuevas fuerzas; levantarán alas como las águilas; correrán, y no se cansarán; caminarán, y no se fatigarán.' },
  { ref: 'Salmo 90:12', text: 'Enséñanos de tal modo a contar nuestros días, que traigamos al corazón sabiduría.' },
  { ref: 'Habacuc 2:2', text: 'Escribe la visión, y declárala en tablas, para que corra el que leyere en ella.' },
  { ref: '2 Corintios 9:7', text: 'Cada uno dé como propuso en su corazón: no con tristeza, ni por necesidad, porque Dios ama al dador alegre.' },
  { ref: 'Mateo 6:6', text: 'Mas tú, cuando ores, entra en tu aposento, y cerrada la puerta, ora a tu Padre que está en secreto; y tu Padre que ve en lo secreto te recompensará en público.' },
  { ref: 'Salmo 37:5', text: 'Encomienda a Jehová tu camino, y confía en él; y él hará.' },
  { ref: '1 Corintios 9:25', text: 'Todo aquel que lucha, de todo se abstiene; ellos, a la verdad, para recibir una corona corruptible, pero nosotros, una incorruptible.' },
  { ref: 'Romanos 12:2', text: 'No os conforméis a este siglo, sino transformaos por medio de la renovación de vuestro entendimiento, para que comprobéis cuál sea la buena voluntad de Dios, agradable y perfecta.' },
  { ref: 'Eclesiastés 3:1', text: 'Todo tiene su tiempo, y todo lo que se quiere debajo del cielo tiene su hora.' },
  { ref: 'Zacarías 4:10', text: 'Porque los que menospreciaron el día de las pequeñas cosas se alegrarán.' },
  { ref: 'Colosenses 3:23', text: 'Y todo lo que hagáis, hacedlo de corazón, como para el Señor y no para los hombres.' },
  { ref: 'Efesios 5:15-16', text: 'Mirad, pues, con diligencia cómo andéis, no como necios sino como sabios, aprovechando bien el tiempo, porque los días son malos.' },
];

export const QUOTES = [
  { text: 'No te elevas al nivel de tus metas; caes al nivel de tus sistemas.', author: 'James Clear', work: 'Hábitos atómicos' },
  { text: 'Quien tiene un porqué para vivir encuentra casi siempre el cómo.', author: 'Viktor Frankl', work: 'El hombre en busca de sentido (citando a Nietzsche)' },
  { text: 'Si no priorizas tu vida, alguien más lo hará.', author: 'Greg McKeown', work: 'Esencialismo' },
  { text: 'Empieza con el fin en mente.', author: 'Stephen R. Covey', work: 'Los 7 hábitos de la gente altamente efectiva' },
  { text: '¿Cuál es la ÚNICA cosa que puedo hacer tal que, al hacerla, todo lo demás sea más fácil o innecesario?', author: 'Gary Keller', work: 'La única cosa' },
  { text: 'Una larga obediencia en la misma dirección.', author: 'Eugene Peterson', work: 'Título de su libro, tomado de Nietzsche' },
  { text: 'La superficialidad es la maldición de nuestra era.', author: 'Richard Foster', work: 'Alabanza a la disciplina' },
  { text: 'Lo que viene a nuestra mente cuando pensamos en Dios es lo más importante acerca de nosotros.', author: 'A. W. Tozer', work: 'El conocimiento del Dios santo' },
  { text: 'Cuando Cristo llama a un hombre, lo invita a venir y morir.', author: 'Dietrich Bonhoeffer', work: 'El precio de la gracia' },
  { text: 'La riqueza es lo que no ves.', author: 'Morgan Housel', work: 'La psicología del dinero' },
  { text: 'Una parte de todo lo que ganas es tuya para conservarla.', author: 'George S. Clason', work: 'El hombre más rico de Babilonia' },
  { text: 'No es que tengamos poco tiempo, sino que perdemos mucho.', author: 'Séneca', work: 'Sobre la brevedad de la vida' },
  { text: 'Somos lo que hacemos repetidamente. La excelencia, entonces, no es un acto, sino un hábito.', author: 'Will Durant', work: 'La historia de la filosofía (sobre Aristóteles)' },
  { text: 'Si no es correcto, no lo hagas; si no es verdad, no lo digas.', author: 'Marco Aurelio', work: 'Meditaciones' },
  { text: 'Cuídate de los pequeños gastos: una pequeña fuga hunde un gran barco.', author: 'Benjamin Franklin', work: 'El camino hacia la riqueza' },
  { text: 'La oración no nos prepara para la obra mayor; la oración es la obra mayor.', author: 'Oswald Chambers', work: 'En pos de lo supremo' },
  { text: 'Un viaje de mil millas comienza con un solo paso.', author: 'Lao Tse', work: 'Tao Te Ching' },
];

export function dailyPick(date = new Date()) {
  const n = dayOfYear(date);
  return { verse: VERSES[n % VERSES.length], quote: QUOTES[(n * 7 + 3) % QUOTES.length] };
}
