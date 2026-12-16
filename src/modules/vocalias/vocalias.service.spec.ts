import { BadRequestException } from '@nestjs/common';
import { VocaliasService } from './vocalias.service';
import { VocaliaEvento, VocaliaJugador, VocaliaSesion } from './entities/vocalia-en-vivo.entity';
import { Partido } from '../partidos/entities/partido.entity';

describe('Vocalias en vivo: no presentacion', () => {
  const usuario = { userId: 7, role: 'directivo_liga', ligaId: 1 };
  const partido = { id: 9, campeonatoId: 8, equipoLocalId: 10, equipoVisitanteId: 20, estado: 'programado' } as Partido;
  const plantilla = [
    ...Array.from({ length: 8 }, (_, i) => ({ jugadorId: i + 1, equipoId: 10, suspendido: false } as VocaliaJugador)),
    ...Array.from({ length: 8 }, (_, i) => ({ jugadorId: i + 101, equipoId: 20, suspendido: false } as VocaliaJugador)),
  ];
  const crear = () => {
    const sesion = { id: 4, estado: 'preparacion', version: 0, minTitulares: 5, maxTitulares: 8 } as VocaliaSesion;
    const actualizarPartido = jest.fn();
    const actualizarSesion = jest.fn();
    const guardarJugadores = jest.fn();
    const guardarEvento = jest.fn();
    const manager = { getRepository: (entity: any) => entity === VocaliaJugador
      ? { find: jest.fn().mockResolvedValue(plantilla.map(j => ({ ...j }))), save: guardarJugadores }
      : entity === Partido ? { update: actualizarPartido }
      : entity === VocaliaSesion ? { update: actualizarSesion }
      : { create: (dato: any) => dato, save: guardarEvento } };
    const service = Object.assign(Object.create(VocaliasService.prototype), {
      partido: jest.fn().mockResolvedValue({ partido, campeonato: { ligaId: 1 } }),
      sesionBloqueada: jest.fn().mockResolvedValue(sesion),
      detalle: jest.fn().mockResolvedValue({ ok: true }),
      dataSource: { transaction: (fn: any) => fn(manager) },
    }) as VocaliasService;
    return { service, actualizarPartido, actualizarSesion, guardarJugadores, guardarEvento };
  };
  const presentes = (local: number, visitante: number) => [
    ...plantilla.filter(j => j.equipoId === 10).slice(0, local).map(j => j.jugadorId),
    ...plantilla.filter(j => j.equipoId === 20).slice(0, visitante).map(j => j.jugadorId),
  ];

  it.each([
    [4, 5, 'local', 0, 3],
    [5, 4, 'visitante', 3, 0],
    [4, 4, 'ambos', 0, 0],
  ])('con %i locales y %i visitantes declara %s: %i-%i', async (local, visitante, ausencia, gl, gv) => {
    const { service, actualizarPartido, actualizarSesion, guardarJugadores, guardarEvento } = crear();
    await expect(service.declararNoPresentacion(9, presentes(local as number, visitante as number), 'Constatado al inicio', 0, usuario)).resolves.toEqual({ ok: true });
    expect(actualizarPartido).toHaveBeenCalledWith(9, expect.objectContaining({ noPresentacion: ausencia, golesLocal: gl, golesVisitante: gv, estado: 'jugado' }));
    expect(actualizarSesion).toHaveBeenCalledWith(4, expect.objectContaining({ estado: 'cerrada' }));
    expect(guardarJugadores).toHaveBeenCalled();
    expect(guardarEvento).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'no_presentacion', creadoPor: 7 }));
  });

  it('rechaza declarar ausencia si ambos cumplen y no modifica el partido', async () => {
    const { service, actualizarPartido } = crear();
    await expect(service.declararNoPresentacion(9, presentes(5, 5), 'Constatado al inicio', 0, usuario)).rejects.toThrow('Ambos equipos cumplen');
    expect(actualizarPartido).not.toHaveBeenCalled();
  });

  it('rechaza jugadores suspendidos o ajenos al encuentro', async () => {
    const { service } = crear();
    await expect(service.declararNoPresentacion(9, [999], 'Constatado al inicio', 0, usuario)).rejects.toThrow('ajenos');
  });

  it('solo permite al directivo declarar la ausencia antes de iniciar', async () => {
    const { service, actualizarPartido } = crear();
    await expect(service.declararNoPresentacion(9, presentes(4, 5), 'Constatado al inicio', 0,
      { userId: 8, role: 'dirigente_equipo', ligaId: 1 })).rejects.toThrow();
    (service as any).sesionBloqueada = jest.fn().mockResolvedValue({
      id: 4, estado: 'primer_tiempo', version: 0, minTitulares: 5, maxTitulares: 8,
    });
    await expect(service.declararNoPresentacion(9, presentes(4, 5), 'Constatado al inicio', 0, usuario)).rejects.toThrow('antes de iniciar');
    expect(actualizarPartido).not.toHaveBeenCalled();
  });
});

