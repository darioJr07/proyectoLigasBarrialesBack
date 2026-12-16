import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Partido } from '../partidos/entities/partido.entity';
import { Campeonato } from '../campeonatos/entities/campeonato.entity';
import { Usuario } from '../auth/entities/usuario.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { VocaliaPartido } from '../partidos/entities/vocalia-partido.entity';
import { ActaAlineacion } from '../acta-partido/entities/acta-alineacion.entity';
import { ActaPartidoService } from '../acta-partido/acta-partido.service';
import { PartidosService } from '../partidos/partidos.service';
import {
  VocaliaAutorizacion, VocaliaEvento, VocaliaJugador, VocaliaReglaLiga,
  VocaliaReglamento, VocaliaSesion, TipoEventoVocalia,
} from './entities/vocalia-en-vivo.entity';

type ReglaInput = { minutosPorTiempo: number; maxCambios: number | null; minTitulares: number; maxTitulares: number };
type NuevoEvento = {
  tipo: 'gol' | 'amarilla' | 'doble_amarilla' | 'roja' | 'sustitucion' | 'incidencia';
  equipoId: number; jugadorId?: number; jugadorEntranteId?: number;
  tipoGol?: 'normal' | 'penal' | 'autogol'; detalle?: string; solicitudId?: string; version: number;
  segundoJuego?: number; periodo?: number; motivoCorreccion?: string;
};

@Injectable()
export class VocaliasService {
  constructor(
    @InjectRepository(VocaliaReglaLiga) private readonly reglasLiga: Repository<VocaliaReglaLiga>,
    @InjectRepository(VocaliaReglamento) private readonly reglamentos: Repository<VocaliaReglamento>,
    @InjectRepository(VocaliaSesion) private readonly sesiones: Repository<VocaliaSesion>,
    @InjectRepository(VocaliaAutorizacion) private readonly autorizaciones: Repository<VocaliaAutorizacion>,
    @InjectRepository(VocaliaJugador) private readonly jugadores: Repository<VocaliaJugador>,
    @InjectRepository(VocaliaEvento) private readonly eventos: Repository<VocaliaEvento>,
    @InjectRepository(Partido) private readonly partidos: Repository<Partido>,
    @InjectRepository(Campeonato) private readonly campeonatos: Repository<Campeonato>,
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    @InjectRepository(Jugador) private readonly jugadoresMaestros: Repository<Jugador>,
    @InjectRepository(VocaliaPartido) private readonly vocaliasProgramadas: Repository<VocaliaPartido>,
    @InjectRepository(ActaAlineacion) private readonly alineaciones: Repository<ActaAlineacion>,
    private readonly dataSource: DataSource,
    private readonly actaService: ActaPartidoService,
    private readonly partidosService: PartidosService,
  ) {}

  private userId(usuario: any): number { return Number(usuario.userId ?? usuario.id); }
  private esDirectivo(usuario: any): boolean { return ['master', 'directivo_liga'].includes(usuario.role); }
  private exigirLiga(ligaId: number, usuario: any): void {
    if (usuario.role !== 'master' && Number(usuario.ligaId) !== ligaId) {
      throw new ForbiddenException('No tienes acceso a esta liga.');
    }
  }
  private exigirDirectivo(ligaId: number, usuario: any): void {
    this.exigirLiga(ligaId, usuario);
    if (!this.esDirectivo(usuario)) throw new ForbiddenException('Solo un directivo puede realizar esta operación.');
  }
  private async partido(partidoId: number, usuario: any): Promise<{ partido: Partido; campeonato: Campeonato }> {
    const partido = await this.partidos.findOne({ where: { id: partidoId, activo: true } });
    if (!partido) throw new NotFoundException('Partido no encontrado.');
    const campeonato = await this.campeonatos.findOne({ where: { id: partido.campeonatoId } });
    if (!campeonato) throw new NotFoundException('Campeonato no encontrado.');
    this.exigirLiga(campeonato.ligaId, usuario);
    return { partido, campeonato };
  }
  private validarRegla(regla: ReglaInput): void {
    if (!Number.isInteger(regla.minTitulares) || !Number.isInteger(regla.maxTitulares)
      || regla.minTitulares < 1 || regla.maxTitulares > 30 || regla.minTitulares > regla.maxTitulares) {
      throw new BadRequestException('El rango de titulares debe estar entre 1 y 30 jugadores, con un minimo no mayor al maximo.');
    }
    if (!Number.isInteger(regla.minutosPorTiempo) || regla.minutosPorTiempo < 1 || regla.minutosPorTiempo > 120) {
      throw new BadRequestException('La duración por tiempo debe estar entre 1 y 120 minutos.');
    }
    if (regla.maxCambios !== null && (!Number.isInteger(regla.maxCambios) || regla.maxCambios < 0 || regla.maxCambios > 100)) {
      throw new BadRequestException('El máximo de cambios debe estar entre 0 y 100, o ser ilimitado.');
    }
  }

