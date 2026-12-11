// Las recompensas son ideas iniciales: cámbialas desde la app.
// Plantilla opcional "Mis sueños": se siembra solo si la pides (Sueños → Sembrar mis sueños).
// Todo es EDITABLE después. Sintaxis de etapas: "# Nivel" abre una sección; "Etapa | desafío".
// NOTA DE PRIVACIDAD: si este repositorio se hace público, este archivo también lo será.

export const SEED = {
  entities: [
    { name: 'KINGDOM', lockedUntil: '2027-09-01' }, // ahorro disponible al cumplir el año de mentoría (ajusta el día exacto)
    { name: 'Eventos y equipo' },
  ],
  goals: [
    {
      key: 'dios', area: 'espiritual', title: 'Conexión diaria con Dios',
      purpose: 'Mi fe es mi recurso más poderoso. Sin estar conectado a la fuente de vida, nada de lo demás se sostiene.',
      finish: 'Un 2027 completo de tiempo diario con Dios, con registro de lo que Él me va mostrando.',
      deadline: '2027-12-31',
      boundaries: ['No empiezo el día con el teléfono antes de orar', 'No dejo a Dios para "cuando haya tiempo"'],
      stages: `# Fundamento
7 días seguidos | Tiempo con Dios 7 días seguidos | Tu bebida favorita
21 días seguidos | Tres semanas sin fallar
Un mes completo | Todo el mes con tu hábito cumplido
# Profundidad
Leer un evangelio completo | Termina Juan, Marcos, Lucas o Mateo
Orar por alguien cada día | Un mes orando por una persona concreta
Un ayuno de un día | Con propósito y registro
# Fruto
100 días de constancia | Cien días con tu tiempo con Dios | Una cena especial
Discipular a una persona | Empieza a caminar con alguien`,
    },
    {
      key: 'caracter', area: 'personal', title: 'El carácter que sostiene mis sueños',
      purpose: 'Para crear y sostener lo que Dios puso en mi corazón necesito salud, disciplina y carácter.',
      finish: 'Hábitos de cuerpo y mente consolidados durante todo 2027.',
      deadline: '2027-12-31',
      boundaries: ['No negocio mi descanso', 'No dejo el ejercicio por "falta de tiempo"'],
      stages: `# Cuerpo
Dormir 7 horas | Siete noches seguidas
Ejercicio constante | Tres veces por semana durante un mes
# Mente
Leer un libro completo | Termina y escribe 3 ideas
Meditar 10 días seguidos | Diez minutos de silencio
# Carácter
30 días de disciplina | Cumple tus misiones 30 días`,
    },
    {
      key: 'ingresos', area: 'finanzas', title: 'Nuevos ingresos para sostener los sueños',
      purpose: 'Los ingresos nuevos cubren los costos de arrancar y alimentan KINGDOM; lo ahorrado ahí se libera en septiembre de 2027.',
      finish: 'Ingresos propios recurrentes y ahorro de KINGDOM listo para septiembre.',
      deadline: '2027-09-01',
      boundaries: ['No gasto lo ahorrado en KINGDOM antes de tiempo'],
      stages: `# Base
Registrar 30 días | Anota cada ingreso y gasto durante 30 días
Definir mi meta mensual | ¿Cuánto ingreso nuevo necesito al mes?
# Ingresos
Primer ingreso propio | Un evento o una renta de equipo
Tres meses seguidos | Ingresos nuevos tres meses consecutivos
Ahorro listo para septiembre | Confirma el monto disponible`,
    },
    {
      key: 'eventos', area: 'suenos', reward: 'Un fin de semana de viaje', title: 'Eventos y renta de equipo (2027)',
      purpose: 'Es el primer peldaño: una empresa propia de organización de eventos con renta de equipo, mientras sigo en Eventum.',
      finish: 'Operando mi propia línea de eventos y renta de equipo, con clientes y utilidades.',
      deadline: '2027-12-31',
      boundaries: ['No descuido mis compromisos con Eventum mientras arranco', 'No compro equipo sin un cliente o plan que lo pague'],
      stages: `# Arranque
Definir la oferta | Qué eventos organizo y qué equipo renta
Inventario inicial | Qué equipo subrento o compro primero
Primer cliente propio | Cierra tu primera venta | Comida en tu restaurante favorito
# Tracción
Cinco eventos propios | Con registro y evidencia
Equipo propio rentable | Un equipo que ya se pagó solo
Decisión de independencia | Evalúa 2028: ¿dejo de depender de Eventum? | Un viaje`,
    },
    {
      key: 'fabrica-av', area: 'suenos', reward: 'Un auto de regalo', title: 'Fábrica de equipos audiovisuales e instrumentos',
      purpose: 'Fabricar mis propios equipos audiovisuales e instrumentos, con tienda, productora de eventos y una escuela de música.',
      finish: 'Fábrica operando con tienda de audiovisuales, productora de eventos y escuela de música.',
      deadline: '',
      boundaries: ['No fabrico antes de dominar la venta y la renta'],
      stages: `# Cimientos
Empresa de eventos funcionando | Viene del peldaño 2027
Renta de equipo con ingresos recurrentes
# Marcas propias
Tienda de audiovisuales | Primera tienda abierta
Productora audiovisual | Para todo tipo de eventos
Escuela de música | Primer grupo de alumnos
# Fábrica
Estudio de factibilidad | Qué fabricar primero y cuánto cuesta
Primer prototipo propio | Equipo o instrumento
Fábrica en operación`,
    },
    {
      key: 'construccion', area: 'suenos', title: 'Fábrica de materia prima y constructora',
      purpose: 'Producir materiales de construcción (metales, cemento, plásticos), con ferretería B2B y B2C y una constructora que levante residenciales, condominios y plazas con socios.',
      finish: 'Fábrica de materia prima, ferretería y constructora funcionando, con una primera residencial o plaza propia.',
      deadline: '',
      boundaries: ['No inicio una obra sin socios, números y respaldo'],
      stages: `# Comercio
Estudio de mercado | Metales, cemento y plásticos
Ferretería B2C y B2B | Primer punto de venta
# Construcción
Constructora | Residencial, industrial e inmobiliario
Primera obra propia | Con socios
Residencial, condominios y plazas | Desarrollo propio con socios
# Fábrica
Planta de materia prima | Primer producto fabricado`,
    },
    {
      key: 'agricultura', area: 'suenos', title: 'Agricultura: viveros y cultivos',
      purpose: 'Viveros y terrenos de granos básicos, frutas y verduras, con distribución B2B y B2C.',
      finish: 'Viveros y cultivos produciendo y distribuyendo a empresas y al público.',
      deadline: '',
      boundaries: ['No compro terreno sin plan de agua, mercado y manos'],
      stages: `# Semilla
Aprender y visitar | Conoce 3 productores y sus números
Vivero piloto | Pequeño y medible
# Siembra
Terreno con granos básicos
Frutas y verduras
# Cosecha
Distribución B2B
Distribución B2C`,
    },
    {
      key: 'fundacion', area: 'suenos', title: 'Fundación para rehabilitar y transformar vidas',
      purpose: 'Rehabilitar a toda persona mediante transformación mental, enseñarle a valerse por sí misma (oficios, orientación financiera, inteligencia emocional) y, sobre todo, presentarle a Jesús.',
      finish: 'Una fundación constituida con un programa que transforma vidas y las lleva a Jesús.',
      deadline: '',
      boundaries: ['No lanzo el programa sin un modelo claro y gente preparada'],
      stages: `# Visión
Escribir visión y modelo | Cómo transforma tu programa a una persona
Aprender de quienes ya lo hacen | Visita 3 fundaciones
# Piloto
Grupo piloto pequeño | Con registro de resultados
Oficios, finanzas y emociones | Contenido base del programa
# Fundación
Constitución legal
Primera sede`,
    },
  ],
  habits: [
    { goal: 'dios', name: 'Tiempo con Dios', cue: 'Antes de abrir redes o mensajes', minimal: '1 versículo y 1 oración', proof: 'nota' },
    { goal: 'ingresos', name: 'Una acción para generar ingresos', cue: 'En mi primera hora de trabajo', minimal: 'Un mensaje a un cliente posible', proof: 'nota' },
    { goal: 'caracter', name: 'Mover el cuerpo 20 minutos', cue: 'Al despertar o al salir del trabajo', minimal: '5 minutos', proof: 'foto' },
  ],
};
