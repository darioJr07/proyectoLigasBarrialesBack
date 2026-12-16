import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPuntosAnuladosPartido1797500000000 implements MigrationInterface {
  name = 'AddPuntosAnuladosPartido1797500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query("ALTER TABLE partidos ADD COLUMN IF NOT EXISTS puntos_anulados VARCHAR(10) NOT NULL DEFAULT 'ninguno'");
    await q.query('ALTER TABLE partidos ADD COLUMN IF NOT EXISTS motivo_anulacion_puntos VARCHAR(500)');
    await q.query('ALTER TABLE partidos ADD COLUMN IF NOT EXISTS referencia_resolucion_puntos VARCHAR(150)');
    await q.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_partidos_puntos_anulados') THEN
        ALTER TABLE partidos ADD CONSTRAINT ck_partidos_puntos_anulados
          CHECK (puntos_anulados IN ('ninguno', 'local', 'visitante', 'ambos'));
      END IF;
    END $$`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE partidos DROP CONSTRAINT IF EXISTS ck_partidos_puntos_anulados');
    await q.query('ALTER TABLE partidos DROP COLUMN IF EXISTS referencia_resolucion_puntos');
    await q.query('ALTER TABLE partidos DROP COLUMN IF EXISTS motivo_anulacion_puntos');
    await q.query('ALTER TABLE partidos DROP COLUMN IF EXISTS puntos_anulados');
  }
}
