import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Liga } from '../ligas/entities/liga.entity';
import { Campeonato } from '../campeonatos/entities/campeonato.entity';
import { Categoria } from '../categorias/entities/categoria.entity';
import { Equipo } from '../equipos/entities/equipo.entity';
import { TablaPosicionesService } from '../tabla-posiciones/tabla-posiciones.service';
import { Partido } from '../partidos/entities/partido.entity';
import { GolesService } from '../goles/goles.service';
import { Sancion } from '../sanciones/entities/sancion.entity';
import { ReglaSancion } from '../sanciones/entities/regla-sancion.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { EtapaCompetencia } from '../partidos/entities/etapa-competencia.entity';
import { JugadorCampeonato } from '../jugador-campeonatos/entities/jugador-campeonato.entity';
import { VocaliaEvento, VocaliaJugador, VocaliaSesion } from '../vocalias/entities/vocalia-en-vivo.entity';

type MarcadorVivo = { local: number; visitante: number; goles: VocaliaEvento[] };

/**
 * Consultas expuestas al portal público.
 *
 * Este servicio no reutiliza los endpoints administrativos: devuelve únicamente
 * campos deportivos permitidos y nunca realiza escrituras.
 */
@Injectable()
export class PublicoService {
  constructor(
    @InjectRepository(Liga)
    private readonly ligasRepository: Repository<Liga>,
    @InjectRepository(Campeonato)
    private readonly campeonatosRepository: Repository<Campeonato>,
    @InjectRepository(Categoria)
    private readonly categoriasRepository: Repository<Categoria>,
    @InjectRepository(Equipo)
    private readonly equiposRepository: Repository<Equipo>,
    @InjectRepository(Partido)
    private readonly partidosRepository: Repository<Partido>,
    @InjectRepository(Sancion)
    private readonly sancionesRepository: Repository<Sancion>,
    @InjectRepository(ReglaSancion)
    private readonly reglasSancionRepository: Repository<ReglaSancion>,
    @InjectRepository(Jugador)
    private readonly jugadoresRepository: Repository<Jugador>,
    @InjectRepository(EtapaCompetencia)
    private readonly etapasRepository: Repository<EtapaCompetencia>,
    @InjectRepository(JugadorCampeonato)
    private readonly jugadorCampeonatosRepository: Repository<JugadorCampeonato>,
    private readonly tablaPosicionesService: TablaPosicionesService,
    private readonly golesService: GolesService,
    @InjectRepository(VocaliaSesion) private readonly sesionesVocalia: Repository<VocaliaSesion>,
    @InjectRepository(VocaliaEvento) private readonly eventosVocalia: Repository<VocaliaEvento>,
    @InjectRepository(VocaliaJugador) private readonly jugadoresVocalia: Repository<VocaliaJugador>,
  ) {}

  private async marcadoresVivos(partidos: Partido[]): Promise<Map<number, MarcadorVivo>> {
    const activos = partidos.filter(partido => partido.estado === 'en_juego');
    if (!activos.length) return new Map();
    const sesiones = await this.sesionesVocalia.find({ where: {
      partidoId: In(activos.map(partido => partido.id)),
      estado: In(['primer_tiempo', 'descanso', 'segundo_tiempo', 'revision']),
    } });
    if (!sesiones.length) return new Map();
    const partidosPorId = new Map(activos.map(partido => [partido.id, partido]));
    const marcadores = new Map<number, MarcadorVivo>(sesiones.map(sesion => [sesion.partidoId,
      { local: 0, visitante: 0, goles: [] }]));
    const goles = await this.eventosVocalia.find({ where: {
      partidoId: In(sesiones.map(sesion => sesion.partidoId)), tipo: 'gol', activo: true,
    } });
    for (const gol of goles) {
      const partido = partidosPorId.get(gol.partidoId);
      const marcador = marcadores.get(gol.partidoId);
      if (!partido || !marcador) continue;
      const beneficiario = gol.tipoGol === 'autogol'
        ? (gol.equipoId === partido.equipoLocalId ? partido.equipoVisitanteId : partido.equipoLocalId)
        : gol.equipoId;
      if (beneficiario === partido.equipoLocalId) marcador.local++;
      else if (beneficiario === partido.equipoVisitanteId) marcador.visitante++;
      marcador.goles.push(gol);
    }
    return marcadores;
  }

