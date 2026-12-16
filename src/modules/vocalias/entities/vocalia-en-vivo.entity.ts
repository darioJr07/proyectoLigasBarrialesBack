import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Reglamento del campeonato: es una copia estable de la configuración de la liga. */
@Entity('vocalia_reglamentos')
export class VocaliaReglamento {
  @PrimaryGeneratedColumn() id: number;
  @Index({ unique: true }) @Column({ name: 'campeonato_id', type: 'int' }) campeonatoId: number;
  @Column({ name: 'liga_id', type: 'int' }) ligaId: number;
  @Column({ name: 'minutos_por_tiempo', type: 'int', default: 35 }) minutosPorTiempo: number;
  /** null significa cambios ilimitados; debe ser una elección explícita al configurar. */
  @Column({ name: 'max_cambios', type: 'int', nullable: true }) maxCambios: number | null;
  @Column({ name: 'min_titulares', type: 'int', default: 5 }) minTitulares: number;
  @Column({ name: 'max_titulares', type: 'int', default: 8 }) maxTitulares: number;
  @Column({ name: 'configurado_por', type: 'int', nullable: true }) configuradoPor: number | null;
  @CreateDateColumn({ name: 'creado_en' }) creadoEn: Date;
  @UpdateDateColumn({ name: 'actualizado_en' }) actualizadoEn: Date;
}

@Entity('vocalia_reglas_liga')
export class VocaliaReglaLiga {
  @PrimaryGeneratedColumn() id: number;
  @Index({ unique: true }) @Column({ name: 'liga_id', type: 'int' }) ligaId: number;
  @Column({ name: 'minutos_por_tiempo', type: 'int', default: 35 }) minutosPorTiempo: number;
  @Column({ name: 'max_cambios', type: 'int', nullable: true }) maxCambios: number | null;
  @Column({ name: 'min_titulares', type: 'int', default: 5 }) minTitulares: number;
  @Column({ name: 'max_titulares', type: 'int', default: 8 }) maxTitulares: number;
  @UpdateDateColumn({ name: 'actualizado_en' }) actualizadoEn: Date;
}

export type EstadoVocaliaEnVivo = 'preparacion' | 'primer_tiempo' | 'descanso' | 'segundo_tiempo' | 'revision' | 'cerrada';

@Entity('vocalia_sesiones')
export class VocaliaSesion {
  @PrimaryGeneratedColumn() id: number;
  @Index({ unique: true }) @Column({ name: 'partido_id', type: 'int' }) partidoId: number;
  @Column({ name: 'campeonato_id', type: 'int' }) campeonatoId: number;
  @Column({ name: 'liga_id', type: 'int' }) ligaId: number;
  @Column({ name: 'minutos_por_tiempo', type: 'int' }) minutosPorTiempo: number;
  @Column({ name: 'max_cambios', type: 'int', nullable: true }) maxCambios: number | null;
  @Column({ name: 'min_titulares', type: 'int', default: 5 }) minTitulares: number;
  @Column({ name: 'max_titulares', type: 'int', default: 8 }) maxTitulares: number;
  @Column({ type: 'varchar', length: 20, default: 'preparacion' }) estado: EstadoVocaliaEnVivo;
  @Column({ name: 'segundos_acumulados', type: 'int', default: 0 }) segundosAcumulados: number;
  @Column({ name: 'reloj_iniciado_en', type: 'timestamptz', nullable: true }) relojIniciadoEn: Date | null;
  @Column({ name: 'operador_id', type: 'int', nullable: true }) operadorId: number | null;
  @Column({ name: 'vocal_efectivo_id', type: 'int', nullable: true }) vocalEfectivoId: number | null;
  @Column({ type: 'int', default: 0 }) version: number;
  @Column({ name: 'cerrado_en', type: 'timestamptz', nullable: true }) cerradoEn: Date | null;
  @CreateDateColumn({ name: 'creado_en' }) creadoEn: Date;
  @UpdateDateColumn({ name: 'actualizado_en' }) actualizadoEn: Date;
}

