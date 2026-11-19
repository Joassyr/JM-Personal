'use strict';
/* =========================================================================
 * Plantilla de producción: «Se nos ha dado un niño» (Obra navideña 2026)
 * Transcrita del Guion técnico musical v3. Los textos se conservan tal cual;
 * los campos "recipe" son SUGERENCIAS de Sonora para crear cada sonido y
 * están marcados como tales en la interfaz.
 * ========================================================================= */
const ObraTemplate = (() => {
  const motifs = [
    { code: 'T', name: 'Tinieblas', represents: 'El dominio del reino oscuro tras 400 años de silencio.', character: 'Grave, ceremonial, ritmo marcial lento, modo menor. Un intervalo áspero como firma.', instr: 'Tambores, cuerdas y metales graves, coro masculino, percusión metálica.', transform: 'Orgulloso (I) → inquieto (II–VI) → autoritario y paranoico (IX) → desesperado y roto (XI).', color: '#f43f5e' },
    { code: 'P', name: 'Promesa', represents: 'Las profecías: Isaías, Miqueas, Daniel.', character: 'Melodía simple de 4 a 6 notas, fácil de reconocer. Frágil, abierta.', instr: 'Piano solo, campanas, flauta. Al final: orquesta y coro.', transform: 'Eco lejano y fragmentos incompletos (I–III) → exposición completa en la Anunciación (IV) → crece (V–VIII) → cumplimiento total (XII).', color: '#fbbf24' },
    { code: 'F', name: 'Familia', represents: 'María, José, la humildad de Belén.', character: 'Cálido, íntimo, ritmo de cuna.', instr: 'Guitarra acústica, cuerdas suaves, piano, flauta.', transform: 'Nace en Nazaret (IV) → camino (VII, IX) → cansancio (X) → arrullo final.', color: '#34d399' },
    { code: 'C', name: 'Celestial', represents: 'Gabriel, Miguel y los ángeles.', character: 'Etéreo, brillante, armónicos limpios. Variante de Miguel: firme y tranquilo.', instr: 'Coro femenino o etéreo, arpa, campanas, pads cristalinos; para Miguel, cuerdas amplias y metales cálidos.', transform: 'Destello (III) → anunciación (IV) → destello de Miguel (cierre IV) → sueño (VI) → ejército y batalla (XI) → gloria (XII).', color: '#93c5fd' },
  ];
  const evolution = [
    ['I', 'Seguro, orgulloso.', 'Eco lejano y fragmentos. Nunca completa.', 'No aparece.', 'Primeros destellos (Gabriel en el templo).'],
    ['II', 'Curioso, inquieto.', 'Completa en la Anunciación. Después, fragmentos bajo la intriga.', 'Nace en Nazaret.', 'Anunciación, destello de Miguel y sueño.'],
    ['III', 'Autoritario. Herodes lo deforma.', 'Se acerca (señal de Oriente).', 'El camino.', 'Casi ausente: el cielo calla hasta Belén.'],
    ['IV', 'Acelerado y fragmentado. Se rompe con el llanto.', 'Crece hasta el final.', 'Refugio y arrullo.', 'Miguel, batalla y gloria.'],
  ];
  // [esc, acto, nombre, duración, ambientación, soundtrack, motivos, efectos, notas]
  const scenes = [
    ['I', 'I', 'Cuatrocientos años', '4 min', 'AMB-01 (A: confiada)', 'ST-00 Obertura (opc.) · ST-01 Danza profética · ST-02 Alerta del Vigía', 'T, P (eco)', 'FX-01 a FX-07', 'La danza abre la escena y su cierre conecta con la risa de Satanás.'],
    ['II', 'I', 'El consejo de las sombras', '4 min', 'AMB-01 (B: inquieta)', 'ST-03 Los manuscritos', 'T, P (fragmentos)', 'FX-08, FX-09', 'Misma corte: sin corte brusco desde la Esc. I.'],
    ['III', 'I', 'El sacerdote sin voz', '4–6 min', 'AMB-02 Templo + AMB-01 (corte, luz azul)', 'ST-04 Aparición en el templo · ST-05 La promesa se mueve · TR-01', 'C, T, P (solo fragmentos)', 'FX-10 a FX-12', 'Algo ha comenzado, pero la Promesa no suena completa. Cierra el Acto I.'],
    ['IV', 'II', 'La muchacha de Nazaret', '4–5 min', 'AMB-03 Nazaret + AMB-10 presencia celestial', 'ST-06 Anunciación', 'F (nace), C, P completa', 'FX-13 a FX-17', 'Primera exposición completa de la Promesa. Destello de Miguel al cierre. Los Vigías observan: capa mínima de T.'],
    ['V', 'II', 'Sangre real', '3–4 min', 'AMB-01 (B)', 'ST-03 (variación más tensa)', 'T, P', 'FX-18', 'Sin música nueva.'],
    ['VI', 'II', 'El hombre que soñó', '4–5 min', 'AMB-04 Taller (noche)', 'ST-07 El sueño de José · TR-02', 'F, C', 'FX-19 a FX-24', 'Transiciones por cambio de luz.'],
    ['VII', 'III', 'El decreto de los hombres', 'Por definir', 'AMB-05 Roma + AMB-01 + AMB-04', 'ST-08 Decreto de César · ST-09 El camino', 'T, F', 'FX-25 a FX-27', 'Tres espacios. Danza del viaje: por confirmar.'],
    ['VIII', 'III', 'La señal en Oriente', '3–4 min', 'AMB-06 Observatorio nocturno', 'ST-10 La estrella de Oriente', 'P, C (sutil)', 'FX-28, FX-29', 'Color modal nuevo, distinto al resto.'],
    ['IX', 'III', 'El rey que teme a otro rey', '5–6 min', 'AMB-07 Palacio + AMB-01 (C) + AMB-08 Camino', 'ST-11 El trono de Herodes · ST-09 (reprise) · TR-03', 'T deformado, F, P', 'FX-30 a FX-33', 'Tres espacios. Coro de Tinieblas gritando “Belén” antes del apagón.'],
    ['X', 'IV', 'La última noche', '4 min', 'AMB-09 Belén y refugio', 'ST-12 Sin lugar en la posada', 'F, T', 'FX-34 a FX-37', 'La calidez del refugio permanece mientras la corte se oscurece.'],
    ['XI', 'IV', 'El cerco de las potestades', '4–5 min', 'AMB-01 (C) + AMB-09', 'ST-13 El cerco · ST-14 Miguel · ST-15 La batalla', 'T, C', 'FX-38 a FX-46', 'Termina con choque Miguel–Lucifer, apagón y silencio absoluto. Depende de la coreografía.'],
    ['XII', 'IV', 'Se nos ha dado un niño', '7–9 min', 'AMB-09 + fogata en la colina (pastores)', 'ST-16 El llanto · ST-17 Los pastores · ST-18 Gloria · ST-19 Se nos ha dado un niño · ST-20 Telón', 'P, F, C', 'FX-47 a FX-54 · VOZ-01', 'XI y XII deben quedar encadenadas: el apagón de XI y el llanto de XII no pueden tener pausa ni cortinilla entre ellos.'],
  ].map(([code, act, name, dur, amb, st, motifs, fx, notes]) => ({ code, act, name, dur, amb, st, motifs, fx, notes }));

  // assets: [código, categoría, nombre, escenas, descripción, formato, receta sugerida]
  const A = (code, cat, name, scenes, desc, format = '', recipe = null, motifs = '') => ({ code, cat, name, scenes, desc, format, recipe, motifs, status: 'pendiente', owner: '', bufferId: null, notes: '' });
  const assets = [
    A('MOT-T', 'score', 'Leitmotiv Tinieblas', 'Toda la obra', 'Grave, ceremonial, marcial lento, modo menor, intervalo áspero como firma. Demo de 20–40 s con variantes (eco, fragmento, completo, deformado, fanfarria).', 'Demo 20–40 s', null, 'T'),
    A('MOT-P', 'score', 'Leitmotiv Promesa', 'Toda la obra', 'Melodía simple de 4 a 6 notas, fácil de reconocer. Frágil, abierta. Piano solo, campanas, flauta.', 'Demo 20–40 s', null, 'P'),
    A('MOT-F', 'score', 'Leitmotiv Familia', 'IV en adelante', 'Cálido, íntimo, ritmo de cuna. Guitarra acústica, cuerdas suaves, piano, flauta.', 'Demo 20–40 s', null, 'F'),
    A('MOT-C', 'score', 'Leitmotiv Celestial', 'III en adelante', 'Etéreo, brillante, armónicos limpios. Variante de Miguel: firme y tranquilo.', 'Demo 20–40 s', null, 'C'),

    A('AMB-01', 'amb', 'Corte de tinieblas', 'I, II, III, V, VII–XI', 'Salón de piedra con resonancia, drone grave y fuego lejano. Tres estados: A confiada (solemne, estable) · B inquieta (susurros ininteligibles, pulso) · C asediada (tensión, latidos, distorsión leve).', 'Loop largo sin costura × 3 estados', [{ v: 'A · confiada', gen: 'sala', p: { state: 0, fire: 0.3, dur: 40 } }, { v: 'B · inquieta', gen: 'sala', p: { state: 1, fire: 0.25, dur: 40 } }, { v: 'C · asediada', gen: 'sala', p: { state: 2, fire: 0.2, dur: 40 } }]),
    A('AMB-02', 'amb', 'Templo', 'III', 'Recinto con eco, incienso crepitando, silencio sagrado.', 'Loop', [{ gen: 'templo', p: { eco: 0.8, dur: 30 } }]),
    A('AMB-03', 'amb', 'Casa de Nazaret', 'IV', 'Aire abierto suave, vida doméstica lejana, calidez.', 'Loop', [{ gen: 'interior', p: { life: 0.5, dur: 30 } }]),
    A('AMB-04', 'amb', 'Taller de José', 'VI, VII', 'Interior de madera, silencio. Variante de noche para el sueño.', 'Loop × 2', [{ v: 'Día', gen: 'interior', p: { life: 0.25, dur: 30 } }, { v: 'Noche', gen: 'noche', p: { n: 2, air: 0.15, dur: 30 } }]),
    A('AMB-05', 'amb', 'Roma / Decreto', 'VII', 'Plaza abierta, multitud lejana, eco de patio.', 'Corto', [{ gen: 'multitud', p: { n: 24, agit: 1, dist: 0.6, space: 0.6, dur: 20 } }]),
    A('AMB-06', 'amb', 'Observatorio nocturno', 'VIII', 'Noche estrellada, viento suave, silencio amplio con brillo sutil.', 'Loop', [{ gen: 'noche', p: { n: 3, air: 0.35, dur: 30 } }, { gen: 'viento', p: { int: 0.2, gust: 0.3, tone: 0.3, dur: 30 } }]),
    A('AMB-07', 'amb', 'Palacio de Herodes', 'IX', 'Salón amplio y frío, eco, solemnidad vacía.', 'Loop', [{ gen: 'templo', p: { eco: 1, dur: 30 } }]),
    A('AMB-08', 'amb', 'Camino', 'VII, IX', 'Viento, tierra, desierto abierto.', 'Loop', [{ gen: 'viento', p: { int: 0.5, gust: 0.6, tone: 0.5, dur: 30 } }]),
    A('AMB-09', 'amb', 'Belén y refugio', 'X, XI, XII', 'Noche de pueblo lleno a lo lejos, animales, calidez. Se corta por completo en el silencio absoluto antes del llanto.', 'Loop', [{ gen: 'multitud', p: { n: 18, agit: 0.8, dist: 0.85, space: 0.4, dur: 30 } }, { gen: 'establo', p: { n: 4, dur: 30 } }, { gen: 'noche', p: { n: 3, air: 0.2, dur: 30 } }]),
    A('AMB-10', 'amb', 'Presencia celestial', 'III, IV, VI', 'Pad sutil que acompaña las apariciones. No debe cansar.', 'Loop corto', [{ gen: 'aparicion', p: { dur: 8, bright: 0.25, air: 0.3 } }]),
    A('AMB-11', 'amb', 'Colina de los pastores', 'XII', 'Fogata crepitando, noche abierta, viento suave.', 'Loop', [{ gen: 'fogata', p: { crack: 0.5, roar: 0.4, dur: 30 } }, { gen: 'viento', p: { int: 0.2, gust: 0.3, tone: 0.3, dur: 30 } }]),

    A('ST-00', 'st', 'Obertura (opcional)', 'Antes de I', 'Prepara al público. Solo T solemne y, a lo sumo, 2 o 3 notas de la Promesa que se interrumpen. Ceremonial, crece hacia el arranque de ST-01.', '', null, 'T, P (insinuada)'),
    A('ST-01', 'st', 'Danza profética', 'I', 'Presenta el reino oscuro seguro de sí mismo. Acompaña la danza y cierra con un golpe seco. Ritual de tambores, coro grave, crescendo y golpe final con cola larga.', 'Depende de la coreografía', null, 'T'),
    A('ST-02', 'st', 'Alerta del Vigía', 'I', 'Rompe la calma: algo se mueve en los cielos. Stinger más cama de pulso tenso en loop.', '', null, 'T, C'),
    A('ST-03', 'st', 'Los manuscritos', 'II, V', 'Intriga de Grecia. Busca en las profecías. Misterio bajo, cuerdas graves, fragmentos de la Promesa. En V: variación más tensa.', '', null, 'T, P'),
    A('ST-04', 'st', 'Aparición en el templo', 'III', 'Algo ha comenzado, pero aún no es el Mesías. Pad brillante y arpa, solemne. Solo 2 o 3 notas de la Promesa en el aire, sin completarse.', '', null, 'C, T'),
    A('ST-05', 'st', 'La promesa se mueve', 'III', 'Grecia comprende que algo comenzó. Cierra el Acto I. Fragmentos de la Promesa sobre T que tambalea. Termina en suspenso.', '', null, 'P (fragmentos), T'),
    A('ST-06', 'st', 'Anunciación', 'IV', 'Primera exposición completa de la Promesa. Nace el tema de la Familia. Íntimo y sereno, con piano y campanas. Cierra con 3 a 5 s de la variante firme de Miguel.', '', null, 'P completa, F, C'),
    A('ST-07', 'st', 'El sueño de José', 'VI', 'Duda, luz, decisión. Cuerdas suaves, piano, descenso de pad celestial.', '', null, 'F, C'),
    A('ST-08', 'st', 'Decreto de César', 'VII', 'El poder humano mueve las piezas. Fanfarria romana seca, metal y tambor.', '', null, 'T (versión humana)'),
    A('ST-09', 'st', 'El camino', 'VII, IX', 'Viaje de José y María. Paso constante, cálido, esperanzado. Reprise más cansado en IX.', 'Danza si se confirma', null, 'F, P'),
    A('ST-10', 'st', 'La estrella de Oriente', 'VIII', 'Los sabios descubren la señal. Modal, misterioso, luminoso.', '', null, 'P, C'),
    A('ST-11', 'st', 'El trono de Herodes', 'IX', 'El rey que teme a otro rey. Autoritario y paranoico, disonante.', '', null, 'T deformado'),
    A('ST-12', 'st', 'Sin lugar en la posada', 'X', 'Humildad y cansancio. Melancólico, cálido; la corte lo amenaza desde abajo.', '', null, 'F, T'),
    A('ST-13', 'st', 'El cerco', 'XI', 'Las tinieblas rodean el refugio y empiezan a comprender. Tensión creciente, coro, T agrietado.', '', null, 'T'),
    A('ST-14', 'st', 'Miguel', 'XI', 'Aparece el guardián, calmado y lento. Firme, amplio, tranquilo. Contraste total con T.', '', null, 'C (Miguel)'),
    A('ST-15', 'st', 'La batalla', 'XI', 'Danza de confrontación con clímax claro. Termina en un golpe musical durante el choque Miguel–Lucifer y corte seco. Percusión épica, coro. Sin cola ni reverb.', 'Depende de la coreografía', null, 'T, C'),
    A('ST-16', 'st', 'El llanto', 'XII', 'No hay música. Apagón, silencio absoluto y llanto. La Promesa entra suave solo cuando se levanta la luz.', '', null, 'P'),
    A('ST-17', 'st', 'Los pastores en la colina', 'XII', 'Anuncio a los pastores. Pastoral y sereno, con fogata de fondo (AMB-11).', '', null, 'F, C'),
    A('ST-18', 'st', 'Gloria a Dios en las alturas', 'XII', 'Proclamación del ensamble celestial. Momento épico y luminoso. Coro y orquesta.', '', null, 'C, P'),
    A('ST-19', 'st', 'Se nos ha dado un niño', 'XII', 'Narración de Isaías 9:2, 6. Los motivos se resuelven. Orquesta y coro, gloria controlada. Sin T. La música baja bajo la voz.', '', null, 'P, F, C'),
    A('ST-20', 'st', 'Telón y saludos', 'XII', 'Cierre festivo. Reprise más enérgica de ST-19.', '', null, 'P, C'),
    A('TR-01', 'tr', 'Fin del Acto I', 'III → IV', 'T que se aleja y un destello de Promesa en suspenso.', '8–12 s'),
    A('TR-02', 'tr', 'Fin de la Operación Invisible', 'VI → VII', 'T con tono de Roma que mueve piezas.', '8–12 s'),
    A('TR-03', 'tr', 'Hacia Belén', 'IX → X', 'T tenso que se disuelve en el tema de la Familia.', '10–15 s'),
    A('VOZ-01', 'voz', 'Narración Isaías 9:2, 6', 'XII', 'Texto de Isaías 9:2 y 9:6. El guion indica “Narrador IA”. Voz sintética, por decidir.', '', null),
    A('VOZ-02', 'voz', 'Voces de las tinieblas', 'VII, IX', 'VII: voces del consejo desde la oscuridad. IX: Coro de Tinieblas gritando “Belén” antes del apagón. Micrófonos con efecto en vivo o pista procesada.', 'Actores + proceso'),
  ];
  const banks = [
    ['SFX-01', 'Corte de tinieblas', 'I, II, V, IX, X', 'Impacto grave (BOOM), risers cortos, capa de risas procesadas, golpe de mesa de respaldo, pergaminos y libros, pasos apresurados, ecos.', 'Diseño propio + bibliotecas libres', 'sfx'],
    ['SFX-02', 'Celestial', 'III, IV, VI, VIII, XII', 'Aparición y desaparición, brillos, campanas, viento suave, impacto luminoso.', 'Diseño sintético propio', 'sfx'],
    ['SFX-03', 'Escena humana (foley)', 'III, IV, VI, X, XII', 'Tarea cotidiana, herramientas y madera, puerta y golpes, animales, pasos, fogata.', 'Grabación propia + bibliotecas libres', 'foley'],
    ['SFX-04', 'Roma y camino', 'VII–IX', 'Ambiente de plaza, viento, pasos en tierra.', 'Bibliotecas libres + edición', 'foley'],
    ['SFX-05', 'Batalla', 'XI', 'Espadas, escudos, impactos, rugidos, golpe de choque Miguel–Lucifer.', 'Bibliotecas libres + diseño', 'sfx'],
    ['SFX-06', 'Nacimiento', 'XII', 'Llanto de bebé (único y clave).', 'Por definir', 'voz'],
  ];
  // cues: [código, esc, disparo, efecto, banco, ejecución, ubicación, receta sugerida, acción, asset vinculado]
  const C = (code, scene, trigger, effect, bank, exec, loc, recipe = null, action = 'play', asset = null) => ({ id: code, code, scene, trigger, effect, bank, exec, loc, recipe, action, asset, bufferId: null, levelDb: 0, fadeIn: 0, fadeOut: 0, loop: false, auto: false, stopAmb: false, notes: '', status: 'pendiente', owner: '' });
  const cues = [
    C('FX-01', 'I', 'Cierre de la danza, Satanás ríe', 'Risa de Satanás con reverb de sala', 'VOZ / SFX-01', 'Vivo (mic con efecto)', 'Frente'),
    C('FX-02', 'I', '“Sin Dios”', 'Riser grave y BOOM', 'SFX-01', 'Pista', 'Frente + sub', { lib: ['Riser 4s', 'Impacto Cinemático'] }),
    C('FX-03', 'I', 'Persia: “se ríen”', 'Capa de risas procesadas, muy baja', 'SFX-01', 'Mixto', 'Laterales', { gen: 'risas', p: { dur: 5, n: 5, dark: 0.7 } }),
    C('FX-04', 'I', 'Entra el Vigía', 'Pasos apresurados', 'SFX-01', 'Mixto', 'Lateral de entrada', { gen: 'pasos', p: { steps: 10, rate: 4, surf: 0, away: -0.8 } }),
    C('FX-05', 'I', '“Un mensajero ha sido enviado a Judea”', 'Brillo celestial distante', 'SFX-02', 'Pista', 'Atrás, muy sutil', { gen: 'destello', p: { bright: 0.5, far: 0.8 } }),
    C('FX-06', 'I', 'Grecia sale corriendo', 'Pasos que se alejan', 'SFX-01', 'Mixto', 'Lateral de salida', { gen: 'pasos', p: { steps: 10, rate: 4, surf: 0, away: 0.9 } }),
    C('FX-07', 'I', 'Satanás golpea la mesa', 'Golpe de mesa', 'SFX-01', 'Vivo (respaldo en pista)', 'Frente', { gen: 'taller', p: { tool: 2, n: 1, rate: 1 } }),
    C('FX-08', 'II', 'Grecia pone los manuscritos', 'Pergaminos y libros', 'SFX-01', 'Mixto', 'Frente', { gen: 'pergamino', p: { dur: 3, act: 0.6 } }),
    C('FX-09', 'II', '“Avancen”, salen todos', 'Pasos de salida de la corte', 'SFX-01', 'Mixto', 'Laterales', { gen: 'pasos', p: { steps: 14, rate: 2.5, surf: 0, away: 0.8 } }),
    C('FX-10', 'III', 'Aparece Gabriel', 'Aparición celestial', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'aparicion', p: { dur: 4, bright: 0.5, air: 0.5 } }),
    C('FX-11', 'III', 'Gabriel desaparece', 'Desaparición celestial', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'desaparicion', p: { dur: 3, bright: 0.5 } }),
    C('FX-12', 'III', 'Transición del templo a la corte', 'Barrido de luz y sombra', 'SFX-02 / SFX-01', 'Pista', 'Frente', { gen: 'barrido', p: { dur: 2.5, dir: 1 } }),
    C('FX-13', 'IV', 'María realiza tarea cotidiana', 'Sonidos domésticos (agua, tela)', 'SFX-03', 'Mixto', 'Frente', { gen: 'agua', p: { dur: 6, water: 0.6, cloth: 0.5 } }),
    C('FX-14', 'IV', 'Aparece Gabriel', 'Aparición celestial', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'aparicion', p: { dur: 4, bright: 0.5, air: 0.5 } }),
    C('FX-15', 'IV', 'Gabriel desaparece', 'Desaparición celestial', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'desaparicion', p: { dur: 3, bright: 0.5 } }),
    C('FX-16', 'IV', 'Miguel se ilumina: “El propósito del cielo no será detenido”', 'Destello breve de aparición', 'SFX-02', 'Pista', 'Lateral', { gen: 'destello', p: { bright: 0.7, far: 0.2 } }),
    C('FX-17', 'IV', 'La pantalla transiciona a la corte', 'Barrido de luz y sombra', 'SFX-02 / SFX-01', 'Pista', 'Frente', { gen: 'barrido', p: { dur: 2.5, dir: 1 } }),
    C('FX-18', 'V', 'Los Vigías salen', 'Pasos', 'SFX-01', 'Mixto', 'Laterales', { gen: 'pasos', p: { steps: 10, rate: 2.5, surf: 0, away: 0.7 } }),
    C('FX-19', 'VI', 'José trabaja', 'Herramientas y madera', 'SFX-03', 'Vivo', 'Frente', { gen: 'taller', p: { tool: 0, n: 8, rate: 1.6 } }),
    C('FX-20', 'VI', 'José deja sus herramientas', 'Golpe suave de herramienta sobre madera', 'SFX-03', 'Vivo', 'Frente', { gen: 'taller', p: { tool: 2, n: 1, rate: 1 } }),
    C('FX-21', 'VI', 'José duerme: aparece el mensajero', 'Aparición celestial', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'aparicion', p: { dur: 5, bright: 0.35, air: 0.4 } }),
    C('FX-22', 'VI', 'El mensajero desaparece', 'Desaparición celestial', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'desaparicion', p: { dur: 3.5, bright: 0.35 } }),
    C('FX-23', 'VI', 'José toma sus herramientas', 'Herramientas', 'SFX-03', 'Vivo', 'Frente', { gen: 'taller', p: { tool: 0, n: 3, rate: 1.5 } }),
    C('FX-24', 'VI', 'Oscuridad final', 'Corte hacia TR-02', 'TR-02', 'Pista', 'Frente', null, 'play', 'TR-02'),
    C('FX-25', 'VII', 'Proclama del funcionario', 'Ambiente de plaza con eco', 'SFX-04', 'Pista', 'Atrás y laterales', null, 'play', 'AMB-05'),
    C('FX-26', 'VII', 'Voces del consejo desde la oscuridad', 'VOZ-02 procesada', 'VOZ-02', 'Mixto', 'Atrás y laterales', null, 'play', 'VOZ-02'),
    C('FX-27', 'VII', 'José y María salen', 'Pasos y paso a ST-09', 'SFX-04', 'Mixto', 'Laterales', { gen: 'pasos', p: { steps: 12, rate: 1.8, surf: 1, away: 0.8 } }),
    C('FX-28', 'VIII', 'Los sabios observan la señal', 'Brillo suave de la señal', 'SFX-02', 'Pista', 'Arriba, muy sutil', { gen: 'destello', p: { bright: 0.8, far: 0.6 } }),
    C('FX-29', 'VIII', 'Los tres observan nuevamente el cielo', 'Viento nocturno', 'SFX-04', 'Pista', 'Atrás', { gen: 'viento', p: { int: 0.25, gust: 0.4, tone: 0.3, dur: 15 } }),
    C('FX-30', 'IX', 'Cambio de luz del palacio a la corte', 'Barrido de luz y sombra', 'SFX-01', 'Pista', 'Frente', { gen: 'barrido', p: { dur: 2.5, dir: 1 } }),
    C('FX-31', 'IX', '“Basta… Belén será el lugar”', 'Impacto grave sostenido', 'SFX-01', 'Pista', 'Frente + sub', { lib: ['Impacto Cinemático', 'Sub Drop'] }),
    C('FX-32', 'IX', 'Antes del apagón', 'Coro de Tinieblas gritando “Belén”', 'VOZ-02', 'Vivo (mic con efecto)', 'Atrás y laterales'),
    C('FX-33', 'IX', 'Apagón', 'Corte hacia TR-03', 'TR-03', 'Pista', 'Frente', null, 'play', 'TR-03'),
    C('FX-34', 'X', 'José llama a la puerta', 'Golpes en la puerta', 'SFX-03', 'Vivo', 'Lateral', { gen: 'puerta', p: { n: 3, force: 0.6, urg: 0.3 } }),
    C('FX-35', 'X', 'El hospedador ofrece el refugio', 'Animales del refugio, muy suave', 'SFX-03', 'Pista', 'Atrás', { gen: 'establo', p: { n: 4, dur: 20 } }),
    C('FX-36', 'X', 'María: “el niño está por nacer”; luz a la corte', 'Barrido de luz y sombra', 'SFX-01', 'Pista', 'Frente', { gen: 'barrido', p: { dur: 2.5, dir: 1 } }),
    C('FX-37', 'X', '“¡Vayan!”', 'Movimiento de las tinieblas hacia Belén', 'SFX-01', 'Pista', 'Laterales a frente', { gen: 'susurros', p: { dur: 6, n: 6, space: 0.5 } }),
    C('FX-38', 'XI', 'Desde el refugio se escucha a María', 'Voz de María con dolor', 'VOZ', 'Vivo', 'Fondo del escenario'),
    C('FX-39', 'XI', 'Miguel aparece, calmado y lento', 'Aparición celestial suave', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'aparicion', p: { dur: 6, bright: 0.3, air: 0.4 } }),
    C('FX-40', 'XI', 'Entra Gabriel', 'Aparición celestial breve', 'SFX-02', 'Pista', 'Lateral', { gen: 'aparicion', p: { dur: 2, bright: 0.5, air: 0.3 } }),
    C('FX-41', 'XI', 'Miguel y Gabriel sacan sus espadas', 'Espadas desenvainadas', 'SFX-05', 'Pista', 'Frente', { gen: 'desenvainar', p: { len: 0.8 } }),
    C('FX-42', 'XI', 'Aparecen los ángeles', 'Aparición del ejército celestial', 'SFX-02 + SFX-05', 'Pista', 'Atrás y laterales', { gen: 'impactoluz', p: { size: 0.6 } }),
    C('FX-43', 'XI', '“¡Maten al niño!”', 'Rugidos demoníacos', 'SFX-05', 'Pista', 'Laterales y atrás', { gen: 'rugido', p: { dur: 2.5, size: 0.8 } }),
    C('FX-44', 'XI', 'Inicia la batalla', 'Choques de espadas y escudos, en capas', 'SFX-05', 'Pista', 'Envolvente', { gen: 'espadas', p: { dur: 30, dens: 2.5, shield: 0.4 } }),
    C('FX-45', 'XI', 'Choque Miguel–Lucifer', 'Golpe musical y de impacto, con corte seco', 'SFX-05 + ST-15', 'Pista', 'Frente + sub', { gen: 'choque', p: { size: 1 } }),
    C('FX-46', 'XI', 'Apagón', 'SILENCIO absoluto: mute de todo', '—', 'Pista (cue de corte)', 'Todas', null, 'silence'),
    C('FX-47', 'XII', 'Tras el silencio', 'Llanto de Jesús, solo', 'SFX-06', 'Pista', 'Frente, centro', { gen: 'bebe', p: { dur: 8 } }),
    C('FX-48', 'XII', 'Tras el llanto', 'Grito de Lucifer: “¡NO!”', 'VOZ', 'Vivo (mic)', 'Frente'),
    C('FX-49', 'XII', 'Lucifer sale', 'Retirada de las tinieblas, sutil', 'SFX-01', 'Pista', 'Laterales', { gen: 'retirada', p: { dur: 6 } }),
    C('FX-50', 'XII', 'Se levanta la luz', 'Entrada suave de la Promesa', 'ST-16', 'Pista', 'Frente', null, 'play', 'ST-16'),
    C('FX-51', 'XII', 'Cuadro de los pastores', 'Fogata crepitando', 'AMB-11', 'Pista', 'Atrás', null, 'play', 'AMB-11'),
    C('FX-52', 'XII', 'Aparece el Ángel y el ensamble celestial', 'Impacto luminoso', 'SFX-02', 'Pista', 'Centro, arriba', { gen: 'impactoluz', p: { size: 0.8 } }),
    C('FX-53', 'XII', '“¡Gloria a Dios en las alturas!”', 'Entrada de ST-18', 'ST-18', 'Pista', 'Frente + envolvente', null, 'play', 'ST-18'),
    C('FX-54', 'XII', 'Cierra el telón', 'Paso a ST-20', 'ST-20', 'Pista', 'Frente', null, 'play', 'ST-20'),
  ];
  // Reglas técnicas que el guion define (se conservan textuales)
  cues.find((c) => c.code === 'FX-46').notes = 'Mute de música, ambientes y efectos. Es un cue propio, no un fade.';
  cues.find((c) => c.code === 'FX-47').notes = 'Entra solo, al frente y centrado. Nivel dominante. Nada más suena.';
  cues.find((c) => c.code === 'FX-49').notes = 'Muy sutil y bajo. No debe tapar el llanto.';
  cues.find((c) => c.code === 'FX-45').notes = 'Corte seco de ST-15. Sin cola, sin reverb.';
  cues.find((c) => c.code === 'FX-51').loop = true;
  cues.find((c) => c.code === 'FX-25').loop = true;
  const keyChain = ['FX-45', 'FX-46', 'FX-47', 'FX-48', 'FX-49', 'FX-50'];

  const narration = 'El pueblo que andaba en tinieblas vio gran luz; los que moraban en tierra de sombra de muerte, luz resplandeció sobre ellos.\n\nPorque un niño nos es nacido, hijo nos es dado, y el principado sobre su hombro.\n\nY se llamará su nombre: Admirable, consejero, Dios Fuerte, Padre Eterno, Príncipe de Paz. Jesús.';
  const pending = [
    ['Referencia de la narración', 'Pendiente', 'Corregir en el guion teatral la referencia de Isaías a 9:2, 6.'],
    ['Duraciones por escena', 'Parcial', 'Falta la Esc. VII.'],
    ['Coreografías', 'Pendiente', 'Tiempos de la danza profética (I), danza del viaje (VII, “probablemente”) y batalla (XI).'],
    ['Software de reproducción', 'Pendiente', 'Elegir el programa de cues y cargar FX-01 a FX-54.'],
    ['Operador de sonido', 'Pendiente', 'Definir quién dispara las pistas y si habrá ensayo con él.'],
    ['Narrador', 'Pendiente', 'Voz IA, como indica el guion, o actor.'],
    ['Procesamiento de voces', 'Pendiente', 'Qué efectos se hacen en vivo desde la X32 (Satanás, Gabriel, Coro) y cuáles van en pista.'],
    ['Auditorio y bocinas', 'Pendiente', 'Mapa real de bocinas para confirmar la espacialización.'],
    ['DAW y librerías', 'Pendiente', 'Qué tienes disponible hoy.'],
  ].map(([topic, state, missing]) => ({ topic, state, missing }));

  function create() {
    return JSON.parse(JSON.stringify({
      title: 'Se nos ha dado un niño', subtitle: 'Obra navideña 2026 · Producción musical y sonora',
      concept: 'Toda la obra se cuenta desde la corte de tinieblas, que vive 400 años de silencio como una victoria. La música debe contar su caída: empiezan seguros, ceremoniales y casi felices, y el sonido se va agrietando hasta romperse con el llanto de Jesús.',
      rules: ['Tinieblas = orgullo, no terror.', 'Lo celestial es simple y luminoso. No necesita volumen.', 'La Promesa se guarda: completa solo en la Anunciación; cumplimiento total al final.', 'El primer llanto manda: en el nacimiento no hay música, efectos ni ambiente compitiendo.'],
      motifs, evolution, scenes, assets, banks, cues, keyChain, narration, pending,
    }));
  }
  return { create };
})();

window.ObraTemplate = ObraTemplate;