  async listarLigas() {
    const ligas = await this.ligasRepository.find({
      where: { activo: true },
      order: { nombre: 'ASC' },
    });

    return ligas.map(liga => ({
      id: liga.id,
      nombre: liga.nombre,
      ubicacion: liga.ubicacion,
      imagen: liga.imagen,
    }));
  }

  async listarCampeonatosEnCurso(ligaId: number) {
    await this.buscarLigaPublica(ligaId);

    const campeonatos = await this.campeonatosRepository.find({
      where: { ligaId, activo: true, estado: 'en_curso' },
      order: { fechaInicio: 'DESC', nombre: 'ASC' },
    });

    return campeonatos.map(campeonato => ({
      id: campeonato.id,
      nombre: campeonato.nombre,
      fechaInicio: campeonato.fechaInicio,
      fechaFin: campeonato.fechaFin,
      estado: campeonato.estado,
    }));
  }

  async listarCategorias(campeonatoId: number) {
    await this.buscarCampeonatoPublico(campeonatoId);
    const categorias = await this.categoriasRepository.find({
      where: { campeonatoId, activo: true },
      order: { orden: 'ASC', nombre: 'ASC' },
    });

    return categorias.map(categoria => ({
      id: categoria.id,
      nombre: categoria.nombre,
      orden: categoria.orden,
    }));
  }

  /** Partidos públicos prioritarios: en juego, jornada actual y próximos pendientes. */
  async listarPartidosDestacados(ligaId: number) {
    await this.buscarLigaPublica(ligaId);
    const partidos = await this.partidosRepository
      .createQueryBuilder('partido')
      .leftJoinAndSelect('partido.campeonato', 'campeonato')
      .leftJoinAndSelect('partido.categoria', 'categoria')
      .leftJoinAndSelect('partido.equipoLocal', 'equipoLocal')
      .leftJoinAndSelect('partido.equipoVisitante', 'equipoVisitante')
      .where('campeonato.liga_id = :ligaId', { ligaId })
      .andWhere("campeonato.estado = 'en_curso'")
      .andWhere('partido.activo = true')
      .andWhere("partido.estado IN ('programado', 'en_juego')")
      .getMany();

    const jornadaActual = new Map<string, number>();
    for (const partido of partidos) {
      const clave = `${partido.campeonatoId}-${partido.categoriaId}-${partido.etapa}`;
      const actual = jornadaActual.get(clave);
      if (actual === undefined || partido.jornada < actual) jornadaActual.set(clave, partido.jornada);
    }

    const marcadores = await this.marcadoresVivos(partidos);

    return partidos
      .sort((a, b) => {
        const prioridadEstado = (partido: Partido) => partido.estado === 'en_juego' ? 0 : 1;
        const porEstado = prioridadEstado(a) - prioridadEstado(b);
        if (porEstado) return porEstado;
        const claveA = `${a.campeonatoId}-${a.categoriaId}-${a.etapa}`;
        const claveB = `${b.campeonatoId}-${b.categoriaId}-${b.etapa}`;
        const porJornadaActual = Number(a.jornada !== jornadaActual.get(claveA)) - Number(b.jornada !== jornadaActual.get(claveB));
        if (porJornadaActual) return porJornadaActual;
        const fechaA = `${a.fechaPartido ?? '9999-12-31'}T${a.horaPartido ?? '23:59'}`;
        const fechaB = `${b.fechaPartido ?? '9999-12-31'}T${b.horaPartido ?? '23:59'}`;
        return fechaA.localeCompare(fechaB);
      })
      .map(partido => ({
        id: partido.id, jornada: partido.jornada, fechaPartido: partido.fechaPartido, horaPartido: partido.horaPartido,
        estado: partido.estado, categoriaNombre: partido.categoria?.nombre ?? '', campeonatoNombre: partido.campeonato?.nombre ?? '',
        golesLocal: marcadores.get(partido.id)?.local ?? null,
        golesVisitante: marcadores.get(partido.id)?.visitante ?? null,
        enVivo: marcadores.has(partido.id),
        equipoLocal: partido.equipoLocal ? { id: partido.equipoLocal.id, nombre: partido.equipoLocal.nombre, imagen: partido.equipoLocal.imagen } : null,
        equipoVisitante: partido.equipoVisitante ? { id: partido.equipoVisitante.id, nombre: partido.equipoVisitante.nombre, imagen: partido.equipoVisitante.imagen } : null,
      }));
  }

