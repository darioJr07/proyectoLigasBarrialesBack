import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNoPresentacionVocalia1797400000000 implements MigrationInterface {
  name = 'AddNoPresentacionVocalia1797400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query("ALTER TABLE partidos ADD COLUMN no_presentacion VARCHAR(10) NOT NULL DEFAULT 'ninguno'");
    await q.query("ALTER TABLE partidos ADD CONSTRAINT ck_partidos_no_presentacion CHECK (no_presentacion IN ('ninguno','local','visitante','ambos'))");
    await q.query('ALTER TABLE vocalia_jugadores ADD COLUMN presente_constatado BOOLEAN NOT NULL DEFAULT false');
    await q.query('ALTER TABLE vocalia_eventos DROP CONSTRAINT IF EXISTS ck_vocalia_evento_tipo');
    await q.query("ALTER TABLE vocalia_eventos ADD CONSTRAINT ck_vocalia_evento_tipo CHECK (tipo IN ('gol','amarilla','doble_amarilla','roja','sustitucion','incidencia','inicio','descanso','segundo_tiempo','final','ajuste_reloj','cambio_operador','no_presentacion'))");
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE vocalia_eventos DROP CONSTRAINT IF EXISTS ck_vocalia_evento_tipo');
    await q.query("ALTER TABLE vocalia_eventos ADD CONSTRAINT ck_vocalia_evento_tipo CHECK (tipo IN ('gol','amarilla','doble_amarilla','roja','sustitucion','incidencia','inicio','descanso','segundo_tiempo','final','ajuste_reloj','cambio_operador'))");
    await q.query('ALTER TABLE vocalia_jugadores DROP COLUMN presente_constatado');
    await q.query('ALTER TABLE partidos DROP CONSTRAINT ck_partidos_no_presentacion');
    await q.query('ALTER TABLE partidos DROP COLUMN no_presentacion');
  }
}
