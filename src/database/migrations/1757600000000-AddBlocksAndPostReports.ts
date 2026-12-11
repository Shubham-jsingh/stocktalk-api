import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBlocksAndPostReports1757600000000
  implements MigrationInterface
{
  name = 'AddBlocksAndPostReports1757600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_blocks" (
        "blocker_id" character varying NOT NULL,
        "blocked_id" character varying NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_user_blocks" PRIMARY KEY ("blocker_id", "blocked_id"),
        CONSTRAINT "FK_user_blocks_blocker" FOREIGN KEY ("blocker_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_user_blocks_blocked" FOREIGN KEY ("blocked_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_user_blocks_not_self" CHECK ("blocker_id" <> "blocked_id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_user_blocks_blocked"
      ON "user_blocks" ("blocked_id")
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "post_reports_reason_enum" AS ENUM (
          'spam', 'harassment', 'hate', 'misinformation',
          'violence', 'sexual', 'copyright', 'other'
        );
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "post_reports_status_enum" AS ENUM (
          'pending', 'reviewed', 'dismissed'
        );
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "post_reports" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reporter_id" character varying NOT NULL,
        "post_id" uuid NOT NULL,
        "reason" "post_reports_reason_enum" NOT NULL,
        "message" text NOT NULL,
        "status" "post_reports_status_enum" NOT NULL DEFAULT 'pending',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_post_reports" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_post_reports_reporter_post" UNIQUE ("reporter_id", "post_id"),
        CONSTRAINT "FK_post_reports_reporter" FOREIGN KEY ("reporter_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_post_reports_post" FOREIGN KEY ("post_id")
          REFERENCES "posts"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_post_reports_post"
      ON "post_reports" ("post_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_post_reports_status"
      ON "post_reports" ("status", "created_at" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "post_reports"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "post_reports_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "post_reports_reason_enum"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_blocks"`);
  }
}