  async consultarPosiciones(campeonatoId: number, categoriaId: number, etapa: string, grupoId?: number) {
    await this.buscarCategoriaPublica(campeonatoId, categoriaId);

    const tablaOficial = await this.tablaPosicionesService.calcular(campeonatoId, categoriaId, etapa, grupoId);
    const tabla = tablaOficial.map(fila => ({ ...fila, provisional: false }));
    const partidosVivos = await this.partidosRepository.find({ where: {
      campeonatoId, categoriaId, etapa, estado: 'en_juego', activo: true,
    } });
    const marcadores = await this.marcadoresVivos(partidosVivos);
    const filas = new Map(tabla.map(fila => [fila.equipoId, fila]));
    for (const partido of partidosVivos) {
      const marcador = marcadores.get(partido.id);
      const local = filas.get(partido.equipoLocalId);
      const visitante = filas.get(partido.equipoVisitanteId);
      if (!marcador || !local || !visitante) continue; // No mezclar grupos diferentes.
      local.pj++; visitante.pj++;
      local.gf += marcador.local; local.gc += marcador.visitante;
      visitante.gf += marcador.visitante; visitante.gc += marcador.local;
      if (marcador.local > marcador.visitante) { local.pg++; local.puntos += 3; visitante.pp++; }
      else if (marcador.visitante > marcador.local) { visitante.pg++; visitante.puntos += 3; local.pp++; }
      else { local.pe++; visitante.pe++; local.puntos++; visitante.puntos++; }
      local.dg = local.gf - local.gc; visitante.dg = visitante.gf - visitante.gc;
      local.provisional = true; visitante.provisional = true;
    }
    tabla.sort((a, b) => b.puntos - a.puntos || b.dg - a.dg || b.gf - a.gf || a.equipoNombre.localeCompare(b.equipoNombre));
    const equipos = await this.equiposRepository.find({
      where: { id: In(tabla.map(fila => fila.equipoId)), activo: true },
    });
    const imagenes = new Map(equipos.map(equipo => [equipo.id, equipo.imagen]));

    return tabla.map((fila, indice) => ({
      ...fila,
      posicion: indice + 1,
      equipoImagen: imagenes.get(fila.equipoId) ?? null,
    }));
  }

  async listarEtapas(campeonatoId: number, categoriaId: number) {
    await this.buscarCategoriaPublica(campeonatoId, categoriaId);
    const configuradas = await this.etapasRepository.find({
      where: { campeonatoId, categoriaId, activo: true },
      order: { orden: 'ASC', id: 'ASC' },
    });
    if (configuradas.length) return configuradas.map((etapa) => etapa.nombre);

    const filas = await this.partidosRepository
      .createQueryBuilder('partido')
      .select('partido.etapa', 'etapa')
      .addSelect('MIN(partido.id)', 'primerPartidoId')
      .where('partido.campeonato_id = :campeonatoId', { campeonatoId })
      .andWhere('partido.categoria_id = :categoriaId', { categoriaId })
      .andWhere('partido.activo = true')
      .andWhere("partido.estado != 'cancelado'")
      .groupBy('partido.etapa')
      .orderBy('MIN(partido.id)', 'ASC')
      .getRawMany<{ etapa: string }>();
    return filas.map(fila => fila.etapa);
  }

  async listarEtapasDetalle(campeonatoId: number, categoriaId: number) {
    await this.buscarCategoriaPublica(campeonatoId, categoriaId);
    const etapas = await this.etapasRepository.find({
      where: { campeonatoId, categoriaId, activo: true },
      relations: ['grupos'],
      order: { orden: 'ASC', id: 'ASC' },
    });
    if (etapas.length) {
      return etapas.map((etapa) => ({
        id: etapa.id,
        nombre: etapa.nombre,
        orden: etapa.orden,
        formato: etapa.formato,
        estado: etapa.estado,
        grupos: (etapa.grupos ?? [])
          .filter((grupo) => grupo.activo)
          .sort((a, b) => a.orden - b.orden)
          .map((grupo) => ({ id: grupo.id, nombre: grupo.nombre, orden: grupo.orden })),
      }));
    }
    const nombres = await this.listarEtapas(campeonatoId, categoriaId);
    return nombres.map((nombre, indice) => ({
      id: null,
      nombre,
      orden: indice + 1,
      formato: 'tabla_unica',
      estado: indice === nombres.length - 1 ? 'actual' : 'finalizada',
      grupos: [],
    }));
  }

