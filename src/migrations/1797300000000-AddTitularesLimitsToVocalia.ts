import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTitularesLimitsToVocalia1797300000000 implements MigrationInterface {
  name = 'AddTitularesLimitsToVocalia1797300000000';

  public async up(q: QueryRunner): Promise<void> {
    for (const table of ['vocalia_reglas_liga', 'vocalia_reglamentos', 'vocalia_sesiones']) {
      await q.query(`ALTER TABLE ${table} ADD COLUMN min_titulares INT NOT NULL DEFAULT 5`);
      await q.query(`ALTER TABLE ${table} ADD COLUMN max_titulares INT NOT NULL DEFAULT 8`);
      await q.query(`ALTER TABLE ${table} ADD CONSTRAINT ck_${table}_titulares CHECK (min_titulares BETWEEN 1 AND max_titulares AND max_titulares <= 30)`);
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of ['vocalia_sesiones', 'vocalia_reglamentos', 'vocalia_reglas_liga']) {
      await q.query(`ALTER TABLE ${table} DROP CONSTRAINT ck_${table}_titulares`);
      await q.query(`ALTER TABLE ${table} DROP COLUMN max_titulares`);
      await q.query(`ALTER TABLE ${table} DROP COLUMN min_titulares`);
    }
  }
}
