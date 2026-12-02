import { type MigrationInterface, type QueryRunner } from 'typeorm';

export class EnableMultiregionalImportHistory2030000000000
  implements MigrationInterface
{
  name = 'EnableMultiregionalImportHistory2030000000000';

  public async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE importacion_infracciones
      ALTER COLUMN id_region DROP NOT NULL,
      ADD COLUMN distribucion_territorial jsonb
    `);
  }

  public async down(runner: QueryRunner): Promise<void> {
    await runner.startTransaction();
    try {
      await runner.query('LOCK TABLE importacion_infracciones IN ACCESS EXCLUSIVE MODE');
      const [row] = (await runner.query(`
        SELECT EXISTS (
          SELECT 1 FROM importacion_infracciones
          WHERE id_region IS NULL OR distribucion_territorial IS NOT NULL
        ) AS bloqueada
      `)) as { bloqueada: boolean }[];
      if (row.bloqueada) {
        throw new Error(
          'No se puede revertir: existe historial de importacion territorial nuevo.',
        );
      }
      await runner.query(`
        ALTER TABLE importacion_infracciones
        ALTER COLUMN id_region SET NOT NULL,
        DROP COLUMN distribucion_territorial
      `);
      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    }
  }
}