  async listarJornadas(campeonatoId: number, categoriaId: number, etapa: string) {
    await this.buscarCategoriaPublica(campeonatoId, categoriaId);
    const filas = await this.partidosRepository
      .createQueryBuilder('partido')
      .select('partido.jornada', 'jornada')
      .where('partido.campeonato_id = :campeonatoId', { campeonatoId })
      .andWhere('partido.categoria_id = :categoriaId', { categoriaId })
      .andWhere('partido.etapa = :etapa', { etapa })
      .andWhere('partido.activo = true')
      .andWhere("partido.estado != 'cancelado'")
      .distinct(true)
      .orderBy('partido.jornada', 'ASC')
      .getRawMany<{ jornada: number }>();
    return filas.map(fila => Number(fila.jornada));
  }

  async listarPartidos(campeonatoId: number, categoriaId: number, etapa: string, jornada?: number) {
    await this.buscarCategoriaPublica(campeonatoId, categoriaId);
    const consulta = this.partidosRepository
      .createQueryBuilder('partido')
      .leftJoinAndSelect('partido.equipoLocal', 'equipoLocal')
      .leftJoinAndSelect('partido.equipoVisitante', 'equipoVisitante')
      .where('partido.campeonato_id = :campeonatoId', { campeonatoId })
      .andWhere('partido.categoria_id = :categoriaId', { categoriaId })
      .andWhere('partido.etapa = :etapa', { etapa })
      .andWhere('partido.activo = true')
      .andWhere("partido.estado != 'cancelado'")
      .orderBy('partido.jornada', 'ASC')
      .addOrderBy('partido.fecha_partido', 'ASC')
      .addOrderBy('partido.hora_partido', 'ASC');
    if (jornada !== undefined) consulta.andWhere('partido.jornada = :jornada', { jornada });

    const partidos = await consulta.getMany();
    const marcadores = await this.marcadoresVivos(partidos);
    return partidos.map(partido => ({
      id: partido.id,
      jornada: partido.jornada,
      fechaPartido: partido.fechaPartido,
      horaPartido: partido.horaPartido,
      cancha: partido.cancha,
      estado: partido.estado,
      golesLocal: marcadores.get(partido.id)?.local ?? partido.golesLocal,
      golesVisitante: marcadores.get(partido.id)?.visitante ?? partido.golesVisitante,
      enVivo: marcadores.has(partido.id),
      equipoLocal: partido.equipoLocal ? { id: partido.equipoLocal.id, nombre: partido.equipoLocal.nombre, imagen: partido.equipoLocal.imagen } : null,
      equipoVisitante: partido.equipoVisitante ? { id: partido.equipoVisitante.id, nombre: partido.equipoVisitante.nombre, imagen: partido.equipoVisitante.imagen } : null,
    }));
  }

