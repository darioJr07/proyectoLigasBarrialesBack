import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { VocaliasService } from './vocalias.service';

class ReglaDto {
  @IsInt() @Min(1) @Max(120) minutosPorTiempo: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) maxCambios: number | null;
  @IsInt() @Min(1) @Max(30) minTitulares: number;
  @IsInt() @Min(1) @Max(30) maxTitulares: number;
}
class VersionDto { @IsInt() @Min(0) version: number; }
class TitularesDto extends VersionDto { @IsArray() @IsInt({ each: true }) titulares: number[]; }
class NoPresentacionDto extends VersionDto {
  @IsArray() @IsInt({ each: true }) presentes: number[];
  @IsString() @MinLength(10) @MaxLength(450) motivo: string;
}
class OperadorDto {
  @IsInt() usuarioId: number;
  @IsIn(['equipo_vocal', 'reemplazo']) tipo: 'equipo_vocal' | 'reemplazo';
  @IsOptional() @IsString() @MaxLength(500) motivo?: string;
}
class EventoDto extends VersionDto {
  @IsIn(['gol', 'amarilla', 'doble_amarilla', 'roja', 'sustitucion', 'incidencia']) tipo: 'gol' | 'amarilla' | 'doble_amarilla' | 'roja' | 'sustitucion' | 'incidencia';
  @IsInt() equipoId: number;
  @IsOptional() @IsInt() jugadorId?: number;
  @IsOptional() @IsInt() jugadorEntranteId?: number;
  @IsOptional() @IsIn(['normal', 'penal', 'autogol']) tipoGol?: 'normal' | 'penal' | 'autogol';
  @IsOptional() @IsString() @MaxLength(450) detalle?: string;
  @IsOptional() @IsUUID() solicitudId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(14400) segundoJuego?: number;
  @IsOptional() @IsInt() @IsIn([1, 2]) periodo?: number;
  @IsOptional() @IsString() @MaxLength(500) motivoCorreccion?: string;
}
class AnularDto extends VersionDto { @IsString() @MinLength(5) @MaxLength(500) motivo: string; }
class AjustarDto extends AnularDto { @IsInt() @Min(0) @Max(14400) segundos: number; }
class CerrarDto extends VersionDto { @IsInt() vocalEfectivoUsuarioId: number; }

@Controller('vocalias')
@UseGuards(JwtAuthGuard)
export class VocaliasController {
  constructor(private readonly service: VocaliasService) {}

  @Get('regla-liga/:ligaId') reglaLiga(@Param('ligaId', ParseIntPipe) id: number, @Request() req: any) { return this.service.reglaLiga(id, req.user); }
  @Patch('regla-liga/:ligaId') guardarReglaLiga(@Param('ligaId', ParseIntPipe) id: number, @Body() dto: ReglaDto, @Request() req: any) { return this.service.guardarReglaLiga(id, dto, req.user); }
  @Get('reglamento/:campeonatoId') reglamento(@Param('campeonatoId', ParseIntPipe) id: number, @Request() req: any) { return this.service.reglamento(id, req.user); }
  @Patch('reglamento/:campeonatoId') guardarReglamento(@Param('campeonatoId', ParseIntPipe) id: number, @Body() dto: ReglaDto, @Request() req: any) { return this.service.guardarReglamento(id, dto, req.user); }
  @Get() listar(@Request() req: any) { return this.service.listar(req.user); }

  @Get(':partidoId') detalle(@Param('partidoId', ParseIntPipe) id: number, @Request() req: any) { return this.service.detalle(id, req.user); }
  @Post(':partidoId/preparar') preparar(@Param('partidoId', ParseIntPipe) id: number, @Request() req: any) { return this.service.preparar(id, req.user); }
  @Get(':partidoId/usuarios') usuarios(@Param('partidoId', ParseIntPipe) id: number, @Request() req: any) { return this.service.usuariosElegibles(id, req.user); }
  @Post(':partidoId/operador') operador(@Param('partidoId', ParseIntPipe) id: number, @Body() dto: OperadorDto, @Request() req: any) { return this.service.asignarOperador(id, dto.usuarioId, dto.tipo, dto.motivo ?? '', req.user); }
  @Post(':partidoId/tomar-control') tomarControl(@Param('partidoId', ParseIntPipe) id: number, @Request() req: any) { return this.service.tomarControl(id, req.user); }
  @Post(':partidoId/operador/:usuarioId/revocar') revocar(@Param('partidoId', ParseIntPipe) id: number, @Param('usuarioId', ParseIntPipe) usuarioId: number, @Request() req: any) { return this.service.revocar(id, usuarioId, req.user); }
  @Patch(':partidoId/titulares') titulares(@Param('partidoId', ParseIntPipe) id: number, @Body() dto: TitularesDto, @Request() req: any) { return this.service.titulares(id, dto.titulares, dto.version, req.user); }
  @Post(':partidoId/no-presentacion') noPresentacion(@Param('partidoId', ParseIntPipe) id: number, @Body() dto: NoPresentacionDto, @Request() req: any) {
    return this.service.declararNoPresentacion(id, dto.presentes, dto.motivo, dto.version, req.user);
  }
  @Post(':partidoId/reloj/:accion') reloj(@Param('partidoId', ParseIntPipe) id: number, @Param('accion') accion: string, @Body() dto: VersionDto, @Request() req: any) {
    if (!['iniciar','descanso','segundo_tiempo','final'].includes(accion)) throw new BadRequestException('Acción de reloj no reconocida.');
    return this.service.reloj(id, accion as 'iniciar' | 'descanso' | 'segundo_tiempo' | 'final', dto.version, req.user);
  }
  @Patch(':partidoId/reloj') ajustar(@Param('partidoId', ParseIntPipe) id: number, @Body() dto: AjustarDto, @Request() req: any) { return this.service.ajustarReloj(id, dto.segundos, dto.motivo, dto.version, req.user); }
  @Post(':partidoId/eventos') evento(@Param('partidoId', ParseIntPipe) id: number, @Body() dto: EventoDto, @Request() req: any) { return this.service.registrarEvento(id, dto, req.user); }
  @Post(':partidoId/eventos/:eventoId/anular') anular(@Param('partidoId', ParseIntPipe) id: number, @Param('eventoId', ParseIntPipe) eventoId: number, @Body() dto: AnularDto, @Request() req: any) { return this.service.anularEvento(id, eventoId, dto.motivo, dto.version, req.user); }
  @Post(':partidoId/cerrar') cerrar(@Param('partidoId', ParseIntPipe) id: number, @Body() dto: CerrarDto, @Request() req: any) { return this.service.cerrar(id, dto.version, dto.vocalEfectivoUsuarioId, req.user); }
}