  async reglaLiga(ligaId: number, usuario: any) {
    this.exigirLiga(ligaId, usuario);
    return this.reglasLiga.findOne({ where: { ligaId } });
  }
  async listar(usuario: any) {
    const ligaId = Number(usuario.ligaId);
    if (usuario.role !== 'master' && !ligaId) throw new ForbiddenException('Tu usuario no tiene una liga asignada.');
    const permisos = this.esDirectivo(usuario) ? null : await this.autorizaciones.find({ where: { usuarioId: this.userId(usuario), activo: true } });
    const sesiones = permisos
      ? (permisos.length ? await this.sesiones.find({ where: { partidoId: In(permisos.map(p => p.partidoId)), ligaId }, order: { id: 'DESC' } }) : [])
      : await this.sesiones.find({ where: usuario.role === 'master' ? {} : { ligaId }, order: { id: 'DESC' }, take: 150 });
    const visibles = sesiones;
    const partidos = visibles.length ? await this.partidos.find({ where: { id: In(visibles.map(s => s.partidoId)) } }) : [];
    return visibles.map(s => ({ sesion: s, partido: partidos.find(p => p.id === s.partidoId) ?? null }));
  }
  async guardarReglaLiga(ligaId: number, regla: ReglaInput, usuario: any) {
    this.exigirDirectivo(ligaId, usuario);
    this.validarRegla(regla);
    const actual = await this.reglasLiga.findOne({ where: { ligaId } });
    return this.reglasLiga.save(this.reglasLiga.create({ ...actual, ligaId, ...regla }));
  }
  async reglamento(campeonatoId: number, usuario: any) {
    const campeonato = await this.campeonatos.findOne({ where: { id: campeonatoId } });
    if (!campeonato) throw new NotFoundException('Campeonato no encontrado.');
    this.exigirLiga(campeonato.ligaId, usuario);
    const [regla, sesiones] = await Promise.all([
      this.reglamentos.findOne({ where: { campeonatoId } }),
      this.sesiones.count({ where: { campeonatoId } }),
    ]);
    return regla ? { ...regla, bloqueado: sesiones > 0 } : null;
  }
  async guardarReglamento(campeonatoId: number, regla: ReglaInput, usuario: any) {
    const campeonato = await this.campeonatos.findOne({ where: { id: campeonatoId } });
    if (!campeonato) throw new NotFoundException('Campeonato no encontrado.');
    this.exigirDirectivo(campeonato.ligaId, usuario);
    this.validarRegla(regla);
    const sesiones = await this.sesiones.count({ where: { campeonatoId } });
    if (sesiones) throw new BadRequestException('El reglamento ya se aplicó a partidos; no se puede modificar para este campeonato.');
    const actual = await this.reglamentos.findOne({ where: { campeonatoId } });
    return this.reglamentos.save(this.reglamentos.create({
      ...actual, campeonatoId, ligaId: campeonato.ligaId, ...regla, configuradoPor: this.userId(usuario),
    }));
  }

  private async exigirAcceso(partidoId: number, ligaId: number, usuario: any): Promise<void> {
    this.exigirLiga(ligaId, usuario);
    if (this.esDirectivo(usuario)) return;
    const permiso = await this.autorizaciones.findOne({ where: { partidoId, usuarioId: this.userId(usuario), activo: true } });
    if (!permiso) throw new ForbiddenException('No estás autorizado para operar esta vocalía.');
  }
  private exigirControl(sesion: VocaliaSesion, usuario: any): void {
    if (sesion.operadorId !== this.userId(usuario)) {
      throw new ConflictException('Otro usuario tiene el control de este partido. Pide al directivo que te lo asigne.');
    }
  }
  private validarVersion(sesion: VocaliaSesion, version: number): void {
    if (sesion.version !== version) throw new ConflictException('El partido cambió en otra pantalla. Actualiza antes de continuar.');
  }
  private segundoActual(sesion: VocaliaSesion, ahora = new Date()): number {
    return sesion.segundosAcumulados + (sesion.relojIniciadoEn
      ? Math.max(0, Math.floor((ahora.getTime() - new Date(sesion.relojIniciadoEn).getTime()) / 1000)) : 0);
  }
  private async sesionBloqueada(manager: DataSource['manager'], partidoId: number): Promise<VocaliaSesion> {
    const sesion = await manager.getRepository(VocaliaSesion).createQueryBuilder('s')
      .setLock('pessimistic_write').where('s.partidoId = :partidoId', { partidoId }).getOne();
    if (!sesion) throw new NotFoundException('Prepara la vocalía antes de continuar.');
    return sesion;
  }

