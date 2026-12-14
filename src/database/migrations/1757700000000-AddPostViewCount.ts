import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPostViewCount1757700000000 implements MigrationInterface {
  name = 'AddPostViewCount1757700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "posts"
      ADD COLUMN IF NOT EXISTS "view_count" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "posts" DROP COLUMN IF EXISTS "view_count"
    `);
  }
}
