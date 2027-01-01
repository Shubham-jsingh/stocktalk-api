import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPostEditedAt1758100000000 implements MigrationInterface {
  name = 'AddPostEditedAt1758100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "posts"
      ADD COLUMN IF NOT EXISTS "edited_at" timestamptz
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "posts" DROP COLUMN IF EXISTS "edited_at"`,
    );
  }
}
