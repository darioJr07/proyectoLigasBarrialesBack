import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActaAlineacion } from './entities/acta-alineacion.entity';
import { ActaAlineacionHistorial } from './entities/acta-alineacion-historial.entity';
import { ActaInformePartido } from './entities/acta-informe-partido.entity';
import { ActaIncidencia } from './entities/acta-incidencia.entity';
import { ActaPartidoService } from './acta-partido.service';
import { ActaPartidoController } from './acta-partido.controller';
import { Partido } from '../partidos/entities/partido.entity';
import { JugadorCampeonato } from '../jugador-campeonatos/entities/jugador-campeonato.entity';
import { Sancion } from '../sanciones/entities/sancion.entity';
import { Campeonato } from '../campeonatos/entities/campeonato.entity';
import { SancionPartidoExcluido } from '../sanciones/entities/sancion-partido-excluido.entity';
import { VocaliaPartido } from '../partidos/entities/vocalia-partido.entity';
import { JugadorCampeonatosModule } from '../jugador-campeonatos/jugador-campeonatos.module';
import { VocaliaSesion } from '../vocalias/entities/vocalia-en-vivo.entity';

@Module({
  imports: [
    JugadorCampeonatosModule,
    TypeOrmModule.forFeature([
      ActaAlineacion,
      ActaAlineacionHistorial,
      ActaInformePartido,
      ActaIncidencia,
      Partido,
      JugadorCampeonato,
      Sancion,
      Campeonato,
      SancionPartidoExcluido,
      VocaliaPartido,
      VocaliaSesion,
    ]),
  ],
  controllers: [ActaPartidoController],
  providers: [ActaPartidoService],
  exports: [ActaPartidoService],
})
export class ActaPartidoModule {}
