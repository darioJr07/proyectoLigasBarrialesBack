import { PublicoService } from './publico.service';
import { Partido } from '../partidos/entities/partido.entity';
import { VocaliaEvento } from '../vocalias/entities/vocalia-en-vivo.entity';

describe('Portal público: proyección de vocalía en vivo', () => {
  const partido = { id: 10, equipoLocalId: 1, equipoVisitanteId: 2, estado: 'en_juego' } as Partido;
  const gol = (equipoId: number, tipoGol: 'normal' | 'autogol' = 'normal', activo = true) =>
    ({ partidoId: 10, equipoId, tipo: 'gol', tipoGol, activo, jugadorId: 7 }) as VocaliaEvento;
  const crear = (eventos: VocaliaEvento[]) => Object.assign(Object.create(PublicoService.prototype), {
    sesionesVocalia: { find: jest.fn().mockResolvedValue([{ partidoId: 10, estado: 'primer_tiempo' }]) },
    eventosVocalia: { find: jest.fn().mockImplementation(() => Promise.resolve(eventos.filter(evento => evento.activo))) },
  }) as PublicoService;

  it('muestra 0-0 al iniciar y excluye eventos anulados', async () => {
    const service = crear([gol(1, 'normal', false)]);
    const marcadores = await (service as any).marcadoresVivos([partido]);
    expect(marcadores.get(10)).toMatchObject({ local: 0, visitante: 0, goles: [] });
  });

  it('asigna el autogol al rival y no proyecta partidos cerrados', async () => {
    const service = crear([gol(1), gol(1, 'autogol')]);
    const marcadores = await (service as any).marcadoresVivos([partido]);
    expect(marcadores.get(10)).toMatchObject({ local: 1, visitante: 1 });
    expect(await (service as any).marcadoresVivos([{ ...partido, estado: 'jugado' }])).toEqual(new Map());
  });

  it('recalcula posiciones solo en la respuesta, sin modificar la tabla oficial', async () => {
    const service = Object.assign(crear([gol(1)]), {
      buscarCategoriaPublica: jest.fn(),
      tablaPosicionesService: { calcular: jest.fn().mockResolvedValue([
        { equipoId: 1, equipoNombre: 'Local', posicion: 1, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0 },
        { equipoId: 2, equipoNombre: 'Visitante', posicion: 2, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0 },
      ]) },
      partidosRepository: { find: jest.fn().mockResolvedValue([partido]) },
      equiposRepository: { find: jest.fn().mockResolvedValue([]) },
    }) as PublicoService;
    const tabla = await service.consultarPosiciones(1, 1, 'PRIMERA ETAPA');
    expect(tabla[0]).toMatchObject({ equipoId: 1, pj: 1, pg: 1, gf: 1, puntos: 3, provisional: true });
    expect(tabla[1]).toMatchObject({ equipoId: 2, pj: 1, pp: 1, gc: 1, puntos: 0, provisional: true });
    const oficiales = await (service as any).tablaPosicionesService.calcular.mock.results[0].value;
    expect(oficiales[0]).toMatchObject({ pj: 0, puntos: 0 });
  });

  it('suma el gol al goleador en vivo, pero no el autogol', async () => {
    const service = Object.assign(crear([gol(1), gol(1, 'autogol')]), {
      buscarCategoriaPublica: jest.fn(),
      golesService: { getGoleadoresPorCategoria: jest.fn().mockResolvedValue([]) },
      partidosRepository: { find: jest.fn().mockResolvedValue([partido]) },
      jugadoresRepository: { find: jest.fn().mockResolvedValue([{ id: 7, nombre: 'Goleador', imagen: null }]) },
      equiposRepository: { find: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Local', imagen: null }]) },
      jugadoresVocalia: { find: jest.fn().mockResolvedValue([{ partidoId: 10, jugadorId: 7, numeroCancha: 9 }]) },
    }) as PublicoService;
    expect(await service.listarGoleadores(1, 1)).toMatchObject([
      { jugadorNombre: 'Goleador', numeroCancha: 9, total: 1, provisional: true },
    ]);
  });
});
