import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDevicePollSupport1758000000000 implements MigrationInterface {
  name = 'AddDevicePollSupport1758000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // False for every existing device: an app that can show polls says so the
    // next time it opens.
    await queryRunner.query(`
      ALTER TABLE "device_tokens"
      ADD COLUMN IF NOT EXISTS "supports_polls" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "device_tokens" DROP COLUMN IF EXISTS "supports_polls"`,
    );
  }
}
