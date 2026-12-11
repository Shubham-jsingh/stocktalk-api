import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fresh-database baseline before incremental migrations (dev historically used
 * TypeORM synchronize). Safe on empty Postgres; no-op if tables already exist.
 */
export class InitialSchema1756480000000 implements MigrationInterface {
  name = 'InitialSchema1756480000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "users_investing_style_enum" AS ENUM (
          'value', 'growth', 'dividend', 'day_trading', 'swing_trading',
          'long_term', 'index', 'options', 'crypto'
        );
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "post_reactions_type_enum" AS ENUM ('like', 'dislike');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "username" character varying NOT NULL,
        "email" character varying NOT NULL,
        "password" character varying NOT NULL,
        "full_name" character varying,
        "investing_style" "users_investing_style_enum",
        "bio" text,
        "youtube_link" character varying,
        "instagram_link" character varying,
        "website_link" character varying,
        "twitter_link" character varying,
        "profile_photo_url" character varying,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_username" UNIQUE ("username"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sectors" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying NOT NULL,
        "slug" character varying NOT NULL,
        CONSTRAINT "PK_sectors" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sectors_name" UNIQUE ("name"),
        CONSTRAINT "UQ_sectors_slug" UNIQUE ("slug")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "stocks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "symbol" character varying NOT NULL,
        "name" character varying NOT NULL,
        "exchange" character varying NOT NULL DEFAULT 'NASDAQ',
        "is_favourite" boolean NOT NULL DEFAULT false,
        "sector_id" uuid,
        CONSTRAINT "PK_stocks" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_stocks_symbol" UNIQUE ("symbol"),
        CONSTRAINT "FK_stocks_sector" FOREIGN KEY ("sector_id")
          REFERENCES "sectors"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_stocks_name" ON "stocks" ("name")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "posts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "title" character varying NOT NULL,
        "body" text NOT NULL,
        "image_url" character varying,
        "links" jsonb NOT NULL DEFAULT '[]',
        "author_id" uuid NOT NULL,
        "sector_id" uuid,
        "like_count" integer NOT NULL DEFAULT 0,
        "dislike_count" integer NOT NULL DEFAULT 0,
        "comment_count" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_posts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_posts_author" FOREIGN KEY ("author_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_posts_sector" FOREIGN KEY ("sector_id")
          REFERENCES "sectors"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_posts_author_id" ON "posts" ("author_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_posts_sector_id" ON "posts" ("sector_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_posts_created_at" ON "posts" ("created_at")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "comments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "post_id" uuid NOT NULL,
        "author_id" uuid NOT NULL,
        "body" text NOT NULL,
        "parent_id" uuid,
        "reply_count" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_comments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_comments_post" FOREIGN KEY ("post_id")
          REFERENCES "posts"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_comments_author" FOREIGN KEY ("author_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_comments_parent" FOREIGN KEY ("parent_id")
          REFERENCES "comments"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_post_id" ON "comments" ("post_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_parent_id" ON "comments" ("parent_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "post_reactions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "post_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "type" "post_reactions_type_enum" NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_post_reactions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_post_reactions_post" FOREIGN KEY ("post_id")
          REFERENCES "posts"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_post_reactions_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "UQ_post_reactions_post_user" UNIQUE ("post_id", "user_id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "follows" (
        "user_id" uuid NOT NULL,
        "target_type" character varying NOT NULL,
        "target_id" character varying NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_follows" PRIMARY KEY ("user_id", "target_type", "target_id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "follows"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "post_reactions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "comments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "posts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "stocks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sectors"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "post_reactions_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_investing_style_enum"`);
  }
}