@Entity('vocalia_autorizaciones')
@Index('uq_vocalia_autorizacion', ['partidoId', 'usuarioId'], { unique: true })
export class VocaliaAutorizacion {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'partido_id', type: 'int' }) partidoId: number;
  @Column({ name: 'usuario_id', type: 'int' }) usuarioId: number;
  @Column({ type: 'varchar', length: 20 }) tipo: 'equipo_vocal' | 'reemplazo';
  @Column({ type: 'varchar', length: 500, nullable: true }) motivo: string | null;
  @Column({ type: 'boolean', default: true }) activo: boolean;
  @Column({ name: 'autorizado_por', type: 'int' }) autorizadoPor: number;
  @CreateDateColumn({ name: 'creado_en' }) creadoEn: Date;
}

@Entity('vocalia_jugadores')
@Index('uq_vocalia_jugador', ['partidoId', 'jugadorId'], { unique: true })
export class VocaliaJugador {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'partido_id', type: 'int' }) partidoId: number;
  @Column({ name: 'equipo_id', type: 'int' }) equipoId: number;
  @Column({ name: 'jugador_id', type: 'int' }) jugadorId: number;
  @Column({ name: 'numero_cancha', type: 'int', nullable: true }) numeroCancha: number | null;
  @Column({ type: 'boolean', default: false }) titular: boolean;
  @Column({ name: 'en_cancha', type: 'boolean', default: false }) enCancha: boolean;
  @Column({ type: 'boolean', default: false }) participo: boolean;
  @Column({ type: 'boolean', default: false }) salio: boolean;
  @Column({ type: 'boolean', default: false }) expulsado: boolean;
  @Column({ type: 'boolean', default: false }) suspendido: boolean;
  @Column({ name: 'presente_constatado', type: 'boolean', default: false }) presenteConstatado: boolean;
  @Column({ name: 'estado_base', type: 'varchar', length: 20, default: 'no_jugo' }) estadoBase: string;
}

export type TipoEventoVocalia = 'gol' | 'amarilla' | 'doble_amarilla' | 'roja' | 'sustitucion' | 'incidencia' | 'inicio' | 'descanso' | 'segundo_tiempo' | 'final' | 'ajuste_reloj' | 'cambio_operador' | 'no_presentacion';

@Entity('vocalia_eventos')
export class VocaliaEvento {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column({ name: 'partido_id', type: 'int' }) partidoId: number;
  @Column({ type: 'varchar', length: 24 }) tipo: TipoEventoVocalia;
  @Column({ name: 'equipo_id', type: 'int', nullable: true }) equipoId: number | null;
  @Column({ name: 'jugador_id', type: 'int', nullable: true }) jugadorId: number | null;
  @Column({ name: 'jugador_entrante_id', type: 'int', nullable: true }) jugadorEntranteId: number | null;
  @Column({ name: 'tipo_gol', type: 'varchar', length: 20, nullable: true }) tipoGol: 'normal' | 'penal' | 'autogol' | null;
  @Column({ name: 'segundo_juego', type: 'int' }) segundoJuego: number;
  @Column({ type: 'int', nullable: true }) periodo: number | null;
  @Column({ type: 'varchar', length: 600, nullable: true }) detalle: string | null;
  @Column({ name: 'motivo_correccion', type: 'varchar', length: 500, nullable: true }) motivoCorreccion: string | null;
  @Column({ name: 'creado_por', type: 'int' }) creadoPor: number;
  @Column({ name: 'anulado_por', type: 'int', nullable: true }) anuladoPor: number | null;
  @Column({ name: 'motivo_anulacion', type: 'varchar', length: 500, nullable: true }) motivoAnulacion: string | null;
  @Column({ type: 'boolean', default: true }) activo: boolean;
  @Index({ unique: true }) @Column({ name: 'solicitud_id', type: 'uuid', nullable: true }) solicitudId: string | null;
  @CreateDateColumn({ name: 'registrado_en', type: 'timestamptz' }) registradoEn: Date;
}
