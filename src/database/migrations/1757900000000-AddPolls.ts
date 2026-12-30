import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPolls1757900000000 implements MigrationInterface {
  name = 'AddPolls1757900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "posts"
      ADD COLUMN IF NOT EXISTS "poll_ends_at" TIMESTAMP WITH TIME ZONE
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "poll_options" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "post_id" uuid NOT NULL,
        "position" smallint NOT NULL,
        "text" character varying(40) NOT NULL,
        "vote_count" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_poll_options" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_poll_options_post_position" UNIQUE ("post_id", "position"),
        CONSTRAINT "FK_poll_options_post" FOREIGN KEY ("post_id")
          REFERENCES "posts"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "poll_votes" (
        "post_id" uuid NOT NULL,
        "user_id" character varying NOT NULL,
        "option_id" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_poll_votes" PRIMARY KEY ("post_id", "user_id"),
        CONSTRAINT "FK_poll_votes_post" FOREIGN KEY ("post_id")
          REFERENCES "posts"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_poll_votes_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_poll_votes_option" FOREIGN KEY ("option_id")
          REFERENCES "poll_options"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_poll_votes_option"
      ON "poll_votes" ("option_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "poll_votes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "poll_options"`);
    await queryRunner.query(
      `ALTER TABLE "posts" DROP COLUMN IF EXISTS "poll_ends_at"`,
    );
  }
}