describe('Vocalias en vivo: limite de titulares', () => {
  const usuario = { userId: 7, role: 'directivo_liga', ligaId: 1 };
  const partido = { id: 9, campeonatoId: 8, equipoLocalId: 10, equipoVisitanteId: 20 } as Partido;
  const jugadores = (local: number, visitante: number): VocaliaJugador[] => [
    ...Array.from({ length: local }, (_, i) => ({ jugadorId: i + 1, equipoId: 10, titular: true, suspendido: false } as VocaliaJugador)),
    ...Array.from({ length: visitante }, (_, i) => ({ jugadorId: i + 101, equipoId: 20, titular: true, suspendido: false } as VocaliaJugador)),
  ];
  const prepararServicio = (local: number, visitante: number) => {
    const plantilla = jugadores(local, visitante);
    const sesion = { id: 1, partidoId: 9, estado: 'preparacion', operadorId: 7, version: 0, minTitulares: 5, maxTitulares: 8 } as VocaliaSesion;
    const guardar = jest.fn().mockResolvedValue(plantilla);
    const actualizarSesion = jest.fn().mockResolvedValue(undefined);
    const jugadorRepo = { find: jest.fn().mockResolvedValue(plantilla), save: guardar };
    const eventoRepo = { create: jest.fn().mockImplementation(x => x), save: jest.fn() };
    const partidoRepo = { update: jest.fn() };
    const manager = { getRepository: (entity: any) => entity === VocaliaJugador ? jugadorRepo
      : entity === VocaliaSesion ? { update: actualizarSesion }
      : entity === Partido ? partidoRepo : eventoRepo };
    const service = Object.assign(Object.create(VocaliasService.prototype), {
      partido: jest.fn().mockResolvedValue({ partido, campeonato: { ligaId: 1 } }),
      sesionBloqueada: jest.fn().mockResolvedValue(sesion),
      detalle: jest.fn().mockResolvedValue({ ok: true }),
      dataSource: { transaction: (fn: any) => fn(manager) },
    }) as VocaliasService;
    return { service, plantilla, guardar, actualizarSesion, partidoRepo };
  };

  it.each([[4, 5], [5, 4], [9, 5], [5, 9]])('rechaza guardar %i y %i titulares', async (local, visitante) => {
    const { service, plantilla, guardar } = prepararServicio(local, visitante);
    await expect(service.titulares(9, plantilla.map(j => j.jugadorId), 0, usuario)).rejects.toThrow('entre 5 y 8');
    expect(guardar).not.toHaveBeenCalled();
  });

  it.each([[5, 5], [8, 8]])('acepta guardar %i y %i titulares', async (local, visitante) => {
    const { service, plantilla, guardar } = prepararServicio(local, visitante);
    await expect(service.titulares(9, plantilla.map(j => j.jugadorId), 0, usuario)).resolves.toEqual({ ok: true });
    expect(guardar).toHaveBeenCalled();
  });

  it('vuelve a comprobar el rango antes de iniciar el partido', async () => {
    const { service, guardar, partidoRepo } = prepararServicio(4, 8);
    await expect(service.reloj(9, 'iniciar', 0, usuario)).rejects.toThrow('entre 5 y 8');
    expect(guardar).not.toHaveBeenCalled();
    expect(partidoRepo.update).not.toHaveBeenCalled();
  });

  it('permite iniciar con ocho titulares locales y cinco visitantes', async () => {
    const { service, guardar, partidoRepo } = prepararServicio(8, 5);
    await expect(service.reloj(9, 'iniciar', 0, usuario)).resolves.toEqual({ ok: true });
    expect(guardar).toHaveBeenCalled();
    expect(partidoRepo.update).toHaveBeenCalledWith(9, { estado: 'en_juego' });
  });
});