  async detalle(partidoId: number, usuario: any) {
    const { partido, campeonato } = await this.partido(partidoId, usuario);
    await this.exigirAcceso(partidoId, campeonato.ligaId, usuario);
    const sesion = await this.sesiones.findOne({ where: { partidoId } });
    const [vocaliaProgramada, jugadores, eventos, autorizaciones] = await Promise.all([
      this.vocaliasProgramadas.findOne({ where: { partidoId, estado: 'confirmada' } }),
      this.jugadores.find({ where: { partidoId }, order: { equipoId: 'ASC', numeroCancha: 'ASC' } }),
      this.eventos.find({ where: { partidoId }, order: { id: 'ASC' } }),
      this.esDirectivo(usuario) ? this.autorizaciones.find({ where: { partidoId } }) : Promise.resolve([]),
    ]);
    const jugadoresMaestros = jugadores.length ? await this.jugadoresMaestros.find({ where: { id: In(jugadores.map(j => j.jugadorId)) }, select: ['id', 'nombre'] }) : [];
    const autoresIds = [...new Set(eventos.map(e => e.creadoPor))];
    const autores = autoresIds.length ? await this.usuarios.find({ where: { id: In(autoresIds) }, select: ['id', 'nombre'] }) : [];
    const nombresAutores = new Map(autores.map(u => [u.id, u.nombre]));
    const nombres = new Map(jugadoresMaestros.map(j => [j.id, j.nombre]));
    const goles = eventos.filter(e => e.activo && e.tipo === 'gol');
    const marcador = { local: 0, visitante: 0 };
    for (const gol of goles) {
      const beneficiario = gol.tipoGol === 'autogol'
        ? (gol.equipoId === partido.equipoLocalId ? partido.equipoVisitanteId : partido.equipoLocalId)
        : gol.equipoId;
      if (beneficiario === partido.equipoLocalId) marcador.local++;
      else if (beneficiario === partido.equipoVisitanteId) marcador.visitante++;
    }
    if (sesion?.estado === 'cerrada' && partido.golesLocal !== null && partido.golesVisitante !== null) {
      marcador.local = partido.golesLocal;
      marcador.visitante = partido.golesVisitante;
    }
    return {
      partido, campeonato, sesion, vocaliaProgramada, autorizaciones, marcador,
      segundoActual: sesion ? this.segundoActual(sesion) : 0,
      jugadores: jugadores.map(j => ({ ...j, nombre: nombres.get(j.jugadorId) ?? `Jugador #${j.jugadorId}` })),
      eventos: eventos.map(e => ({ ...e, creadoPorNombre: nombresAutores.get(e.creadoPor) ?? `Usuario #${e.creadoPor}` })),
      puedeAdministrar: this.esDirectivo(usuario),
      tieneControl: sesion?.operadorId === this.userId(usuario),
    };
  }

