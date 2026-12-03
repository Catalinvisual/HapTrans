import { MigrationInterface, QueryRunner } from "typeorm";

export class AddDocumentTypes20261003120000 implements MigrationInterface {
    name = 'AddDocumentTypes20261003120000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        // The enum is created by TypeORM as "documents_documentType_enum"
        // (camelCase, quoted). Resolve the real name instead of assuming a
        // casing, otherwise the migration aborts startup on schemas whose type
        // name differs, e.g. "documents_documenttype_enum".
        await queryRunner.query(`
        DO $$
        DECLARE
          type_name text;
          value_name text;
        BEGIN
          SELECT typname INTO type_name FROM pg_type WHERE lower(typname) = 'documents_documenttype_enum' LIMIT 1;
          IF type_name IS NULL THEN
            RETURN;
          END IF;
          FOREACH value_name IN ARRAY ARRAY['aviz', 'fuel', 'licence'] LOOP
            IF NOT EXISTS (
              SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
              WHERE t.typname = type_name AND e.enumlabel = value_name
            ) THEN
              EXECUTE format('ALTER TYPE %I ADD VALUE %L', type_name, value_name);
            END IF;
          END LOOP;
        END $$;
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
    }
}