describe('Vocalías en vivo: reglamento por campeonato', () => {
  const usuario = { userId: 7, role: 'directivo_liga', ligaId: 1 };
  const regla = { id: 4, campeonatoId: 8, ligaId: 1, minutosPorTiempo: 35, maxCambios: 6, minTitulares: 5, maxTitulares: 8 };

  it('informa que el reglamento queda fijado al preparar el primer partido', async () => {
    const count = jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    const service = Object.assign(Object.create(VocaliasService.prototype), {
      campeonatos: { findOne: jest.fn().mockResolvedValue({ id: 8, ligaId: 1 }) },
      reglamentos: { findOne: jest.fn().mockResolvedValue(regla) },
      sesiones: { count },
    }) as VocaliasService;
    await expect(service.reglamento(8, usuario)).resolves.toMatchObject({ ...regla, bloqueado: false });
    await expect(service.reglamento(8, usuario)).resolves.toMatchObject({ ...regla, bloqueado: true });
  });

  it('rechaza modificar el campeonato usado sin tocar el predeterminado de liga', async () => {
    const guardarPredeterminado = jest.fn();
    const guardarReglamento = jest.fn();
    const service = Object.assign(Object.create(VocaliasService.prototype), {
      campeonatos: { findOne: jest.fn().mockResolvedValue({ id: 8, ligaId: 1 }) },
      sesiones: { count: jest.fn().mockResolvedValue(1) },
      reglamentos: { save: guardarReglamento },
      reglasLiga: { save: guardarPredeterminado },
    }) as VocaliasService;
    await expect(service.guardarReglamento(8, { minutosPorTiempo: 35, maxCambios: 6, minTitulares: 5, maxTitulares: 8 }, usuario)).rejects.toThrow('no se puede modificar');
    expect(guardarReglamento).not.toHaveBeenCalled();
    expect(guardarPredeterminado).not.toHaveBeenCalled();
  });
});

