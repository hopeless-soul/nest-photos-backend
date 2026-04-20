import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserPhotoUuidMigration1745107200000 implements MigrationInterface {
    name = 'UserPhotoUuidMigration1745107200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Phase 1: Add temporary UUID columns alongside existing integer columns.
        // gen_random_uuid() is built into PostgreSQL 13+ (no extension needed).
        await queryRunner.query(`ALTER TABLE "user" ADD COLUMN "_new_id" uuid NOT NULL DEFAULT gen_random_uuid()`);
        await queryRunner.query(`ALTER TABLE "photo" ADD COLUMN "_new_id" uuid NOT NULL DEFAULT gen_random_uuid()`);

        await queryRunner.query(`ALTER TABLE "photo"    ADD COLUMN "_new_author_id" uuid`);
        await queryRunner.query(`ALTER TABLE "like"     ADD COLUMN "_new_user_id"  uuid`);
        await queryRunner.query(`ALTER TABLE "like"     ADD COLUMN "_new_photo_id" uuid`);
        await queryRunner.query(`ALTER TABLE "bookmark" ADD COLUMN "_new_user_id"  uuid`);
        await queryRunner.query(`ALTER TABLE "bookmark" ADD COLUMN "_new_photo_id" uuid`);
        await queryRunner.query(`ALTER TABLE "comment"  ADD COLUMN "_new_author_id" uuid`);
        await queryRunner.query(`ALTER TABLE "comment"  ADD COLUMN "_new_photo_id"  uuid`);

        // Phase 2: Back-fill UUID FK values by joining on the old integer IDs.
        await queryRunner.query(`UPDATE "photo"    SET "_new_author_id" = u."_new_id" FROM "user"  u WHERE "photo"."authorId"    = u."id"`);
        await queryRunner.query(`UPDATE "like"     SET "_new_user_id"   = u."_new_id" FROM "user"  u WHERE "like"."userId"       = u."id"`);
        await queryRunner.query(`UPDATE "bookmark" SET "_new_user_id"   = u."_new_id" FROM "user"  u WHERE "bookmark"."userId"   = u."id"`);
        await queryRunner.query(`UPDATE "comment"  SET "_new_author_id" = u."_new_id" FROM "user"  u WHERE "comment"."authorId"  = u."id"`);
        await queryRunner.query(`UPDATE "like"     SET "_new_photo_id"  = p."_new_id" FROM "photo" p WHERE "like"."photoId"      = p."id"`);
        await queryRunner.query(`UPDATE "bookmark" SET "_new_photo_id"  = p."_new_id" FROM "photo" p WHERE "bookmark"."photoId"  = p."id"`);
        await queryRunner.query(`UPDATE "comment"  SET "_new_photo_id"  = p."_new_id" FROM "photo" p WHERE "comment"."photoId"   = p."id"`);

        // Enforce NOT NULL now that all rows are populated.
        await queryRunner.query(`ALTER TABLE "photo"    ALTER COLUMN "_new_author_id" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "like"     ALTER COLUMN "_new_user_id"   SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "like"     ALTER COLUMN "_new_photo_id"  SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "bookmark" ALTER COLUMN "_new_user_id"   SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "bookmark" ALTER COLUMN "_new_photo_id"  SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "comment"  ALTER COLUMN "_new_author_id" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "comment"  ALTER COLUMN "_new_photo_id"  SET NOT NULL`);

        // Phase 3a: Drop all FK constraints that reference user or photo (discovered dynamically
        // because TypeORM generates constraint names with hashes we cannot predict).
        await queryRunner.query(`
            DO $$ DECLARE r RECORD;
            BEGIN
                FOR r IN (
                    SELECT tc.constraint_name, tc.table_name
                    FROM information_schema.table_constraints tc
                    JOIN information_schema.referential_constraints rc
                        ON tc.constraint_name = rc.constraint_name
                    JOIN information_schema.table_constraints tc2
                        ON rc.unique_constraint_name = tc2.constraint_name
                    WHERE tc.constraint_type = 'FOREIGN KEY'
                        AND tc2.table_name IN ('user', 'photo')
                        AND tc.table_schema = 'public'
                ) LOOP
                    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', r.table_name, r.constraint_name);
                END LOOP;
            END $$
        `);

        // Phase 3b: Drop composite UNIQUE constraints on like and bookmark.
        await queryRunner.query(`
            DO $$ DECLARE r RECORD;
            BEGIN
                FOR r IN (
                    SELECT constraint_name, table_name
                    FROM information_schema.table_constraints
                    WHERE constraint_type = 'UNIQUE'
                        AND table_name IN ('like', 'bookmark')
                        AND table_schema = 'public'
                ) LOOP
                    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', r.table_name, r.constraint_name);
                END LOOP;
            END $$
        `);

        // Phase 4: Swap PKs on user and photo.
        // Using actual constraint names discovered from database introspection.
        await queryRunner.query(`ALTER TABLE "user" DROP CONSTRAINT "PK_cace4a159ff9f2512dd42373760"`);
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "id"`);
        await queryRunner.query(`ALTER TABLE "user" RENAME COLUMN "_new_id" TO "id"`);
        await queryRunner.query(`ALTER TABLE "user" ADD PRIMARY KEY ("id")`);

        await queryRunner.query(`ALTER TABLE "photo" DROP CONSTRAINT "PK_723fa50bf70dcfd06fb5a44d4ff"`);
        await queryRunner.query(`ALTER TABLE "photo" DROP COLUMN "id"`);
        await queryRunner.query(`ALTER TABLE "photo" RENAME COLUMN "_new_id" TO "id"`);
        await queryRunner.query(`ALTER TABLE "photo" ADD PRIMARY KEY ("id")`);

        // Phase 5: Swap FK columns on dependent tables.
        await queryRunner.query(`ALTER TABLE "photo" DROP COLUMN "authorId"`);
        await queryRunner.query(`ALTER TABLE "photo" RENAME COLUMN "_new_author_id" TO "authorId"`);

        await queryRunner.query(`ALTER TABLE "like" DROP COLUMN "userId"`);
        await queryRunner.query(`ALTER TABLE "like" RENAME COLUMN "_new_user_id" TO "userId"`);
        await queryRunner.query(`ALTER TABLE "like" DROP COLUMN "photoId"`);
        await queryRunner.query(`ALTER TABLE "like" RENAME COLUMN "_new_photo_id" TO "photoId"`);

        await queryRunner.query(`ALTER TABLE "bookmark" DROP COLUMN "userId"`);
        await queryRunner.query(`ALTER TABLE "bookmark" RENAME COLUMN "_new_user_id" TO "userId"`);
        await queryRunner.query(`ALTER TABLE "bookmark" DROP COLUMN "photoId"`);
        await queryRunner.query(`ALTER TABLE "bookmark" RENAME COLUMN "_new_photo_id" TO "photoId"`);

        await queryRunner.query(`ALTER TABLE "comment" DROP COLUMN "authorId"`);
        await queryRunner.query(`ALTER TABLE "comment" RENAME COLUMN "_new_author_id" TO "authorId"`);
        await queryRunner.query(`ALTER TABLE "comment" DROP COLUMN "photoId"`);
        await queryRunner.query(`ALTER TABLE "comment" RENAME COLUMN "_new_photo_id" TO "photoId"`);

        // Phase 6: Recreate FK constraints and unique indexes.
        await queryRunner.query(`ALTER TABLE "photo"    ADD CONSTRAINT "FK_photo_author"    FOREIGN KEY ("authorId") REFERENCES "user"("id")  ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "like"     ADD CONSTRAINT "FK_like_user"       FOREIGN KEY ("userId")   REFERENCES "user"("id")  ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "like"     ADD CONSTRAINT "FK_like_photo"      FOREIGN KEY ("photoId")  REFERENCES "photo"("id") ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "bookmark" ADD CONSTRAINT "FK_bookmark_user"   FOREIGN KEY ("userId")   REFERENCES "user"("id")  ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "bookmark" ADD CONSTRAINT "FK_bookmark_photo"  FOREIGN KEY ("photoId")  REFERENCES "photo"("id") ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "comment"  ADD CONSTRAINT "FK_comment_author"  FOREIGN KEY ("authorId") REFERENCES "user"("id")  ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "comment"  ADD CONSTRAINT "FK_comment_photo"   FOREIGN KEY ("photoId")  REFERENCES "photo"("id") ON DELETE CASCADE`);

        await queryRunner.query(`ALTER TABLE "like"     ADD CONSTRAINT "UQ_like_user_photo"     UNIQUE ("userId", "photoId")`);
        await queryRunner.query(`ALTER TABLE "bookmark" ADD CONSTRAINT "UQ_bookmark_user_photo" UNIQUE ("userId", "photoId")`);
    }

    public async down(_queryRunner: QueryRunner): Promise<void> {
        // UUIDs cannot be mapped back to the original integers — there is no reversible mapping.
        // To rollback, restore the database from a backup taken before running this migration.
        throw new Error('This migration is irreversible. Restore from a pre-migration database backup.');
    }
}
