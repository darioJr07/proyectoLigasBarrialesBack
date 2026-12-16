import { BadRequestException } from '@nestjs/common';
import { PartidosService } from './partidos.service';
import { Partido } from './entities/partido.entity';

describe('Resultado: puntos no adjudicados', () => {
  const partido = { id: 9, estado: 'jugado', noPresentacion: 'ninguno' } as Partido;
  const usuario = { role: 'directivo_liga' };
  const crear = () => Object.assign(Object.create(PartidosService.prototype), {
    findOne: jest.fn().mockResolvedValue({ ...partido }),
  }) as PartidosService;

  it('exige un motivo para la resolución', async () => {
    await expect(crear().registrarResultado(9, {
      golesLocal: 4, golesVisitante: 3, puntosAnulados: 'ambos', motivoAnulacionPuntos: '   ',
    }, usuario)).rejects.toThrow(BadRequestException);
  });

  it('impide mezclarla con la sanción que entrega tres puntos al rival', async () => {
    await expect(crear().registrarResultado(9, {
      golesLocal: 4, golesVisitante: 3, sancionado: 'local', puntosAnulados: 'ambos',
      motivoAnulacionPuntos: 'Resolución de la sesión',
    }, usuario)).rejects.toThrow(BadRequestException);
  });

  it('guarda el marcador deportivo y la resolución por separado', async () => {
    const guardar = jest.fn().mockImplementation(async (valor: Partido) => valor);
    const service = Object.assign(crear(), {
      partidosRepository: { manager: { transaction: (fn: any) => fn({ getRepository: () => ({ save: guardar }) }) } },
      sancionesService: { procesarPartidosCumplidos: jest.fn() },
      findOne: jest.fn().mockResolvedValue({ ...partido, equipoLocalId: 10, equipoVisitanteId: 20, campeonatoId: 1 }),
    }) as PartidosService;
    const resultado = await service.registrarResultado(9, {
      golesLocal: 4, golesVisitante: 3, puntosAnulados: 'ambos',
      motivoAnulacionPuntos: '  Resolución de la sesión  ', referenciaResolucionPuntos: '  Acta 12  ',
    }, usuario);
    expect(resultado).toMatchObject({
      golesLocal: 4, golesVisitante: 3, estado: 'jugado', sancionado: 'ninguno',
      puntosAnulados: 'ambos', motivoAnulacionPuntos: 'Resolución de la sesión', referenciaResolucionPuntos: 'Acta 12',
    });
    expect(guardar).toHaveBeenCalledTimes(1);
  });
});
