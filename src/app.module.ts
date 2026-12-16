import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseConfig } from './config/database.config';
import { DatabaseSeedService } from './config/database-seed.service';
import { HealthController } from './health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { LigasModule } from './modules/ligas/ligas.module';
import { EquiposModule } from './modules/equipos/equipos.module';
import { JugadoresModule } from './modules/jugadores/jugadores.module';
import { UploadModule } from './modules/upload/upload.module';
import { CampeonatosModule } from './modules/campeonatos/campeonatos.module';
import { CategoriasModule } from './modules/categorias/categorias.module';
import { InscripcionesModule } from './modules/inscripciones/inscripciones.module';
import { JugadorCampeonatosModule } from './modules/jugador-campeonatos/jugador-campeonatos.module';
import { TransferenciasModule } from './modules/transferencias/transferencias.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';
import { PartidosModule } from './modules/partidos/partidos.module';
import { TablaPosicionesModule } from './modules/tabla-posiciones/tabla-posiciones.module';
import { GolesModule } from './modules/goles/goles.module';
import { SancionesModule } from './modules/sanciones/sanciones.module';
import { ActaPartidoModule } from './modules/acta-partido/acta-partido.module';
import { TesoreriaModule } from './modules/tesoreria/tesoreria.module';
import { GarantiasModule } from './modules/garantias/garantias.module';
import { DerramasModule } from './modules/derramas/derramas.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { PublicoModule } from './modules/publico/publico.module';
import { ConfiguracionSistema } from './modules/configuracion/entities/configuracion-sistema.entity';
import { Rol } from './modules/auth/entities/rol.entity';
import { Usuario } from './modules/auth/entities/usuario.entity';
import { ReportesModule } from './modules/reportes/reportes.module';
import { NotificacionesModule } from './modules/notificaciones/notificaciones.module';
import { VocaliasModule } from './modules/vocalias/vocalias.module';

/**
 * Módulo raíz de la aplicación
 * Aplica el principio de Single Responsibility: solo se encarga de la configuración global
 */
@Module({
  imports: [
    // Configuración de variables de entorno
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // Configuración de base de datos con TypeORM
    TypeOrmModule.forRootAsync({
      useClass: DatabaseConfig,
    }),

    // Importar entities necesarias para el seed
    TypeOrmModule.forFeature([Rol, Usuario, ConfiguracionSistema]),

    // Módulos de la aplicación
    AuthModule,
    LigasModule,
    EquiposModule,
    JugadoresModule,
    UploadModule,
    CampeonatosModule,
    CategoriasModule,
    InscripcionesModule,
    JugadorCampeonatosModule,
    TransferenciasModule,
    ConfiguracionModule,
    PartidosModule,
    TablaPosicionesModule,
    GolesModule,
    SancionesModule,
    ActaPartidoModule,
    TesoreriaModule,
    GarantiasModule,
    DerramasModule,
    DashboardModule,
    PublicoModule,
    ReportesModule,
    NotificacionesModule,
    VocaliasModule,
  ],
  controllers: [HealthController],
  providers: [DatabaseSeedService],
})
export class AppModule {}