  async listarGoleadores(campeonatoId: number, categoriaId: number) {
    await this.buscarCategoriaPublica(campeonatoId, categoriaId);
    const oficiales = await this.golesService.getGoleadoresPorCategoria(campeonatoId, categoriaId);
    const partidosVivos = await this.partidosRepository.find({ where: {
      campeonatoId, categoriaId, estado: 'en_juego', activo: true,
    } });
    const marcadores = await this.marcadoresVivos(partidosVivos);
    const golesVivos = [...marcadores.values()].flatMap(marcador => marcador.goles)
      .filter(gol => gol.tipoGol !== 'autogol' && gol.jugadorId != null && gol.equipoId != null);
    const filas = new Map(oficiales.map(goleador => [goleador.jugadorId, { ...goleador }]));
    const nuevosIds = [...new Set(golesVivos.map(gol => gol.jugadorId!))]
      .filter(id => !filas.has(id));
    const [jugadoresNuevos, equiposVivos, dorsalesVivos] = await Promise.all([
      nuevosIds.length ? this.jugadoresRepository.find({ where: { id: In(nuevosIds), activo: true } }) : Promise.resolve([]),
      golesVivos.length ? this.equiposRepository.find({ where: { id: In([...new Set(golesVivos.map(gol => gol.equipoId!))]), activo: true } }) : Promise.resolve([]),
      golesVivos.length ? this.jugadoresVocalia.find({ where: { partidoId: In([...marcadores.keys()]) } }) : Promise.resolve([]),
    ]);
    const nombresJugadores = new Map(jugadoresNuevos.map(jugador => [jugador.id, jugador.nombre]));
    const nombresEquipos = new Map(equiposVivos.map(equipo => [equipo.id, equipo.nombre]));
    const dorsales = new Map(dorsalesVivos.map(jugador => [jugador.jugadorId, jugador.numeroCancha]));
    for (const gol of golesVivos) {
      const jugadorId = gol.jugadorId!;
      const equipoId = gol.equipoId!;
      const fila = filas.get(jugadorId) ?? {
        posicion: 0, jugadorId, jugadorNombre: nombresJugadores.get(jugadorId) ?? `Jugador #${jugadorId}`,
        equipoId, equipoNombre: nombresEquipos.get(equipoId) ?? `Equipo #${equipoId}`,
        total: 0, penales: 0, autogoles: 0, numeroCancha: dorsales.get(jugadorId) ?? null,
      };
      fila.total++;
      if (gol.tipoGol === 'penal') fila.penales++;
      fila.equipoId = equipoId;
      fila.equipoNombre = nombresEquipos.get(equipoId) ?? fila.equipoNombre;
      fila.numeroCancha = dorsales.get(jugadorId) ?? fila.numeroCancha;
      filas.set(jugadorId, fila);
    }
    const goleadores = [...filas.values()]
      .sort((a, b) => b.total - a.total || a.jugadorNombre.localeCompare(b.jugadorNombre, 'es'))
      .map((fila, indice) => ({ ...fila, posicion: indice + 1 }));
    const equipos = await this.equiposRepository.find({
      where: { id: In(goleadores.map(goleador => goleador.equipoId)), activo: true },
    });
    const jugadores = await this.jugadoresRepository.find({
      where: { id: In(goleadores.map(goleador => goleador.jugadorId)), activo: true },
    });
    const imagenes = new Map(equipos.map(equipo => [equipo.id, equipo.imagen]));
    const fotosJugadores = new Map(jugadores.map(jugador => [jugador.id, jugador.imagen]));

    return goleadores.map(goleador => ({
      posicion: goleador.posicion,
      jugadorNombre: goleador.jugadorNombre,
      jugadorImagen: fotosJugadores.get(goleador.jugadorId) ?? null,
      numeroCancha: goleador.numeroCancha,
      equipoNombre: goleador.equipoNombre,
      equipoImagen: imagenes.get(goleador.equipoId) ?? null,
      total: goleador.total,
      provisional: golesVivos.length > 0,
    }));
  }

