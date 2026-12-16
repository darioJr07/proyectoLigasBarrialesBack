import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVocaliaEnVivo1797200000000 implements MigrationInterface {
  name = 'CreateVocaliaEnVivo1797200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS vocalia_reglas_liga (
      id SERIAL PRIMARY KEY, liga_id INT NOT NULL UNIQUE REFERENCES ligas(id),
      minutos_por_tiempo INT NOT NULL DEFAULT 35 CHECK (minutos_por_tiempo BETWEEN 1 AND 120),
      max_cambios INT CHECK (max_cambios IS NULL OR max_cambios >= 0),
      actualizado_en TIMESTAMP NOT NULL DEFAULT now()
    )`);
    await q.query(`CREATE TABLE IF NOT EXISTS vocalia_reglamentos (
      id SERIAL PRIMARY KEY, campeonato_id INT NOT NULL UNIQUE REFERENCES campeonatos(id),
      liga_id INT NOT NULL REFERENCES ligas(id),
      minutos_por_tiempo INT NOT NULL CHECK (minutos_por_tiempo BETWEEN 1 AND 120),
      max_cambios INT CHECK (max_cambios IS NULL OR max_cambios >= 0),
      configurado_por INT REFERENCES usuarios(id),
      creado_en TIMESTAMP NOT NULL DEFAULT now(), actualizado_en TIMESTAMP NOT NULL DEFAULT now()
    )`);
    await q.query(`CREATE TABLE IF NOT EXISTS vocalia_sesiones (
      id SERIAL PRIMARY KEY, partido_id INT NOT NULL UNIQUE REFERENCES partidos(id),
      campeonato_id INT NOT NULL REFERENCES campeonatos(id), liga_id INT NOT NULL REFERENCES ligas(id),
      minutos_por_tiempo INT NOT NULL, max_cambios INT,
      estado VARCHAR(20) NOT NULL DEFAULT 'preparacion',
      segundos_acumulados INT NOT NULL DEFAULT 0,
      reloj_iniciado_en TIMESTAMPTZ,
      operador_id INT REFERENCES usuarios(id), vocal_efectivo_id INT REFERENCES usuarios(id), version INT NOT NULL DEFAULT 0,
      cerrado_en TIMESTAMPTZ, creado_en TIMESTAMP NOT NULL DEFAULT now(),
      actualizado_en TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT ck_vocalia_sesion_estado CHECK (estado IN ('preparacion','primer_tiempo','descanso','segundo_tiempo','revision','cerrada'))
    )`);
    await q.query(`CREATE TABLE IF NOT EXISTS vocalia_autorizaciones (
      id SERIAL PRIMARY KEY, partido_id INT NOT NULL REFERENCES partidos(id),
      usuario_id INT NOT NULL REFERENCES usuarios(id), tipo VARCHAR(20) NOT NULL,
      motivo VARCHAR(500), activo BOOLEAN NOT NULL DEFAULT true,
      autorizado_por INT NOT NULL REFERENCES usuarios(id),
      creado_en TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT uq_vocalia_autorizacion UNIQUE(partido_id, usuario_id),
      CONSTRAINT ck_vocalia_autorizacion_tipo CHECK (tipo IN ('equipo_vocal','reemplazo'))
    )`);
    await q.query(`CREATE TABLE IF NOT EXISTS vocalia_jugadores (
      id SERIAL PRIMARY KEY, partido_id INT NOT NULL REFERENCES partidos(id),
      equipo_id INT NOT NULL REFERENCES equipos(id), jugador_id INT NOT NULL REFERENCES jugadores(id),
      numero_cancha INT, titular BOOLEAN NOT NULL DEFAULT false,
      en_cancha BOOLEAN NOT NULL DEFAULT false, participo BOOLEAN NOT NULL DEFAULT false,
      salio BOOLEAN NOT NULL DEFAULT false, expulsado BOOLEAN NOT NULL DEFAULT false,
      suspendido BOOLEAN NOT NULL DEFAULT false,
      estado_base VARCHAR(20) NOT NULL DEFAULT 'no_jugo',
      CONSTRAINT uq_vocalia_jugador UNIQUE(partido_id, jugador_id)
    )`);
    await q.query(`CREATE TABLE IF NOT EXISTS vocalia_eventos (
      id SERIAL PRIMARY KEY, partido_id INT NOT NULL REFERENCES partidos(id),
      tipo VARCHAR(24) NOT NULL, equipo_id INT REFERENCES equipos(id),
      jugador_id INT REFERENCES jugadores(id), jugador_entrante_id INT REFERENCES jugadores(id),
      tipo_gol VARCHAR(20), segundo_juego INT NOT NULL DEFAULT 0, periodo INT,
      detalle VARCHAR(600), motivo_correccion VARCHAR(500), creado_por INT NOT NULL REFERENCES usuarios(id),
      anulado_por INT REFERENCES usuarios(id), motivo_anulacion VARCHAR(500),
      activo BOOLEAN NOT NULL DEFAULT true, solicitud_id UUID UNIQUE,
      registrado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT ck_vocalia_evento_tipo CHECK (tipo IN ('gol','amarilla','doble_amarilla','roja','sustitucion','incidencia','inicio','descanso','segundo_tiempo','final','ajuste_reloj','cambio_operador'))
    )`);
    await q.query('CREATE INDEX IF NOT EXISTS idx_vocalia_eventos_partido ON vocalia_eventos(partido_id, id)');
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS vocalia_eventos');
    await q.query('DROP TABLE IF EXISTS vocalia_jugadores');
    await q.query('DROP TABLE IF EXISTS vocalia_autorizaciones');
    await q.query('DROP TABLE IF EXISTS vocalia_sesiones');
    await q.query('DROP TABLE IF EXISTS vocalia_reglamentos');
    await q.query('DROP TABLE IF EXISTS vocalia_reglas_liga');
  }
}
