import { TablaPosicionesService } from './tabla-posiciones.service';

describe('Tabla de posiciones: no presentacion', () => {
  const calcular = async (noPresentacion: 'local' | 'visitante' | 'ambos', golesLocal: number, golesVisitante: number) => {
    const partido = {
      id: 1, estado: 'jugado', equipoLocalId: 10, equipoVisitanteId: 20,
      equipoLocal: { nombre: 'Local' }, equipoVisitante: { nombre: 'Visitante' },
      noPresentacion, golesLocal, golesVisitante, sancionado: 'ninguno',
      bonificacionLocal: 0, bonificacionVisitante: 0,
    };
    const partidosQuery: any = { getMany: jest.fn().mockResolvedValue([partido]) };
    for (const metodo of ['leftJoinAndSelect', 'where', 'andWhere']) partidosQuery[metodo] = jest.fn().mockReturnValue(partidosQuery);
    const sancionesQuery: any = { getMany: jest.fn().mockResolvedValue([]) };
    for (const metodo of ['innerJoin', 'where', 'andWhere']) sancionesQuery[metodo] = jest.fn().mockReturnValue(sancionesQuery);
    const service = new TablaPosicionesService(
      { createQueryBuilder: () => partidosQuery } as any,
      { createQueryBuilder: () => sancionesQuery } as any,
      {} as any,
    );
    return service.calcular(1, 1, 'primera_etapa');
  };

  it('otorga tres puntos al equipo presente con marcador 3-0', async () => {
    const tabla = await calcular('local', 0, 3);
    expect(tabla.find(f => f.equipoId === 10)).toMatchObject({ puntos: 0, pp: 1, gf: 0, gc: 3 });
    expect(tabla.find(f => f.equipoId === 20)).toMatchObject({ puntos: 3, pg: 1, gf: 3, gc: 0 });
  });

  it('no otorga puntos ni empates cuando faltan los dos equipos', async () => {
    const tabla = await calcular('ambos', 0, 0);
    expect(tabla).toHaveLength(2);
    expect(tabla.every(f => f.puntos === 0 && f.pe === 0 && f.pp === 1 && f.pj === 1)).toBe(true);
  });
});

describe('Tabla de posiciones: puntos no adjudicados', () => {
  const calcular = async (golesLocal: number, golesVisitante: number, puntosAnulados: 'ninguno' | 'local' | 'visitante' | 'ambos') => {
    const partido = {
      id: 1, estado: 'jugado', equipoLocalId: 10, equipoVisitanteId: 20,
      equipoLocal: { nombre: 'Local' }, equipoVisitante: { nombre: 'Visitante' },
      noPresentacion: 'ninguno', sancionado: 'ninguno', puntosAnulados,
      golesLocal, golesVisitante, bonificacionLocal: 0, bonificacionVisitante: 0,
    };
    const partidosQuery: any = { getMany: jest.fn().mockResolvedValue([partido]) };
    for (const metodo of ['leftJoinAndSelect', 'where', 'andWhere']) partidosQuery[metodo] = jest.fn().mockReturnValue(partidosQuery);
    const sancionesQuery: any = { getMany: jest.fn().mockResolvedValue([]) };
    for (const metodo of ['innerJoin', 'where', 'andWhere']) sancionesQuery[metodo] = jest.fn().mockReturnValue(sancionesQuery);
    const service = new TablaPosicionesService(
      { createQueryBuilder: () => partidosQuery } as any,
      { createQueryBuilder: () => sancionesQuery } as any,
      {} as any,
    );
    return service.calcular(1, 1, 'primera_etapa');
  };

  it('conserva el 4-3 y la victoria, sin puntos para ninguno', async () => {
    const tabla = await calcular(4, 3, 'ambos');
    expect(tabla.find(f => f.equipoId === 10)).toMatchObject({ pj: 1, pg: 1, gf: 4, gc: 3, puntos: 0, tieneSancion: true });
    expect(tabla.find(f => f.equipoId === 20)).toMatchObject({ pj: 1, pp: 1, gf: 3, gc: 4, puntos: 0, tieneSancion: true });
  });

  it('conserva el empate, pero anula el punto de ambos', async () => {
    const tabla = await calcular(1, 1, 'ambos');
    expect(tabla.every(f => f.pj === 1 && f.pe === 1 && f.puntos === 0 && f.gf === 1 && f.gc === 1)).toBe(true);
  });

  it('no entrega al rival los puntos anulados al ganador', async () => {
    const tabla = await calcular(4, 3, 'local');
    expect(tabla.find(f => f.equipoId === 10)).toMatchObject({ pg: 1, puntos: 0 });
    expect(tabla.find(f => f.equipoId === 20)).toMatchObject({ pp: 1, puntos: 0 });
  });

  it('mantiene la puntuación habitual si no hay resolución', async () => {
    const tabla = await calcular(1, 1, 'ninguno');
    expect(tabla.every(f => f.pe === 1 && f.puntos === 1)).toBe(true);
  });
});