  async listarSancionesActivas(campeonatoId: number) {
    await this.buscarCampeonatoPublico(campeonatoId);
    const sanciones = await this.sancionesRepository
      .createQueryBuilder('sancion')
      .leftJoinAndSelect('sancion.tipoSancion', 'tipo')
      .leftJoinAndSelect('sancion.reglaSancion', 'regla')
      .leftJoinAndSelect('sancion.jugador', 'jugador')
      .leftJoinAndSelect('sancion.equipo', 'equipo')
      .where('sancion.campeonato_id = :campeonatoId', { campeonatoId })
      .andWhere('sancion.activo = true')
      .andWhere(
        '((sancion.fecha_fin_suspension IS NOT NULL AND sancion.fecha_fin_suspension >= CURRENT_DATE) OR ' +
        '(sancion.fecha_fin_suspension IS NULL AND sancion.suspension_activa = true) OR ' +
        "(tipo.\"aplicaA\" IN ('equipo', 'barra', 'directivo') AND sancion.fecha_fin_suspension IS NULL))",
      )
      .orderBy('sancion.fecha_sancion', 'DESC')
      .addOrderBy('sancion.creado_en', 'DESC')
      .getMany();

    const reglasPorTipo = new Map<number, ReglaSancion>();
    if (sanciones.length) {
      const reglas = await this.reglasSancionRepository
        .createQueryBuilder('regla')
        .where('regla.liga_id = :ligaId', { ligaId: sanciones[0].ligaId })
        .andWhere('regla.activo = true')
        .andWhere('regla.acumulacion_activa = true')
        .andWhere('regla.acumulacion_cantidad IS NOT NULL')
        .andWhere('(regla.campeonato_id = :campeonatoId OR regla.campeonato_id IS NULL)', { campeonatoId })
        .orderBy('regla.campeonato_id', 'DESC')
        .getMany();
      for (const regla of reglas) if (!reglasPorTipo.has(regla.tipoSancionId)) reglasPorTipo.set(regla.tipoSancionId, regla);
    }

    const totalPorEquipoTipo = new Map<string, number>();
    for (const sancion of sanciones) {
      if (sancion.tipoSancion?.aplicaA === 'jugador' || !sancion.equipoId) continue;
      const clave = `${sancion.equipoId}-${sancion.tipoSancionId}`;
      totalPorEquipoTipo.set(clave, (totalPorEquipoTipo.get(clave) ?? 0) + 1);
    }

    const jugadoresSancionados = [...new Set(
      sanciones.filter((sancion) => !!sancion.jugadorId).map((sancion) => sancion.jugadorId),
    )];
    const habilitacionesActuales = jugadoresSancionados.length
      ? await this.jugadorCampeonatosRepository.find({
          where: {
            jugadorId: In(jugadoresSancionados),
            campeonatoId,
            estado: 'habilitado',
            activo: true,
          },
          relations: ['equipo'],
          order: { id: 'ASC' },
        })
      : [];
    const equipoActualPorJugador = new Map<number, JugadorCampeonato>();
    for (const habilitacion of habilitacionesActuales) {
      equipoActualPorJugador.set(habilitacion.jugadorId, habilitacion);
    }

    return sanciones.map(sancion => {
      const esJugador = sancion.tipoSancion?.aplicaA === 'jugador';
      const habilitacionActual = sancion.jugadorId
        ? equipoActualPorJugador.get(sancion.jugadorId)
        : undefined;
      const equipoActual = habilitacionActual?.equipo ?? sancion.equipo ?? null;
      const cambioEquipo = !!habilitacionActual && !!sancion.equipoId && habilitacionActual.equipoId !== sancion.equipoId;
      const pendientes = Math.max(0, (sancion.partidosSuspension ?? 0) - (sancion.partidosCumplidos ?? 0));
      const regla = sancion.reglaSancion?.acumulacionActiva && sancion.reglaSancion.acumulacionCantidad
        ? sancion.reglaSancion
        : reglasPorTipo.get(sancion.tipoSancionId);
      const contadorLimite = !esJugador && regla?.acumulacionCantidad ? regla.acumulacionCantidad : null;
      const contadorActual = contadorLimite && sancion.equipoId
        ? totalPorEquipoTipo.get(`${sancion.equipoId}-${sancion.tipoSancionId}`) ?? 0
        : null;
      return {
        id: sancion.id,
        destino: sancion.tipoSancion?.aplicaA ?? 'equipo',
        sancionado: esJugador ? sancion.jugador?.nombre ?? 'Jugador' : sancion.equipo?.nombre ?? 'Sanción general',
        jugadorImagen: esJugador ? sancion.jugador?.imagen ?? null : null,
        equipo: equipoActual ? { id: equipoActual.id, nombre: equipoActual.nombre, imagen: equipoActual.imagen } : null,
        equipoOrigen: cambioEquipo && sancion.equipo
          ? { id: sancion.equipo.id, nombre: sancion.equipo.nombre, imagen: sancion.equipo.imagen }
          : null,
        tipo: sancion.tipoSancion?.nombre ?? 'Sanción',
        puntosDescuentoAplicado: sancion.puntosDescuentoAplicado ?? 0,
        partidosPendientes: esJugador && !sancion.fechaFinSuspension ? pendientes : null,
        fechaFinSuspension: sancion.fechaFinSuspension ?? null,
        contadorActual,
        contadorLimite,
      };
    });
  }

  private async buscarLigaPublica(ligaId: number): Promise<Liga> {
    const liga = await this.ligasRepository.findOne({ where: { id: ligaId, activo: true } });
    if (!liga) throw new NotFoundException('Liga pública no encontrada.');
    return liga;
  }

  private async buscarCampeonatoPublico(campeonatoId: number): Promise<Campeonato> {
    const campeonato = await this.campeonatosRepository.findOne({
      where: { id: campeonatoId, activo: true, estado: 'en_curso' },
    });
    if (!campeonato) throw new NotFoundException('Campeonato público no encontrado.');
    await this.buscarLigaPublica(campeonato.ligaId);
    return campeonato;
  }

  private async buscarCategoriaPublica(campeonatoId: number, categoriaId: number): Promise<Categoria> {
    await this.buscarCampeonatoPublico(campeonatoId);
    const categoria = await this.categoriasRepository.findOne({
      where: { id: categoriaId, campeonatoId, activo: true },
    });
    if (!categoria) throw new NotFoundException('Categoría pública no encontrada.');
    return categoria;
  }
}
