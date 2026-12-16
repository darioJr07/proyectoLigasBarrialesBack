import { Controller, Get, Param, ParseIntPipe, Query, Request, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ConsultarReporteCampeonatoDto } from './dto/consultar-reporte-campeonato.dto';
import { ConsultarReporteEquipoDto } from './dto/consultar-reporte-equipo.dto';
import { ConsultarReporteJugadorDto } from './dto/consultar-reporte-jugador.dto';
import { ConsultarTendenciasDto } from './dto/consultar-tendencias.dto';
import { ConsultarCampeonatosComparativaDto } from './dto/consultar-campeonatos-comparativa.dto';
import { ReportesService } from './reportes.service';

@Controller('reportes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('master', 'directivo_liga', 'dirigente_equipo')
export class ReportesController {
  constructor(private readonly reportesService: ReportesService) {}

  @Get('campeonato')
  obtenerReporte(@Query() filtros: ConsultarReporteCampeonatoDto, @Request() req: any) {
    return this.reportesService.obtenerReporteCampeonato(filtros, req.user);
  }

  @Get('campeonato-comparativa')
  obtenerReporteComparativa(@Query() filtros: ConsultarReporteCampeonatoDto, @Request() req: any) {
    return this.reportesService.obtenerReporteCampeonatoComparativa(filtros, req.user);
  }

  @Get('campeonatos-opciones')
  obtenerCampeonatosComparativa(@Query() filtros: ConsultarCampeonatosComparativaDto, @Request() req: any) {
    return this.reportesService.obtenerCampeonatosComparativa(filtros.ligaId, req.user);
  }

  @Get('tendencias')
  obtenerTendencias(@Query() filtros: ConsultarTendenciasDto, @Request() req: any) {
    return this.reportesService.obtenerTendencias(filtros, req.user);
  }

  @Get('equipo')
  obtenerReporteEquipo(@Query() filtros: ConsultarReporteEquipoDto, @Request() req: any) {
    return this.reportesService.obtenerReporteEquipo(filtros, req.user);
  }

  @Get('opciones-jugadores')
  obtenerOpcionesJugadores(@Query() filtros: ConsultarReporteEquipoDto, @Request() req: any) {
    return this.reportesService.obtenerOpcionesJugadores(filtros, req.user);
  }

  @Get('jugador')
  obtenerReporteJugador(@Query() filtros: ConsultarReporteJugadorDto, @Request() req: any) {
    return this.reportesService.obtenerReporteJugador(filtros, req.user);
  }

  @Get('jugador/:jugadorId/opciones-historial')
  obtenerOpcionesHistorialJugador(
    @Param('jugadorId', ParseIntPipe) jugadorId: number,
    @Request() req: any,
  ) {
    return this.reportesService.obtenerOpcionesHistorialJugador(jugadorId, req.user);
  }
}