describe('Vocalías en vivo: sustituciones y participación', () => {
  const service = Object.create(VocaliasService.prototype) as VocaliasService;
  const sesion = { maxCambios: 2 } as VocaliaSesion;
  const jugadores = (): VocaliaJugador[] => [
    { jugadorId: 1, equipoId: 10, titular: true, suspendido: false } as VocaliaJugador,
    { jugadorId: 2, equipoId: 10, titular: false, suspendido: false } as VocaliaJugador,
    { jugadorId: 3, equipoId: 10, titular: false, suspendido: false } as VocaliaJugador,
  ];
  const cambio = (id: number, saliente: number, entrante: number): VocaliaEvento => ({
    id, tipo: 'sustitucion', equipoId: 10, jugadorId: saliente, jugadorEntranteId: entrante, activo: true,
  } as VocaliaEvento);
  const reconstruir = (lista: VocaliaJugador[], eventos: VocaliaEvento[], regla = sesion) =>
    (service as any).reconstruirParticipacion(lista, eventos, regla);

  it('permite una sustitución y marca al saliente como no reingresable', () => {
    const lista = jugadores();
    reconstruir(lista, [cambio(1, 1, 2)]);
    expect(lista[0]).toMatchObject({ enCancha: false, salio: true, participo: true });
    expect(lista[1]).toMatchObject({ enCancha: true, participo: true });
    expect(() => reconstruir(jugadores(), [cambio(1, 1, 2), cambio(2, 2, 1)])).toThrow(BadRequestException);
  });

  it('respeta el máximo de cambios por equipo', () => {
    expect(() => reconstruir(jugadores(), [cambio(1, 1, 2)], { maxCambios: 0 } as VocaliaSesion)).toThrow('límite');
    expect(() => reconstruir(jugadores(), [cambio(1, 1, 2), cambio(2, 2, 3)], { maxCambios: 1 } as VocaliaSesion)).toThrow('límite');
  });

  it('impide que un suplente anote antes de entrar', () => {
    const gol = { id: 1, tipo: 'gol', equipoId: 10, jugadorId: 2, activo: true } as VocaliaEvento;
    expect(() => reconstruir(jugadores(), [gol])).toThrow('en cancha');
  });

  it('retira de cancha a un expulsado y bloquea su reingreso', () => {
    const roja = { id: 1, tipo: 'roja', equipoId: 10, jugadorId: 1, activo: true } as VocaliaEvento;
    const lista = jugadores();
    reconstruir(lista, [roja]);
    expect(lista[0]).toMatchObject({ expulsado: true, enCancha: false, salio: true });
    const paraReingreso = jugadores(); paraReingreso[1].titular = true;
    expect(() => reconstruir(paraReingreso, [roja, cambio(2, 2, 1)])).toThrow(BadRequestException);
  });

  it('solo permite doble amarilla cuando ya existe una primera', () => {
    const primera = { id: 1, tipo: 'amarilla', equipoId: 10, jugadorId: 1, activo: true } as VocaliaEvento;
    const segunda = { id: 2, tipo: 'doble_amarilla', equipoId: 10, jugadorId: 1, activo: true } as VocaliaEvento;
    expect(() => reconstruir(jugadores(), [segunda])).toThrow('amarilla previa');
    const lista = jugadores();
    reconstruir(lista, [primera, segunda]);
    expect(lista[0]).toMatchObject({ expulsado: true, enCancha: false });
  });

  it('reordena una corrección por tiempo de juego antes de validar quién estaba en cancha', () => {
    const cambioTardio = { ...cambio(1, 1, 2), periodo: 1, segundoJuego: 1800 } as VocaliaEvento;
    const golCorregido = { id: 2, tipo: 'gol', equipoId: 10, jugadorId: 1, periodo: 1, segundoJuego: 1200, activo: true } as VocaliaEvento;
    expect(() => reconstruir(jugadores(), [cambioTardio, golCorregido])).not.toThrow();
  });

  it('consolida autogoles, planilla e incidencias solo al cierre directivo', async () => {
    const partido = { id: 9, estado: 'en_juego', equipoLocalId: 10, equipoVisitanteId: 20 } as Partido;
    const sesion = { id: 4, estado: 'revision', version: 2 } as VocaliaSesion;
    const informe = { incidencias: [], informe: null, vocaliaProgramada: null };
    const guardarAlineacion = jest.fn().mockResolvedValue([]);
    const guardarInforme = jest.fn().mockResolvedValue(informe);
    const registrarResultado = jest.fn().mockResolvedValue(partido);
    const actualizarSesion = jest.fn().mockResolvedValue(undefined);
    const manager = { getRepository: (entity: any) => entity === Partido
      ? { findOne: jest.fn().mockResolvedValue(partido) }
      : { update: actualizarSesion } };
    const live = Object.assign(Object.create(VocaliasService.prototype), {
      partido: jest.fn().mockResolvedValue({ partido, campeonato: { ligaId: 1 } }),
      sesionBloqueada: jest.fn().mockResolvedValue(sesion),
      detalle: jest.fn().mockResolvedValue({ ok: true }),
      dataSource: { transaction: (fn: any) => fn(manager) },
      usuarios: { findOne: jest.fn().mockResolvedValue({ id: 8, ligaId: 1, nombre: 'Vocal real', equipoId: 30, rol: { nombre: 'dirigente_equipo' } }) },
      autorizaciones: { findOne: jest.fn().mockResolvedValue({ usuarioId: 8 }) },
      jugadores: { find: jest.fn().mockResolvedValue([
        { jugadorId: 11, equipoId: 10, participo: true, expulsado: false, estadoBase: 'no_jugo', numeroCancha: 1 },
        { jugadorId: 21, equipoId: 20, participo: true, expulsado: false, estadoBase: 'no_jugo', numeroCancha: 2 },
      ]) },
      eventos: { find: jest.fn().mockResolvedValue([
        { id: 1, tipo: 'gol', equipoId: 10, jugadorId: 11, tipoGol: 'normal', segundoJuego: 2100 },
        { id: 2, tipo: 'gol', equipoId: 20, jugadorId: 21, tipoGol: 'autogol', segundoJuego: 2130 },
        { id: 3, tipo: 'amarilla', equipoId: 20, jugadorId: 21, segundoJuego: 3000, detalle: 'Falta' },
      ]) },
      actaService: { guardarAlineacion, obtenerInforme: jest.fn().mockResolvedValue(informe), guardarInforme },
      partidosService: { registrarResultado },
    }) as VocaliasService;
    await live.cerrar(9, 2, 8, { id: 7, role: 'directivo_liga', ligaId: 1 });
    expect(guardarAlineacion).toHaveBeenCalledWith(9, expect.objectContaining({ jugadores: expect.any(Array) }), expect.anything(), true);
    expect(guardarInforme).toHaveBeenCalledWith(9, expect.objectContaining({
      vocalNombre: 'Vocal real', vocalEquipoId: 30,
      incidencias: [expect.objectContaining({ tipoIncidencia: 'tarjeta_amarilla' })],
    }), expect.anything(), true);
    expect(registrarResultado).toHaveBeenCalledWith(9, expect.objectContaining({
      golesLocal: 2, golesVisitante: 0, autoresGoles: expect.arrayContaining([expect.objectContaining({ tipo: 'autogol' })]),
    }), expect.anything(), true);
    expect(actualizarSesion).toHaveBeenCalledWith(4, expect.objectContaining({ estado: 'cerrada', vocalEfectivoId: 8 }));
  });
});
