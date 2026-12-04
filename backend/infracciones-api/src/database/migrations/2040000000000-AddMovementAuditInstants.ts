import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMovementAuditInstants2040000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // No asignar la fecha de esta migración a movimientos históricos.
    await queryRunner.query(`
      ALTER TABLE infraccion_movimiento
        ADD COLUMN fecha_movimiento_instante timestamptz,
        ADD COLUMN fecha_registro timestamptz;
      ALTER TABLE infraccion_movimiento
        ALTER COLUMN fecha_registro SET DEFAULT clock_timestamp();
      ALTER TABLE auditoria
        ALTER COLUMN created_at SET DEFAULT clock_timestamp();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        LOCK TABLE infraccion_movimiento IN ACCESS EXCLUSIVE MODE;
        IF EXISTS (
          SELECT 1 FROM infraccion_movimiento
          WHERE fecha_registro IS NOT NULL OR fecha_movimiento_instante IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'La reversión eliminaría fechas registradas de la bitácora';
        END IF;
        ALTER TABLE infraccion_movimiento
          DROP COLUMN fecha_registro,
          DROP COLUMN fecha_movimiento_instante;
        ALTER TABLE auditoria ALTER COLUMN created_at SET DEFAULT now();
      END $$;
    `);
  }
}