  async preparar(partidoId: number, usuario: any) {
    const { partido, campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    if (partido.estado !== 'programado') throw new BadRequestException('Solo se puede preparar un partido programado.');
    if (await this.sesiones.findOne({ where: { partidoId } })) return this.detalle(partidoId, usuario);
    const reglamento = await this.reglamentos.findOne({ where: { campeonatoId: partido.campeonatoId } });
    if (!reglamento) throw new BadRequestException('Configura primero el reglamento de vocalía de este campeonato.');
    const disponibles = await this.actaService.obtenerJugadoresDisponibles(partidoId, usuario);
    const todos = [...disponibles.jugadoresLocal, ...disponibles.jugadoresVisitante];
    if (!todos.length) throw new BadRequestException('No hay jugadores habilitados para preparar la vocalía.');
    const alineacion = await this.alineaciones.find({ where: { partidoId, activo: true } });
    const anteriores = new Map(alineacion.map(a => [a.jugadorId, a]));
    await this.dataSource.transaction(async manager => {
      await manager.getRepository(VocaliaSesion).save(manager.getRepository(VocaliaSesion).create({
        partidoId, campeonatoId: partido.campeonatoId, ligaId: campeonato.ligaId,
        minutosPorTiempo: reglamento.minutosPorTiempo, maxCambios: reglamento.maxCambios,
        minTitulares: reglamento.minTitulares, maxTitulares: reglamento.maxTitulares,
        estado: 'preparacion', segundosAcumulados: 0, relojIniciadoEn: null,
        operadorId: this.userId(usuario), version: 0,
      }));
      await manager.getRepository(VocaliaJugador).save(todos.map(j => manager.getRepository(VocaliaJugador).create({
        partidoId, equipoId: j.equipoId, jugadorId: j.jugadorId, numeroCancha: j.numeroCancha,
        titular: false, enCancha: false, participo: false, salio: false, expulsado: false,
        suspendido: j.estadoSugerido === 'suspendido',
        estadoBase: ['suspendido', 'ausente', 'lesionado'].includes(anteriores.get(j.jugadorId)?.estado ?? '')
          ? anteriores.get(j.jugadorId)!.estado : (j.estadoSugerido === 'suspendido' ? 'suspendido' : 'no_jugo'),
      })));
    });
    return this.detalle(partidoId, usuario);
  }

  async usuariosElegibles(partidoId: number, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    const usuarios = await this.usuarios.find({ where: { ligaId: campeonato.ligaId, activo: true } });
    return usuarios.map(u => ({ id: u.id, nombre: u.nombre, email: u.email, equipoId: u.equipoId ?? null, rol: u.rol?.nombre }));
  }
  async asignarOperador(partidoId: number, usuarioId: number, tipo: 'equipo_vocal' | 'reemplazo', motivo: string, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    const destino = await this.usuarios.findOne({ where: { id: usuarioId, activo: true } });
    if (!destino || Number(destino.ligaId) !== campeonato.ligaId) throw new BadRequestException('Selecciona un usuario activo de la misma liga.');
    const programada = await this.vocaliasProgramadas.findOne({ where: { partidoId, estado: 'confirmada' } });
    if (tipo === 'equipo_vocal' && (!programada?.equipoVocalId || Number(destino.equipoId) !== programada.equipoVocalId)) {
      throw new BadRequestException('Ese usuario no pertenece al equipo vocal confirmado.');
    }
    if (tipo === 'reemplazo' && motivo?.trim().length < 5) throw new BadRequestException('Explica el reemplazo con al menos 5 caracteres.');
    const actual = await this.autorizaciones.findOne({ where: { partidoId, usuarioId } });
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      if (sesion.estado === 'cerrada') throw new BadRequestException('La vocalía ya está cerrada.');
      await manager.getRepository(VocaliaAutorizacion).save(manager.getRepository(VocaliaAutorizacion).create({
        ...actual, partidoId, usuarioId, tipo, motivo: motivo?.trim() || null,
        activo: true, autorizadoPor: this.userId(usuario),
      }));
      await manager.getRepository(VocaliaSesion).update(sesion.id, { operadorId: usuarioId, version: sesion.version + 1 });
      await manager.getRepository(VocaliaEvento).save(manager.getRepository(VocaliaEvento).create({
        partidoId, tipo: 'cambio_operador', equipoId: null, jugadorId: null, jugadorEntranteId: null,
        tipoGol: null, segundoJuego: this.segundoActual(sesion), periodo: sesion.estado === 'primer_tiempo' ? 1 : sesion.estado === 'segundo_tiempo' ? 2 : null,
        detalle: motivo?.trim() || `Operador: ${destino.nombre}`,
        creadoPor: this.userId(usuario), activo: true, solicitudId: null,
      }));
    });
    return this.detalle(partidoId, usuario);
  }
  async tomarControl(partidoId: number, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      if (sesion.estado === 'cerrada') throw new BadRequestException('No hay vocalía abierta para tomar control.');
      await manager.getRepository(VocaliaSesion).update(sesion.id, { operadorId: this.userId(usuario), version: sesion.version + 1 });
      await manager.getRepository(VocaliaEvento).save(manager.getRepository(VocaliaEvento).create({ partidoId, tipo: 'cambio_operador', equipoId: null, jugadorId: null,
        jugadorEntranteId: null, tipoGol: null, segundoJuego: this.segundoActual(sesion), periodo: sesion.estado === 'primer_tiempo' ? 1 : sesion.estado === 'segundo_tiempo' ? 2 : null,
        detalle: 'El directivo tomó el control.', creadoPor: this.userId(usuario), activo: true, solicitudId: null }));
    });
    return this.detalle(partidoId, usuario);
  }
  async revocar(partidoId: number, usuarioId: number, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      if (sesion.estado === 'cerrada') throw new BadRequestException('La vocalía ya está cerrada.');
      await manager.getRepository(VocaliaAutorizacion).update({ partidoId, usuarioId }, { activo: false });
      if (sesion.operadorId === usuarioId) {
        await manager.getRepository(VocaliaSesion).update(sesion.id, { operadorId: this.userId(usuario), version: sesion.version + 1 });
        await manager.getRepository(VocaliaEvento).save(manager.getRepository(VocaliaEvento).create({
          partidoId, tipo: 'cambio_operador', equipoId: null, jugadorId: null, jugadorEntranteId: null,
          tipoGol: null, segundoJuego: this.segundoActual(sesion), periodo: sesion.estado === 'primer_tiempo' ? 1 : sesion.estado === 'segundo_tiempo' ? 2 : null,
          detalle: `Acceso del usuario #${usuarioId} revocado; el directivo tomó el control.`,
          creadoPor: this.userId(usuario), activo: true, solicitudId: null,
        }));
      }
    });
    return this.detalle(partidoId, usuario);
  }

  private validarCantidadTitulares(jugadores: VocaliaJugador[], seleccion: Set<number>, partido: Partido, sesion: VocaliaSesion): void {
    for (const [equipoId, lado] of [[partido.equipoLocalId, 'local'], [partido.equipoVisitanteId, 'visitante']] as const) {
      const cantidad = jugadores.filter(j => j.equipoId === equipoId && seleccion.has(j.jugadorId)).length;
      if (cantidad < sesion.minTitulares || cantidad > sesion.maxTitulares) {
        throw new BadRequestException(`El equipo ${lado} debe tener entre ${sesion.minTitulares} y ${sesion.maxTitulares} titulares; tiene ${cantidad}.`);
      }
    }
  }

  async titulares(partidoId: number, ids: number[], version: number, usuario: any) {
    const { partido, campeonato } = await this.partido(partidoId, usuario);
    await this.exigirAcceso(partidoId, campeonato.ligaId, usuario);
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      this.exigirControl(sesion, usuario); this.validarVersion(sesion, version);
      if (sesion.estado !== 'preparacion') throw new BadRequestException('La selección de titulares se cierra al iniciar el partido.');
      const jugadores = await manager.getRepository(VocaliaJugador).find({ where: { partidoId } });
      const seleccion = new Set(ids);
      if (seleccion.size !== ids.length || ids.some(id => !jugadores.some(j => j.jugadorId === id && !j.suspendido))) {
        throw new BadRequestException('Hay titulares repetidos, suspendidos o ajenos al partido.');
      }
      this.validarCantidadTitulares(jugadores, seleccion, partido, sesion);
      for (const jugador of jugadores) jugador.titular = seleccion.has(jugador.jugadorId);
      await manager.getRepository(VocaliaJugador).save(jugadores);
      await manager.getRepository(VocaliaSesion).update(sesion.id, { version: sesion.version + 1 });
    });
    return this.detalle(partidoId, usuario);
  }

  async declararNoPresentacion(partidoId: number, presentes: number[], motivo: string, version: number, usuario: any) {
    const { partido, campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    if (motivo.trim().length < 10) throw new BadRequestException('Describe la constatacion de la no presentacion en al menos 10 caracteres.');
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      this.validarVersion(sesion, version);
      if (sesion.estado !== 'preparacion' || partido.estado !== 'programado') {
        throw new BadRequestException('La no presentacion solo puede declararse antes de iniciar el partido.');
      }
      const repoJugadores = manager.getRepository(VocaliaJugador);
      const jugadores = await repoJugadores.find({ where: { partidoId } });
      const seleccion = new Set(presentes);
      if (seleccion.size !== presentes.length || presentes.some(id => !jugadores.some(j => j.jugadorId === id && !j.suspendido))) {
        throw new BadRequestException('Hay jugadores presentes repetidos, suspendidos o ajenos al partido.');
      }
      const local = jugadores.filter(j => j.equipoId === partido.equipoLocalId && seleccion.has(j.jugadorId)).length;
      const visitante = jugadores.filter(j => j.equipoId === partido.equipoVisitanteId && seleccion.has(j.jugadorId)).length;
      const faltaLocal = local < sesion.minTitulares;
      const faltaVisitante = visitante < sesion.minTitulares;
      if (!faltaLocal && !faltaVisitante) {
        throw new BadRequestException('Ambos equipos cumplen el minimo de jugadores; no corresponde declarar no presentacion.');
      }
      const noPresentacion = faltaLocal && faltaVisitante ? 'ambos' : faltaLocal ? 'local' : 'visitante';
      const golesLocal = noPresentacion === 'visitante' ? 3 : 0;
      const golesVisitante = noPresentacion === 'local' ? 3 : 0;
      for (const jugador of jugadores) {
        jugador.presenteConstatado = seleccion.has(jugador.jugadorId);
        jugador.titular = false;
        jugador.enCancha = false;
      }
      await repoJugadores.save(jugadores);
      const detalle = `No presentacion: ${noPresentacion}. Presentes local: ${local}, visitante: ${visitante}. ${motivo.trim()}`;
      await manager.getRepository(VocaliaEvento).save(manager.getRepository(VocaliaEvento).create({
        partidoId, tipo: 'no_presentacion', equipoId: null, jugadorId: null, jugadorEntranteId: null,
        tipoGol: null, segundoJuego: 0, periodo: null, detalle: detalle.slice(0, 600),
        creadoPor: this.userId(usuario), activo: true, solicitudId: null,
      }));
      await manager.getRepository(Partido).update(partidoId, {
        estado: 'jugado', golesLocal, golesVisitante, noPresentacion, sancionado: 'ninguno',
        resultadoAdministrativoPorExpulsion: false, bonificacionLocal: 0, bonificacionVisitante: 0,
        observaciones: [partido.observaciones, detalle].filter(Boolean).join(' | ').slice(0, 500),
      });
      await manager.getRepository(VocaliaSesion).update(sesion.id, {
        estado: 'cerrada', cerradoEn: new Date(), vocalEfectivoId: this.userId(usuario), version: sesion.version + 1,
      });
    });
    return this.detalle(partidoId, usuario);
  }

  async reloj(partidoId: number, accion: 'iniciar' | 'descanso' | 'segundo_tiempo' | 'final', version: number, usuario: any) {
    const { partido, campeonato } = await this.partido(partidoId, usuario);
    await this.exigirAcceso(partidoId, campeonato.ligaId, usuario);
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      this.exigirControl(sesion, usuario); this.validarVersion(sesion, version);
      const transiciones: Record<string, [string, VocaliaSesion['estado']]> = {
        iniciar: ['preparacion', 'primer_tiempo'], descanso: ['primer_tiempo', 'descanso'],
        segundo_tiempo: ['descanso', 'segundo_tiempo'], final: ['segundo_tiempo', 'revision'],
      };
      const [desde, hacia] = transiciones[accion];
      if (sesion.estado !== desde) throw new BadRequestException('Esta transición del cronómetro no corresponde al estado actual.');
      if (accion === 'iniciar') {
        const titulares = await manager.getRepository(VocaliaJugador).find({ where: { partidoId, titular: true } });
        this.validarCantidadTitulares(titulares, new Set(titulares.map(j => j.jugadorId)), partido, sesion);
        for (const titular of titulares) { titular.enCancha = true; titular.participo = true; }
        await manager.getRepository(VocaliaJugador).save(titulares);
        await manager.getRepository(Partido).update(partidoId, { estado: 'en_juego' });
      }
      const ahora = new Date();
      const segundos = accion === 'segundo_tiempo' ? sesion.minutosPorTiempo * 60 : this.segundoActual(sesion, ahora);
      await manager.getRepository(VocaliaSesion).update(sesion.id, {
        estado: hacia, segundosAcumulados: segundos,
        relojIniciadoEn: ['iniciar', 'segundo_tiempo'].includes(accion) ? ahora : null,
        version: sesion.version + 1,
      });
      await manager.getRepository(VocaliaEvento).save(manager.getRepository(VocaliaEvento).create({
        partidoId, tipo: accion as TipoEventoVocalia, equipoId: null, jugadorId: null,
        jugadorEntranteId: null, tipoGol: null, segundoJuego: segundos, periodo: ['iniciar','descanso'].includes(accion) ? 1 : 2, detalle: null,
        creadoPor: this.userId(usuario), activo: true, solicitudId: null,
      }));
    });
    return this.detalle(partidoId, usuario);
  }

  private reconstruirParticipacion(
    jugadores: VocaliaJugador[], eventos: VocaliaEvento[], sesion: VocaliaSesion,
  ): void {
    const porId = new Map(jugadores.map(j => [j.jugadorId, j]));
    for (const jugador of jugadores) {
      jugador.enCancha = jugador.titular;
      jugador.participo = jugador.titular;
      jugador.salio = false;
      jugador.expulsado = false;
    }
    const cambios = new Map<number, number>();
    const amarillas = new Map<number, number>();
    for (const evento of eventos.filter(e => e.activo).sort((a, b) =>
      (a.periodo ?? 0) - (b.periodo ?? 0) || a.segundoJuego - b.segundoJuego || a.id - b.id)) {
      if (evento.tipo === 'sustitucion') {
        const saliente = porId.get(evento.jugadorId ?? 0);
        const entrante = porId.get(evento.jugadorEntranteId ?? 0);
        if (!saliente || !entrante || saliente.equipoId !== evento.equipoId || entrante.equipoId !== evento.equipoId
          || !saliente.enCancha || entrante.enCancha || entrante.participo || entrante.salio || entrante.expulsado || entrante.suspendido) {
          throw new BadRequestException('La sustitución es inválida: el saliente debe estar en cancha y el entrante no puede haber jugado antes.');
        }
        const cantidad = (cambios.get(evento.equipoId!) ?? 0) + 1;
        if (sesion.maxCambios !== null && cantidad > sesion.maxCambios) {
          throw new BadRequestException('El equipo alcanzó el límite de sustituciones.');
        }
        saliente.enCancha = false; saliente.salio = true;
        entrante.enCancha = true; entrante.participo = true;
        cambios.set(evento.equipoId!, cantidad);
      } else if (evento.tipo === 'roja' || evento.tipo === 'doble_amarilla') {
        const jugador = porId.get(evento.jugadorId ?? 0);
        if (!jugador || jugador.equipoId !== evento.equipoId || jugador.expulsado) {
          throw new BadRequestException('La expulsión corresponde a un jugador inválido o ya expulsado.');
        }
        if (evento.tipo === 'doble_amarilla' && !amarillas.get(jugador.jugadorId)) {
          throw new BadRequestException('La segunda amarilla requiere una amarilla previa para el mismo jugador.');
        }
        jugador.expulsado = true;
        if (jugador.enCancha) { jugador.enCancha = false; jugador.salio = true; }
      } else if (evento.tipo === 'gol') {
        const jugador = porId.get(evento.jugadorId ?? 0);
        if (!jugador || jugador.equipoId !== evento.equipoId || !jugador.enCancha) {
          throw new BadRequestException('El autor del gol debe encontrarse en cancha en ese momento.');
        }
      } else if (evento.tipo === 'amarilla') {
        const jugador = porId.get(evento.jugadorId ?? 0);
        if (!jugador || jugador.equipoId !== evento.equipoId || jugador.expulsado) {
          throw new BadRequestException('La tarjeta corresponde a un jugador ajeno al equipo.');
        }
        if (amarillas.get(jugador.jugadorId)) throw new BadRequestException('Para la segunda tarjeta usa «Doble amarilla».');
        amarillas.set(jugador.jugadorId, 1);
      } else if (evento.tipo === 'incidencia' && evento.jugadorId) {
        const jugador = porId.get(evento.jugadorId);
        if (!jugador || jugador.equipoId !== evento.equipoId) {
          throw new BadRequestException('El jugador de la incidencia no pertenece al equipo seleccionado.');
        }
      }
    }
  }

  async registrarEvento(partidoId: number, dto: NuevoEvento, usuario: any) {
    const { partido, campeonato } = await this.partido(partidoId, usuario);
    await this.exigirAcceso(partidoId, campeonato.ligaId, usuario);
    if (![partido.equipoLocalId, partido.equipoVisitanteId].includes(dto.equipoId)) {
      throw new BadRequestException('El equipo no participa en este partido.');
    }
    if (dto.solicitudId) {
      const repetido = await this.eventos.findOne({ where: { solicitudId: dto.solicitudId } });
      if (repetido) {
        if (repetido.partidoId !== partidoId) throw new ConflictException('La solicitud ya se usó para otro partido.');
        return this.detalle(partidoId, usuario);
      }
    }
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      if (dto.solicitudId) {
        const repetido = await manager.getRepository(VocaliaEvento).findOne({ where: { solicitudId: dto.solicitudId } });
        if (repetido) {
          if (repetido.partidoId !== partidoId) throw new ConflictException('La solicitud ya se usó para otro partido.');
          return;
        }
      }
      this.validarVersion(sesion, dto.version);
      const revision = sesion.estado === 'revision';
      if (revision) {
        this.exigirDirectivo(campeonato.ligaId, usuario);
        if (!Number.isInteger(dto.segundoJuego) || ![1, 2].includes(dto.periodo ?? 0)
          || (dto.periodo === 2 && dto.segundoJuego! < sesion.minutosPorTiempo * 60)
          || (dto.periodo === 1 && dto.segundoJuego! > (sesion.minutosPorTiempo + 60) * 60)
          || (dto.motivoCorreccion?.trim().length ?? 0) < 5) {
          throw new BadRequestException('En revisión indica periodo, segundo de juego y motivo de corrección de al menos 5 caracteres.');
        }
      } else {
        this.exigirControl(sesion, usuario);
        if (!['primer_tiempo', 'segundo_tiempo'].includes(sesion.estado)) {
          throw new BadRequestException('Solo se registran novedades mientras se juega un tiempo o durante la revisión directiva.');
        }
      }
      const jugadores = await manager.getRepository(VocaliaJugador).find({ where: { partidoId } });
      if (dto.tipo !== 'incidencia' && !dto.jugadorId) throw new BadRequestException('Selecciona el jugador involucrado.');
      if (dto.tipo === 'incidencia' && (dto.detalle?.trim().length ?? 0) < 5) {
        throw new BadRequestException('Describe la incidencia con al menos 5 caracteres.');
      }
      if (dto.tipo === 'sustitucion' && !dto.jugadorEntranteId) throw new BadRequestException('Selecciona el jugador que ingresa.');
      const actual = await manager.getRepository(VocaliaEvento).find({ where: { partidoId }, order: { id: 'ASC' } });
      const nuevo = manager.getRepository(VocaliaEvento).create({
        partidoId, tipo: dto.tipo, equipoId: dto.equipoId, jugadorId: dto.jugadorId ?? null,
        jugadorEntranteId: dto.jugadorEntranteId ?? null,
        tipoGol: dto.tipo === 'gol' ? (dto.tipoGol ?? 'normal') : null,
        segundoJuego: revision ? dto.segundoJuego! : this.segundoActual(sesion),
        periodo: revision ? dto.periodo! : sesion.estado === 'primer_tiempo' ? 1 : 2,
        detalle: dto.detalle?.trim() || null, motivoCorreccion: revision ? dto.motivoCorreccion!.trim() : null,
        creadoPor: this.userId(usuario), activo: true, solicitudId: dto.solicitudId ?? null,
      });
      // Validación previa, sin escribir: ninguna novedad puede invalidar la secuencia.
      this.reconstruirParticipacion(jugadores, [...actual, { ...nuevo, id: Number.MAX_SAFE_INTEGER } as VocaliaEvento], sesion);
      await manager.getRepository(VocaliaEvento).save(nuevo);
      await manager.getRepository(VocaliaJugador).save(jugadores);
      await manager.getRepository(VocaliaSesion).update(sesion.id, { version: sesion.version + 1 });
    });
    return this.detalle(partidoId, usuario);
  }

  async anularEvento(partidoId: number, eventoId: number, motivo: string, version: number, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    await this.exigirAcceso(partidoId, campeonato.ligaId, usuario);
    if (motivo?.trim().length < 5) throw new BadRequestException('Indica un motivo de al menos 5 caracteres.');
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      if (sesion.estado !== 'revision') this.exigirControl(sesion, usuario);
      this.validarVersion(sesion, version);
      if (sesion.estado === 'cerrada' || (sesion.estado === 'revision' && !this.esDirectivo(usuario))) {
        throw new ForbiddenException('Solo un directivo puede corregir una vocalía en revisión o cerrada.');
      }
      const eventos = await manager.getRepository(VocaliaEvento).find({ where: { partidoId }, order: { id: 'ASC' } });
      const evento = eventos.find(e => e.id === eventoId && e.activo && ['gol','amarilla','doble_amarilla','roja','sustitucion','incidencia'].includes(e.tipo));
      if (!evento) throw new NotFoundException('Novedad activa no encontrada.');
      evento.activo = false; evento.anuladoPor = this.userId(usuario); evento.motivoAnulacion = motivo.trim();
      const jugadores = await manager.getRepository(VocaliaJugador).find({ where: { partidoId } });
      this.reconstruirParticipacion(jugadores, eventos, sesion);
      await manager.getRepository(VocaliaEvento).save(evento);
      await manager.getRepository(VocaliaJugador).save(jugadores);
      await manager.getRepository(VocaliaSesion).update(sesion.id, { version: sesion.version + 1 });
    });
    return this.detalle(partidoId, usuario);
  }

  async ajustarReloj(partidoId: number, segundos: number, motivo: string, version: number, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    if (!Number.isInteger(segundos) || segundos < 0 || segundos > 240 * 60 || motivo?.trim().length < 5) {
      throw new BadRequestException('Indica un segundo válido y un motivo de al menos 5 caracteres.');
    }
    await this.dataSource.transaction(async manager => {
      const sesion = await this.sesionBloqueada(manager, partidoId);
      this.validarVersion(sesion, version);
      if (sesion.estado === 'cerrada') throw new BadRequestException('La vocalía ya está cerrada.');
      if (sesion.estado === 'segundo_tiempo' && segundos < sesion.minutosPorTiempo * 60) {
        throw new BadRequestException('El segundo tiempo no puede ajustarse antes del inicio de ese periodo.');
      }
      const anterior = this.segundoActual(sesion);
      await manager.getRepository(VocaliaSesion).update(sesion.id, {
        segundosAcumulados: segundos, relojIniciadoEn: sesion.relojIniciadoEn ? new Date() : null,
        version: sesion.version + 1,
      });
      await manager.getRepository(VocaliaEvento).save(manager.getRepository(VocaliaEvento).create({
        partidoId, tipo: 'ajuste_reloj', equipoId: null, jugadorId: null, jugadorEntranteId: null,
        tipoGol: null, segundoJuego: segundos, periodo: sesion.estado === 'primer_tiempo' ? 1 : sesion.estado === 'segundo_tiempo' ? 2 : null,
        detalle: `${motivo.trim()} (${anterior} s → ${segundos} s)`,
        creadoPor: this.userId(usuario), activo: true, solicitudId: null,
      }));
    });
    return this.detalle(partidoId, usuario);
  }

  /** El directivo consolida en los módulos existentes. Un fallo deja la sesión en revisión para reintentar. */
  async cerrar(partidoId: number, version: number, vocalEfectivoUsuarioId: number, usuario: any) {
    const { campeonato } = await this.partido(partidoId, usuario);
    this.exigirDirectivo(campeonato.ligaId, usuario);
    await this.dataSource.transaction(async manager => {
      // El bloqueo de la sesión impide dos cierres simultáneos. Las escrituras de
      // acta/resultado aún usan sus propios servicios y pueden reintentarse.
      const sesion = await this.sesionBloqueada(manager, partidoId);
      if (sesion.estado === 'cerrada') return;
      this.validarVersion(sesion, version);
      if (sesion.estado !== 'revision') throw new BadRequestException('Finaliza el reloj antes de confirmar el acta.');
      const partido = await manager.getRepository(Partido).findOne({ where: { id: partidoId } });
      if (!partido) throw new NotFoundException('Partido no encontrado.');
      const vocalEfectivo = await this.usuarios.findOne({ where: { id: vocalEfectivoUsuarioId, activo: true } });
      const autorizacion = await this.autorizaciones.findOne({ where: { partidoId, usuarioId: vocalEfectivoUsuarioId } });
      if (!vocalEfectivo || Number(vocalEfectivo.ligaId) !== campeonato.ligaId
        || (!autorizacion && !['master', 'directivo_liga'].includes(vocalEfectivo.rol?.nombre))) {
        throw new BadRequestException('Selecciona al vocal efectivo entre los operadores autorizados o directivos de la liga.');
      }
      const jugadores = await this.jugadores.find({ where: { partidoId } });
      const eventos = await this.eventos.find({ where: { partidoId, activo: true }, order: { id: 'ASC' } });
      const goles = eventos.filter(e => e.tipo === 'gol');
      const marcador = { local: 0, visitante: 0 };
      for (const gol of goles) {
        const beneficiario = gol.tipoGol === 'autogol'
          ? (gol.equipoId === partido.equipoLocalId ? partido.equipoVisitanteId : partido.equipoLocalId)
          : gol.equipoId;
        if (beneficiario === partido.equipoLocalId) marcador.local++;
        else marcador.visitante++;
      }
      // El acta debe existir antes de registrar autores: el resultado valida que hayan jugado.
      if (partido.estado !== 'jugado') {
        await this.actaService.guardarAlineacion(partidoId, { jugadores: jugadores.map(j => ({
          jugadorId: j.jugadorId, equipoId: j.equipoId, numeroCancha: j.numeroCancha ?? undefined,
          estado: j.expulsado && j.participo ? 'expulsado' : j.participo ? 'jugo' : j.estadoBase,
        })) }, usuario, true);
        const informe = await this.actaService.obtenerInforme(partidoId, usuario);
        const antiguas = informe.incidencias.filter((i: any) => i.estadoResolucion === 'pendiente' && !i.descripcion?.startsWith('[Vocalía en vivo #'));
        const incidencias = eventos.filter(e => ['amarilla', 'doble_amarilla', 'roja', 'incidencia'].includes(e.tipo)).map(e => ({
          equipoId: e.equipoId!, jugadorId: e.jugadorId ?? undefined,
          tipoIncidencia: e.tipo === 'amarilla' ? 'tarjeta_amarilla' : e.tipo === 'doble_amarilla' ? 'doble_amarilla' : e.tipo === 'roja' ? 'tarjeta_roja' : 'otro',
          minuto: Math.max(1, Math.ceil(e.segundoJuego / 60)),
          descripcion: `[Vocalía en vivo #${e.id}] ${e.detalle ?? ''}`.trim(),
        }));
        await this.actaService.guardarInforme(partidoId, {
          vocalNombre: vocalEfectivo.nombre,
          vocalEquipoId: vocalEfectivo.equipoId ?? null,
          incidencias: [...antiguas.map((i: any) => ({ equipoId: i.equipoId, jugadorId: i.jugadorId ?? undefined,
            tipoIncidencia: i.tipoIncidencia, minuto: i.minuto ?? undefined, descripcion: i.descripcion ?? undefined })), ...incidencias],
        }, usuario, true);
        await this.partidosService.registrarResultado(partidoId, {
          golesLocal: marcador.local, golesVisitante: marcador.visitante,
          autoresGoles: goles.map(e => ({ jugadorId: e.jugadorId!, equipoDelJugadorId: e.equipoId!,
            minuto: Math.floor(e.segundoJuego / 60), tipo: e.tipoGol ?? 'normal' })),
        }, usuario, true);
      } else if (partido.golesLocal !== marcador.local || partido.golesVisitante !== marcador.visitante) {
        throw new ConflictException('El resultado oficial ya cambió. Revisa la diferencia antes de cerrar la vocalía.');
      }
      await manager.getRepository(VocaliaSesion).update(sesion.id, {
        estado: 'cerrada', cerradoEn: new Date(), vocalEfectivoId: vocalEfectivoUsuarioId, version: sesion.version + 1,
      });
    });
    return this.detalle(partidoId, usuario);
  }
}
