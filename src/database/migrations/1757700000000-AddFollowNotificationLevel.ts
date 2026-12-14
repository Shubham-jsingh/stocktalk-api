import { MigrationInterface, QueryRunner } from 'typeorm';

/** Lets a follower turn off alerts and pushes for one person's new posts. */
export class AddFollowNotificationLevel1757700000000 implements MigrationInterface {
  name = 'AddFollowNotificationLevel1757700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "user_follows_notification_level_enum" AS ENUM ('all', 'none');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$
    `);
    // Existing follows keep notifying.
    await queryRunner.query(`
      ALTER TABLE "user_follows"
      ADD COLUMN IF NOT EXISTS "notification_level"
        "user_follows_notification_level_enum" NOT NULL DEFAULT 'all'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_follows" DROP COLUMN IF EXISTS "notification_level"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "user_follows_notification_level_enum"`,
    );
  }
}
