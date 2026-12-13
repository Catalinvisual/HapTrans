import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RecordActivity } from './record-activity.entity';

export interface RecordSnapshot {
  entityType: string;
  entityId: string;
  version: number;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: Date | null;
}

export type ClaimResult =
  | { ok: true; version: number }
  | { ok: false; current: RecordSnapshot };

/**
 * One version counter per editable record, shared by every TMS screen.
 *
 * The claim is a single SQL statement, so two colleagues saving at the same
 * moment cannot both win: the second one matches no row and is told who wrote
 * first. Records are created lazily on their first edit.
 */
@Injectable()
export class RecordActivityService implements OnModuleInit {
  private readonly logger = new Logger(RecordActivityService.name);

  constructor(
    @InjectRepository(RecordActivity)
    private readonly repo: Repository<RecordActivity>,
  ) {}

  async onModuleInit() {
    try {
      await this.repo.query(`
        CREATE TABLE IF NOT EXISTS "record_activity" (
          "id" uuid NOT NULL DEFAULT gen_random_uuid(),
          "entityType" character varying NOT NULL,
          "entityId" uuid NOT NULL,
          "version" integer NOT NULL DEFAULT 1,
          "updatedById" uuid,
          "updatedByName" character varying,
          "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
          CONSTRAINT "PK_record_activity" PRIMARY KEY ("id")
        )
      `);
      await this.repo.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "ux_record_activity_key" ON "record_activity" ("entityType", "entityId")`,
      );
    } catch (e: any) {
      this.logger.warn(`record_activity setup skipped: ${e?.message}`);
    }
  }

  async snapshot(entityType: string, entityId: string): Promise<RecordSnapshot> {
    const row = await this.repo
      .findOne({ where: { entityType, entityId } })
      .catch(() => null);
    return {
      entityType,
      entityId,
      version: Number(row?.version ?? 0),
      updatedById: row?.updatedById ?? null,
      updatedByName: row?.updatedByName ?? null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  /**
   * Takes the next version for a record.
   *
   * `expected` is the number the editor loaded. Null means "no check"
   * (mobile app, imports, internal sync): the counter still advances so other
   * screens see the change.
   */
  async claim(
    entityType: string,
    entityId: string,
    expected: number | null,
    user?: { id?: string | null; name?: string | null; email?: string | null } | null,
  ): Promise<ClaimResult> {
    const expectedValue = expected !== null && Number.isFinite(expected) ? expected : null;
    const name = user?.name || user?.email || null;
    try {
      const rows: Array<{ version: number }> = await this.repo.query(
        `INSERT INTO "record_activity" ("entityType", "entityId", "version", "updatedById", "updatedByName", "updatedAt")
         VALUES ($1, $2, 1, $3, $4, now())
         ON CONFLICT ("entityType", "entityId") DO UPDATE
           SET "version" = "record_activity"."version" + 1,
               "updatedById" = EXCLUDED."updatedById",
               "updatedByName" = EXCLUDED."updatedByName",
               "updatedAt" = now()
           WHERE $5::int IS NULL OR "record_activity"."version" = $5::int
         RETURNING "version"`,
        [entityType, entityId, user?.id || null, name, expectedValue],
      );
      if (rows?.length) return { ok: true, version: Number(rows[0].version) };
    } catch (e: any) {
      // A missing table or a bad uuid must never block the actual write.
      this.logger.warn(`record claim skipped: ${e?.message}`);
      return { ok: true, version: 0 };
    }
    return { ok: false, current: await this.snapshot(entityType, entityId) };
  }

  /** Gives the taken version back when the write itself failed. */
  async release(entityType: string, entityId: string, version: number) {
    if (!version) return;
    await this.repo
      .query(
        `UPDATE "record_activity"
         SET "version" = GREATEST("version" - 1, 1)
         WHERE "entityType" = $1 AND "entityId" = $2 AND "version" = $3`,
        [entityType, entityId, version],
      )
      .catch(() => undefined);
  }
}
