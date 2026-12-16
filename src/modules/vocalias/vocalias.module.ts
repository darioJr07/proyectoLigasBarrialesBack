import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Partido } from '../partidos/entities/partido.entity';
import { Campeonato } from '../campeonatos/entities/campeonato.entity';
import { Usuario } from '../auth/entities/usuario.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { VocaliaPartido } from '../partidos/entities/vocalia-partido.entity';
import { ActaAlineacion } from '../acta-partido/entities/acta-alineacion.entity';
import { ActaPartidoModule } from '../acta-partido/acta-partido.module';
import { PartidosModule } from '../partidos/partidos.module';
import { VocaliaAutorizacion, VocaliaEvento, VocaliaJugador, VocaliaReglaLiga, VocaliaReglamento, VocaliaSesion } from './entities/vocalia-en-vivo.entity';
import { VocaliasController } from './vocalias.controller';
import { VocaliasService } from './vocalias.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([VocaliaReglaLiga, VocaliaReglamento, VocaliaSesion, VocaliaAutorizacion,
      VocaliaJugador, VocaliaEvento, Partido, Campeonato, Usuario, Jugador, VocaliaPartido, ActaAlineacion]),
    ActaPartidoModule, PartidosModule,
  ],
  controllers: [VocaliasController],
  providers: [VocaliasService],
})
export class VocaliasModule {}
