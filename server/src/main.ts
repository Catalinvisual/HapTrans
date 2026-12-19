import { NestFactory } from '@nestjs/core';
import { AuthService } from './auth/auth.service';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import * as express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { join } from 'path';
import * as fs from 'fs';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { materializeMissingTables, pgColType } from './db/entity-tables';
import { assertSafeDatabaseTarget, UnsafeDatabaseHostError } from './db/startup-guard';

/** Only a real loopback socket may skip the development-only limits. */
function isLoopbackAddress(address?: string | null): boolean {
  const value = String(address || '');
  return value === '127.0.0.1' || value === '::1' || value === '::ffff:127.0.0.1';
}

function bootDbDiagnostic(): void {
  const url = process.env.DATABASE_URL || '';
  let target = 'NOT CONFIGURED (DATABASE_URL missing)';
  try {
    const parsed = new URL(url);
    target = `${parsed.hostname}:${parsed.port || 5432}/${(parsed.pathname || '').replace(/^\//, '')}`;
  } catch {
    /* keep NOT CONFIGURED */
  }
  const base = {
    DATABASE_URL_set: !!process.env.DATABASE_URL,
    DB_HOST: process.env.DB_HOST ?? null,
    DB_PORT: process.env.DB_PORT ?? null,
    DB_USER_set: !!(process.env.DB_USERNAME || process.env.DB_USER),
    DB_NAME: process.env.DB_DATABASE ?? process.env.DB_NAME ?? null,
    sslmode_in_url: /(sslmode|ssl)=true/i.test(url),
    target,
  };
  Logger.log(`DATABASE_URL set:${base.DATABASE_URL_set} target:${base.target} host:${base.DB_HOST} port:${base.DB_PORT}`, 'DB');
}

async function preFlightDbFix(): Promise<void> {
  // Runs BEFORE NestFactory.create() (i.e. before TypeORM synchronize), so the
  // schema builder can never die with "column date of relation payments
  // contains null values" while adding new NOT NULL columns over existing rows.
  const url = process.env.DATABASE_URL;
  const dbHost = process.env.DB_HOST;
  if (!url && !dbHost) {
    Logger.log('No database configured, skipping pre-flight DB fix', 'DB');
    return;
  }
  try {
    // Same rule as bootstrap(): never open a production connection by accident.
    assertSafeDatabaseTarget();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Client } = require('pg');
    // `DATABASE_URL` wins (production); otherwise the same DB_* variables the
    // TypeORM connection uses, so a local database gets the schema too.
    const client = url
      ? new Client({ connectionString: url, ssl: /(sslmode|ssl)=true/i.test(url) ? { rejectUnauthorized: false } : undefined })
      : new Client({
        host: dbHost,
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USERNAME || process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || process.env.DB_PASS,
        database: process.env.DB_DATABASE || process.env.DB_NAME,
      });
    await client.connect();
    // A fresh database has no `payments` table yet: that must not stop the rest
    // of the schema (pricing rules, quote versions, VAT, triggers) from being
    // created.
    try {
      await client.query(`ALTER TABLE IF EXISTS "payments" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP DEFAULT now()`);
      await client.query(`ALTER TABLE IF EXISTS "payments" ADD COLUMN IF NOT EXISTS "date" date`);
      await client.query(`UPDATE "payments" SET "date" = COALESCE("createdAt", now())::date WHERE "date" IS NULL`);
    } catch (paymentsErr) {
      Logger.warn(`payments pre-flight fix skipped: ${(paymentsErr as Error)?.message}`, 'DB');
    }
    // Unblock the login JOIN (users LEFT JOIN drivers on drivers.userId)
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "userId" uuid`);
    // Active / inactive lifecycle for master data kept instead of deleted.
    await client.query(`ALTER TABLE IF EXISTS "clients" ADD COLUMN IF NOT EXISTS "isActive" boolean DEFAULT true`).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "isActive" boolean DEFAULT true`).catch(() => {});
    // Make the users table accept legacy login/seed writes even when it was
    // created by the other system in the shared database (no password/name/role
    // columns, no default on the other system's updated_at).
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "password" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "name" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "role" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "grossSalary" numeric`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "dailyRate" numeric`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "language" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "allowedPages" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "fcmToken" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "companyLogoUrl" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "isActive" boolean DEFAULT true`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "companyId" uuid`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP DEFAULT now()`);
    await client.query(`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP DEFAULT now()`);
    // PostgreSQL enums must be extended before an existing database can store
    // the new office roles. The column may be varchar in legacy deployments;
    // in that case these statements simply fail and are ignored.
    for (const role of ['manager', 'fleet_manager', 'accountant', 'payroll_officer', 'compliance', 'customer_service', 'sales']) {
      await client.query(`ALTER TYPE "users_role_enum" ADD VALUE IF NOT EXISTS '${role}'`).catch(() => {});
    }
    await client.query(`ALTER TABLE IF EXISTS "users" ALTER COLUMN "updated_at" DROP NOT NULL`).catch(() => {});
    await client.query(`UPDATE "users" SET "password" = '' WHERE "password" IS NULL`);
    // Driver columns needed by the same login JOIN (phone, expiry dates, payRate, ...)
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "phone" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "licenseNumber" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "licenseExpiry" date`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "medicalExpiry" date`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "tachoCardExpiry" date`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "payMode" character varying`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "payRate" numeric`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "status" character varying DEFAULT 'ACTIVE'`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "currentLat" numeric`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "currentLng" numeric`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "lastSeen" TIMESTAMP`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP DEFAULT now()`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP DEFAULT now()`);
    await client.query(`ALTER TABLE IF EXISTS "drivers" ALTER COLUMN "updated_at" DROP NOT NULL`).catch(() => {});

    // Vehicle cost profiles (additive, nullable). Depreciation and leasing are
    // stored separately; the cost model never adds both for the same vehicle.
    const truckCostColumns: Array<[string, string]> = [
      ['purchasePrice', 'numeric'], ['purchaseDate', 'date'], ['residualValue', 'numeric'],
      ['depreciationMonths', 'integer'], ['leasingMonthly', 'numeric'], ['leasingInterestMonthly', 'numeric'],
      ['insuranceMonthly', 'numeric'], ['roadTaxAnnual', 'numeric'], ['apkCostAnnual', 'numeric'],
      ['otherFixedMonthly', 'numeric'], ['parkingMonthly', 'numeric'], ['washingMonthly', 'numeric'],
      ['tireCostPerKm', 'numeric'], ['repairCostPerKm', 'numeric'],
      ['adBlueConsumptionL100', 'numeric'], ['adBluePricePerLiter', 'numeric'],
      ['downtimeCostPerDay', 'numeric'],
    ];
    for (const [col, type] of truckCostColumns) {
      await client.query(`ALTER TABLE IF EXISTS "trucks" ADD COLUMN IF NOT EXISTS "${col}" ${type}`).catch(() => {});
    }
    const trailerCostColumns: Array<[string, string]> = [
      ['purchasePrice', 'numeric'], ['purchaseDate', 'date'], ['residualValue', 'numeric'],
      ['depreciationMonths', 'integer'], ['leasingMonthly', 'numeric'], ['insuranceMonthly', 'numeric'],
      ['apkCostAnnual', 'numeric'], ['tireCostPerKm', 'numeric'], ['maintenanceCostPerKm', 'numeric'],
      ['parkingMonthly', 'numeric'], ['fridgeCostPerDay', 'numeric'],
    ];
    for (const [col, type] of trailerCostColumns) {
      await client.query(`ALTER TABLE IF EXISTS "trailers" ADD COLUMN IF NOT EXISTS "${col}" ${type}`).catch(() => {});
    }

    // Supplier invoices (Accounts Payable): real due dates and payments, so
    // "overdue payables" is a fact instead of an assumption. Additive only.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "supplier_invoices" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "supplierName" character varying NOT NULL,
        "invoiceNumber" character varying NOT NULL,
        "invoiceDate" date NOT NULL,
        "dueDate" date,
        "currency" character varying NOT NULL DEFAULT 'EUR',
        "netAmount" numeric(12,2) NOT NULL DEFAULT 0,
        "vatAmount" numeric(12,2) NOT NULL DEFAULT 0,
        "totalAmount" numeric(12,2) NOT NULL DEFAULT 0,
        "status" character varying NOT NULL DEFAULT 'open',
        "tripId" uuid,
        "orderId" uuid,
        "expenseId" uuid,
        "documentUrl" character varying,
        "notes" text,
        "createdBy" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_supplier_invoices" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    // Database-level protection against entering the same supplier invoice twice.
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_supplier_invoices_number" ON "supplier_invoices" (COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid), lower("supplierName"), lower("invoiceNumber"))`).catch(() => {});
    await client.query(`CREATE INDEX IF NOT EXISTS "ix_supplier_invoices_due" ON "supplier_invoices" ("dueDate")`).catch(() => {});
    await client.query(`
      CREATE TABLE IF NOT EXISTS "supplier_invoice_payments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "invoiceId" uuid NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "paidAt" TIMESTAMP NOT NULL DEFAULT now(),
        "method" character varying,
        "reference" character varying,
        "createdBy" uuid,
        "createdByName" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_supplier_invoice_payments" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE INDEX IF NOT EXISTS "ix_supplier_invoice_payments_invoice" ON "supplier_invoice_payments" ("invoiceId")`).catch(() => {});

    // Expense attribution: an expense must be linkable to truck, trailer, driver,
    // trip, order and supplier so fleet/trip cost is real, not company-wide only.
    for (const [col, type] of [
      ['truckId', 'uuid'], ['trailerId', 'uuid'], ['driverId', 'uuid'],
      ['tripId', 'uuid'], ['orderId', 'uuid'],
      ['supplierName', 'character varying'], ['supplierInvoiceId', 'uuid'],
      ['vatAmount', 'numeric(12,2)'], ['vatRate', 'numeric(5,2)'], ['vatType', 'character varying'],
      ['fxRate', 'numeric(14,6)'], ['originalCurrency', 'character varying'], ['originalAmount', 'numeric(12,2)'],
    ] as Array<[string, string]>) {
      await client.query(`ALTER TABLE IF EXISTS "expenses" ADD COLUMN IF NOT EXISTS "${col}" ${type}`).catch(() => {});
    }

    // Financial period closing + audit trail + post-closing adjustments.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "finance_periods" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "periodStart" date NOT NULL,
        "periodEnd" date NOT NULL,
        "status" character varying NOT NULL DEFAULT 'closed',
        "closedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "closedBy" uuid,
        "closedByName" character varying,
        "note" text,
        "reopenedAt" TIMESTAMP,
        "reopenedBy" uuid,
        "reopenedByName" character varying,
        "reopenReason" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_finance_periods" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_finance_periods_range" ON "finance_periods" (COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid), "periodStart", "periodEnd")`).catch(() => {});

    await client.query(`
      CREATE TABLE IF NOT EXISTS "finance_audit_log" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "entity" character varying NOT NULL,
        "entityId" character varying,
        "action" character varying NOT NULL,
        "beforeData" jsonb,
        "afterData" jsonb,
        "actorId" uuid,
        "actorName" character varying,
        "reason" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_finance_audit_log" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE INDEX IF NOT EXISTS "ix_finance_audit_created" ON "finance_audit_log" ("createdAt")`).catch(() => {});

    await client.query(`
      CREATE TABLE IF NOT EXISTS "finance_adjustments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "tripId" uuid,
        "orderId" uuid,
        "clientId" uuid,
        "amount" numeric(12,2) NOT NULL,
        "category" character varying NOT NULL DEFAULT 'other',
        "reason" text NOT NULL,
        "periodStart" date,
        "periodEnd" date,
        "createdBy" uuid,
        "createdByName" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_finance_adjustments" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // Employer cost rules for drivers, dated (CAO / contract can change).
    await client.query(`
      CREATE TABLE IF NOT EXISTS "driver_cost_rules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "driverId" uuid,
        "label" character varying NOT NULL,
        "validFrom" date NOT NULL,
        "validTo" date,
        "currency" character varying NOT NULL DEFAULT 'EUR',
        "grossMonthly" numeric(12,2),
        "employerSocialPct" numeric(5,2),
        "pensionPct" numeric(5,2),
        "holidayAllowancePct" numeric(5,2),
        "overtimeMultiplier" numeric(4,2),
        "perDiemPerDay" numeric(10,2),
        "otherMonthly" numeric(12,2),
        "source" character varying,
        "notes" text,
        "createdBy" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_driver_cost_rules" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE INDEX IF NOT EXISTS "ix_driver_cost_rules_valid" ON "driver_cost_rules" ("validFrom", "validTo")`).catch(() => {});

    // Dated commercial pricing rules (one row per key per validity period).
    // The legacy `tariff_settings` JSON is migrated once at startup and stays
    // untouched; offers keep the rule version they were calculated with.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "pricing_rules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "key" character varying(64) NOT NULL,
        "value" numeric(14,4),
        "valueText" character varying(120),
        "unit" character varying(16) NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "validFrom" date NOT NULL,
        "validTo" date,
        "notes" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pricing_rules" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE INDEX IF NOT EXISTS "ix_pricing_rules_lookup" ON "pricing_rules" ("key", "validFrom", "validTo")`).catch(() => {});
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_pricing_rules_key_from" ON "pricing_rules" (COALESCE("companyId"::text, ''), "key", "validFrom")`).catch(() => {});

    // Dated FX rates: a historical transaction is never re-converted at today's rate.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "fx_rates" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "base" character varying(3) NOT NULL,
        "quote" character varying(3) NOT NULL,
        "rate" numeric(14,6) NOT NULL,
        "validFrom" date NOT NULL,
        "source" character varying,
        "createdBy" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_fx_rates" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_fx_rates_pair_date" ON "fx_rates" ("base", "quote", "validFrom")`).catch(() => {});

    // VAT rules per country / operation, dated.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "vat_rules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "country" character varying(2) NOT NULL,
        "operationType" character varying NOT NULL DEFAULT 'transport',
        "rate" numeric(5,2) NOT NULL,
        "reverseCharge" boolean NOT NULL DEFAULT false,
        "deductiblePct" numeric(5,2),
        "validFrom" date NOT NULL,
        "validTo" date,
        "source" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_vat_rules" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_vat_rules_key" ON "vat_rules" ("country", "operationType", "validFrom")`).catch(() => {});

    // Company financial settings: tax rate for net profit, opening cash balance.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "finance_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "currency" character varying NOT NULL DEFAULT 'EUR',
        "taxRatePct" numeric(5,2),
        "openingCashBalance" numeric(14,2),
        "openingCashDate" date,
        "updatedBy" uuid,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_finance_settings" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_finance_settings_company" ON "finance_settings" (COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid))`).catch(() => {});

    // Quote versions: an accepted quote keeps the calculation and rates it had.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "quote_versions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "quoteRequestId" uuid NOT NULL,
        "version" integer NOT NULL,
        "totalAmount" numeric(12,2),
        "currency" character varying NOT NULL DEFAULT 'EUR',
        "validUntil" date,
        "snapshot" jsonb,
        "status" character varying NOT NULL DEFAULT 'draft',
        "createdBy" uuid,
        "createdByName" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_quote_versions" PRIMARY KEY ("id")
      )
    `).catch(() => {});
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_quote_versions_number" ON "quote_versions" ("quoteRequestId", "version")`).catch(() => {});

    // Offer numbering, frozen amounts and the VAT treatment of each version.
    // Every column is added idempotently: existing versions keep working and
    // are lifted into the current snapshot shape when they are printed.
    for (const ddl of [
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "quoteNumber" character varying`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "netAmount" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "vatAmount" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "vatRate" numeric(5,2)`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "grossAmount" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "vatTreatment" character varying`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "rulesVersion" character varying(40)`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "language" character varying(5)`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "acceptedAt" TIMESTAMP`,
      `ALTER TABLE IF EXISTS "quote_versions" ADD COLUMN IF NOT EXISTS "acceptedBy" character varying`,
    ]) {
      await client.query(ddl).catch(() => {});
    }
    // The number belongs to the offer, not to a single revision: v2 of an offer
    // keeps its number, so the same number may repeat across the versions of
    // one quote. Uniqueness is guaranteed where it is allocated (the per-year
    // sequence, and one number per quote request).
    await client.query(`DROP INDEX IF EXISTS "ux_quote_versions_quote_number"`).catch(() => {});
    await client.query(`CREATE INDEX IF NOT EXISTS "ix_quote_versions_quote_number" ON "quote_versions" ("quoteNumber")`).catch(() => {});

    // Per-year sequence behind HC-Q-YYYY-NNNN (atomic, gap-free per year).
    await client.query(`
      CREATE TABLE IF NOT EXISTS "quote_number_seq" (
        "year" integer NOT NULL,
        "lastNumber" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_quote_number_seq" PRIMARY KEY ("year")
      )
    `).catch(() => {});

    // A version is immutable once written: status may change (draft → accepted
    // → superseded), but its frozen amounts, number, rules version and snapshot
    // cannot be rewritten, not even by a manual UPDATE.
    await client.query(`
      CREATE OR REPLACE FUNCTION hap_quote_version_freeze() RETURNS trigger AS $fn$
      BEGIN
        IF NEW."snapshot" IS DISTINCT FROM OLD."snapshot"
           OR NEW."totalAmount" IS DISTINCT FROM OLD."totalAmount"
           OR NEW."netAmount" IS DISTINCT FROM OLD."netAmount"
           OR NEW."vatAmount" IS DISTINCT FROM OLD."vatAmount"
           OR NEW."grossAmount" IS DISTINCT FROM OLD."grossAmount"
           OR NEW."quoteNumber" IS DISTINCT FROM OLD."quoteNumber"
           OR NEW."rulesVersion" IS DISTINCT FROM OLD."rulesVersion" THEN
          RAISE EXCEPTION 'quote version % is immutable', OLD."id";
        END IF;
        -- An accepted offer can be superseded by a newer version, but it can
        -- never be reopened for editing.
        IF OLD."status" = 'accepted' AND NEW."status" NOT IN ('accepted', 'superseded') THEN
          RAISE EXCEPTION 'accepted quote version % cannot be reopened', OLD."id";
        END IF;
        -- A superseded version is history: it can never be accepted again.
        IF OLD."status" = 'superseded' AND NEW."status" <> 'superseded' THEN
          RAISE EXCEPTION 'superseded quote version % cannot change status', OLD."id";
        END IF;
        RETURN NEW;
      END;
      $fn$ LANGUAGE plpgsql
    `).catch(() => {});
    await client.query(`DROP TRIGGER IF EXISTS "trg_quote_versions_freeze" ON "quote_versions"`).catch(() => {});
    await client.query(`CREATE TRIGGER "trg_quote_versions_freeze" BEFORE UPDATE ON "quote_versions" FOR EACH ROW EXECUTE FUNCTION hap_quote_version_freeze()`).catch(() => {});

    // Quote requests keep numeric estimates (never a formatted price string)
    // and the language the customer picked for the offer document.
    for (const ddl of [
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "estimatedPriceAmount" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "estimatedPriceMin" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "estimatedPriceMax" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "quoteLanguage" character varying(5)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "companyId" uuid`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "clientEstimateAmount" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "clientEstimateMin" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "clientEstimateMax" numeric(12,2)`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "estimateSource" character varying`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "priceSource" character varying`,
      `ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "priceRulesVersion" character varying(40)`,
    ]) {
      await client.query(ddl).catch(() => {});
    }

    // Every quote request owns one readable number from the moment it arrives,
    // so the dispatcher sees it before the first PDF exists. Existing quotes
    // inherit the number of their first version; anything left takes the next
    // number of the year from the same sequence.
    await client.query(`ALTER TABLE IF EXISTS "quote_requests" ADD COLUMN IF NOT EXISTS "quoteNumber" character varying`).catch(() => {});
    await client.query(`
      UPDATE quote_requests q
      SET "quoteNumber" = first_version."quoteNumber"
      FROM (
        SELECT DISTINCT ON ("quoteRequestId") "quoteRequestId", "quoteNumber"
        FROM quote_versions
        WHERE "quoteNumber" IS NOT NULL
        ORDER BY "quoteRequestId", version ASC
      ) AS first_version
      WHERE first_version."quoteRequestId" = q.id AND q."quoteNumber" IS NULL
    `).catch(() => {});
    const unnumberedQuotes: Array<{ id: string }> = await client
      .query(`SELECT id FROM quote_requests WHERE "quoteNumber" IS NULL ORDER BY "createdAt" ASC`)
      .then((res: any) => (res?.rows ?? []) as Array<{ id: string }>)
      .catch(() => [] as Array<{ id: string }>);
    for (const row of unnumberedQuotes) {
      try {
        const year = new Date().getUTCFullYear();
        const seq: any = await client.query(
          `INSERT INTO quote_number_seq ("year", "lastNumber") VALUES ($1, 1)
           ON CONFLICT ("year") DO UPDATE SET "lastNumber" = quote_number_seq."lastNumber" + 1
           RETURNING "lastNumber"`,
          [year],
        );
        const number = `HC-Q-${year}-${String(Number(seq?.rows?.[0]?.lastNumber) || 1).padStart(4, '0')}`;
        await client.query(`UPDATE quote_requests SET "quoteNumber" = $2 WHERE id = $1 AND "quoteNumber" IS NULL`, [row.id, number]);
      } catch {
        // A missing number never blocks the boot; findAll assigns one lazily.
      }
    }
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_quote_requests_quote_number" ON "quote_requests" ("quoteNumber") WHERE "quoteNumber" IS NOT NULL`).catch(() => {});

    // Invoices table fixes: ensure id and createdAt defaults and backfill any NULL values
    await client.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "invoices" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()`).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "invoices" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP DEFAULT now()`).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "invoices" ALTER COLUMN "createdAt" SET DEFAULT now()`).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "invoices" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP DEFAULT now()`).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "invoices" ALTER COLUMN "updatedAt" SET DEFAULT now()`).catch(() => {});
    await client.query(`UPDATE "invoices" SET "id" = gen_random_uuid() WHERE "id" IS NULL`).catch(() => {});
    await client.query(`UPDATE "invoices" SET "createdAt" = now() WHERE "createdAt" IS NULL`).catch(() => {});
    await client.query(`UPDATE "invoices" SET "updatedAt" = now() WHERE "updatedAt" IS NULL`).catch(() => {});

    // Ensure invoices.tnasDownloaded is boolean (fixing varchar column mismatch)
    await client.query(`ALTER TABLE IF EXISTS "invoices" ALTER COLUMN "tnasDownloaded" DROP DEFAULT`).catch(() => {});
    await client.query(`
      ALTER TABLE IF EXISTS "invoices" 
      ALTER COLUMN "tnasDownloaded" TYPE boolean 
      USING (
        CASE 
          WHEN "tnasDownloaded"::text IN ('true', 't', '1') THEN true 
          ELSE false 
        END
      )
    `).catch(() => {});
    await client.query(`ALTER TABLE IF EXISTS "invoices" ALTER COLUMN "tnasDownloaded" SET DEFAULT false`).catch(() => {});
    await client.query(`UPDATE "invoices" SET "tnasDownloaded" = false WHERE "tnasDownloaded" IS NULL`).catch(() => {});

    await client.end();
    Logger.log('payments/date + legacy user&driver + invoices id/createdAt/tnasDownloaded ensured', 'DB');
  } catch (err) {
    Logger.error(`pre-flight DB fix skipped: ${(err as Error).message}`, undefined, 'DB');
  }
}

// ---------------------------------------------------------------------------
// Materialize every missing entity table directly from TypeORM metadata, as a
// single CREATE TABLE IF NOT EXISTS per table (outside typedef synchronize's
// transaction), so core tables (clients, trucks, documents, sessions, stops,
// order_stops, planning_*) are RECREATED fully-shaped on live databases - no
// more 'relation "clients" does not exist' breaking cron/login.
// ---------------------------------------------------------------------------
// Deterministic column-ensure pass. synchronize() is intentionally NOT used on
// live databases: it is slow (tens of minutes of retries), non-deterministic in
// ordering, and its DROP-ish behaviors are unsafe. Instead we simply ensure
// every entity column physically exists (ADD COLUMN IF NOT EXISTS, nullable so
// existing rows can never produce "contains null values"), then let the app
// read/write normally. NULLs are backfilled with type-correct defaults so
// NOT-NULL entity columns behave predictably. Indexes/constraints that are
// strictly required are created explicitly (see v7 migration below).
async function ensureEntityColumns(ds: DataSource): Promise<void> {
  const listed = await ds.query(
    `SELECT column_name, table_name FROM information_schema.columns WHERE table_schema='public'`
  ).catch(() => []);
  if (!Array.isArray(listed)) return;
  const byTable = new Map<string, Set<string>>();
  for (const row of listed as Array<{ table_name: string; column_name: string }>) {
    if (!byTable.has(row.table_name)) byTable.set(row.table_name, new Set());
    byTable.get(row.table_name)!.add(row.column_name);
  }
  let added = 0;
  for (const meta of ds.entityMetadatas) {
    const present = byTable.get(meta.tableName);
    if (!present) continue; // table missing -> ensureEntityTables creates it
    for (const col of meta.columns) {
      if (present.has(col.databaseName)) continue;
      const type = pgColType(col);
      if (!type) continue;
      let dflt = '';
      if (col.default !== undefined) {
        const dv = typeof col.default === 'function' ? col.default() : col.default;
        if (typeof dv === 'boolean') dflt = ` DEFAULT ${dv}`;
        else if (typeof dv === 'number') dflt = ` DEFAULT ${dv}`;
        else if (typeof dv === 'string') {
          const s = dv.toLowerCase();
          dflt = /^(current_timestamp|now\(\)|true|false|[0-9]+)$/.test(s) || dv.startsWith('gen_random_uuid') ? ` DEFAULT ${dv}` : ` DEFAULT '${dv}'`;
        }
      }
      // Columns are added nullable on purpose: existing rows can never trigger
      // 'column ... contains null values', and the app never depends on the DB
      // enforcing NOT NULL at write time.
      try {
        await ds.query(`ALTER TABLE "${meta.tableName}" ADD COLUMN IF NOT EXISTS "${col.databaseName}" ${type}${dflt}`);
        Logger.log(`ensured column ${meta.tableName}.${col.databaseName} (${type})`, 'DB');
        added++;
      } catch (err) {
        Logger.error(`ensure failed ${meta.tableName}.${col.databaseName}: ${(err as Error).message}`, undefined, 'DB');
      }
    }
  }
  Logger.log(`entity columns ensured (${added} added)`, 'DB');
}

async function bootstrap() {
  // A local or test process must never reach a production database: .env files
  // carry DATABASE_URL and a plain `node dist/main.js` would migrate it.
  try {
    const target = assertSafeDatabaseTarget();
    Logger.log(`database target accepted: host=${target.host || 'none'} source=${target.source}`, 'DB');
  } catch (error) {
    if (error instanceof UnsafeDatabaseHostError) {
      Logger.error(error.message, undefined, 'DB');
      process.exit(1);
    }
    throw error;
  }
  bootDbDiagnostic();
  await preFlightDbFix();
  const app = await NestFactory.create(AppModule);
  const dataSource = app.get(DataSource);
  await materializeMissingTables(dataSource);
  await ensureEntityColumns(dataSource);
  app.setGlobalPrefix('api');
  (app.getHttpAdapter().getInstance() as express.Express).set('trust proxy', 1);
  
  // Increase JSON payload limit for Base64 image processing (e.g. PDF generation)
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));
  app.use(cookieParser());

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // The public marketing site is a separate deployment and reads its content
  // (TMS counters, served countries, tariffs) from this API from the browser.
  // Its origin was missing here, so the browser dropped every one of those
  // reads and the homepage showed empty counters and a bare map.
  const publicWebsiteUrl = (process.env.PUBLIC_WEBSITE_URL || 'https://exemplary-balance-production-c473.up.railway.app')
    .trim()
    .replace(/\/+$/, '');
  const defaultCorsOrigins: (string | RegExp)[] = [
    'http://localhost:5173',
    'http://localhost:3000',
    /^http:\/\/localhost(:\d+)?$/,
    /^http:\/\/127\.0\.0\.1(:\d+)?$/,
    // Any HapCargo host, so moving the site to a custom domain or a new
    // Railway URL does not silently empty the public pages again.
    /^https:\/\/([a-z0-9-]+\.)*hapcargo\.[a-z]{2,}$/i,
    publicWebsiteUrl,
    'https://hapcargo.ro',
    'https://www.hapcargo.ro',
    'https://haptrans-production.up.railway.app',
    'https://joyful-exploration-production.up.railway.app',
  ];
  if (!/railway\.app$/i.test(publicWebsiteUrl)) {
    defaultCorsOrigins.push(publicWebsiteUrl.replace('://', '://www.'));
  }

  const configuredCorsOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const frontendUrl = process.env.FRONTEND_URL?.trim();
  const corsOrigins: (string | RegExp)[] = [...defaultCorsOrigins, ...configuredCorsOrigins];
  if (frontendUrl && !corsOrigins.includes(frontendUrl)) {
    corsOrigins.push(frontendUrl);
  }

  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    // Lets the TMS read whether an invoice already existed for the order, and
    // the generated file name of a downloaded PDF (offer number, date, client).
    exposedHeaders: ['X-Invoice-Existing', 'Content-Disposition'],
  });
  
  app.use(helmet());
  // Strict rate limit on auth routes (brute-force protection)
  app.use(
    '/api/auth/login',
    rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 30, // max 30 login attempts per IP per 15 min
      // The Origin header is caller-controlled: sending "Origin: http://localhost"
      // used to disable this brute-force budget entirely. Only a genuine
      // loopback socket is exempt, and never in production.
      skip: (req) =>
        process.env.NODE_ENV !== 'production' && isLoopbackAddress(req.socket?.remoteAddress),
      message: 'Prea multe încercări de autentificare. Vă rugăm să așteptați 15 minute.',
    }),
  );

  // Public sign-up must not be usable to mass-create accounts.
  app.use(
    '/api/auth/register',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 5,
      message: 'Prea multe conturi create de pe această adresă. Încercați mai târziu.',
    }),
  );

  // Client portal: a weak invite token must not be brute-forced, and the
  // portal login shares the same protection as the office login.
  app.use(
    '/api/portal-auth/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      message: 'Prea multe încercări de autentificare. Vă rugăm să așteptați 15 minute.',
    }),
  );
  app.use(
    '/api/portal-auth/set-password',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      message: 'Prea multe încercări. Vă rugăm să așteptați 15 minute.',
    }),
  );

  // Rate limit on public tracking route (enumeration protection)
  app.use(
    '/api/track',
    rateLimit({
      windowMs: 60 * 1000, // 1 minute
      max: 30, // max 30 tracking requests per minute
      message: 'Prea multe cereri de urmărire. Vă rugăm să așteptați 1 minut.',
    }),
  );

  // Session renewal must never share the generic API budget. The mobile app
  // renews from the app process and from its background tracking isolate, and
  // it retries after a transient answer. A throttled renewal is
  // indistinguishable from a dead session: the client keeps an expired access
  // token and every screen shows 401 until the driver signs in again.
  app.use(
    '/api/auth/refresh',
    rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      message: 'Too many session renewals. Please retry in a minute.',
    }),
  );

  // General rate limit for all other routes
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      // A driver's app polls trips every 8s and its tracking service every 5s,
      // so a few hundred requests per window are normal usage, not abuse. The
      // strict login and public-tracking limits above still apply.
      max: 3000,
      skip: (req) => (req.path || '').startsWith('/api/auth/refresh'),
      message: 'Too many requests from this IP, please try again later.',
    }),
  );

  app.useWebSocketAdapter(new IoAdapter(app));
  
  const expressApp = app.getHttpAdapter().getInstance();
  // Serve APK directly with connection close to prevent download hanging
  expressApp.get('/uploads/:apkFile', (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const filename = Array.isArray(req.params.apkFile) ? req.params.apkFile[0] : req.params.apkFile;
    if (!filename || !filename.endsWith('.apk')) {
      return next();
    }
    // The published APK is committed under apk/, which the image keeps;
    // uploads/ is excluded from the build and stays as a local fallback.
    const apkPath = [
      join(__dirname, '..', 'apk', filename),
      join(__dirname, '..', 'uploads', filename),
    ].find((candidate) => fs.existsSync(candidate));
    if (apkPath) {
      const stat = fs.statSync(apkPath);
      res.setHeader('Content-Length', stat.size);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Connection', 'close');
      const stream = fs.createReadStream(apkPath);
      stream.pipe(res);
    } else {
      res.status(404).send('APK not found');
    }
  });

  // Serve uploaded files statically at /uploads prefix.
  //
  // Previously any request carrying a non-empty Authorization header was
  // accepted, so "Bearer x" downloaded every uploaded document. The signature
  // is now verified; only the public company logo and the update APKs stay
  // anonymous.
  const uploadsJwt = app.get(JwtService);
  app.use('/uploads', async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    // Allow public access to the company logo for emails and the APK for auto-updates
    if (req.path === '/company-logo.png' || req.path.endsWith('.apk')) {
      return next();
    }
    const headerToken = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const token = headerToken || queryToken;
    if (!token) {
      return res.status(401).send('Unauthorized');
    }
    try {
      const payload: any = await uploadsJwt.verifyAsync(token);
      if (!payload?.sub) return res.status(401).send('Unauthorized');
      (req as any).user = { id: payload.sub, role: payload.role };
    } catch {
      return res.status(401).send('Unauthorized');
    }
    next();
  }, express.static(join(__dirname, '..', 'uploads')));

  const port = process.env.PORT || 3001;

  // ============================================================
  // V7.0 RAW SQL MIGRATION - runs before TypeORM sync
  // Adds all new columns/tables without relying on synchronize
  // ============================================================
  try {
    const dataSource = app.get(DataSource);
    console.log('Starting v7.0 raw SQL migration...');

    // 1. Create companies table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "companies" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying NOT NULL,
        "cui" character varying,
        "address" character varying,
        "timezone" character varying NOT NULL DEFAULT 'Europe/Bucharest',
        "logoUrl" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_companies" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 2. Add companyId to all tables that need it (IF NOT EXISTS)
    await dataSource.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "companyId" uuid`);
    await dataSource.query(`ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "companyId" uuid`);
    await dataSource.query(`ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "discount" numeric(5,2) DEFAULT 0`);
    await dataSource.query(`ALTER TABLE "trucks" ADD COLUMN IF NOT EXISTS "companyId" uuid`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "companyId" uuid`);
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "companyId" uuid`);
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "companyId" uuid`);

    // 3. Add new columns to trips table
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "tripNumber" character varying`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "plannedDeparture" TIMESTAMP`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "actualDeparture" TIMESTAMP`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "plannedArrival" TIMESTAMP`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "actualArrival" TIMESTAMP`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "estimatedProfit" numeric(10,2) DEFAULT 0`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "actualProfit" numeric(10,2) DEFAULT 0`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "locked" boolean NOT NULL DEFAULT false`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "lockedById" uuid`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "version" integer NOT NULL DEFAULT 1`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "trailerId" uuid`);
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "dispatcherId" uuid`);

    // 4. Add new columns to orders table
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "orderNumber" character varying`);
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customerReference" character varying`);
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "internalReference" character varying`);
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "transportType" character varying NOT NULL DEFAULT 'ftl'`);
    // Legacy/imported rows carried names that are not transport types
    // ("dedicated", "ltl", "urgent", ...), which the UI showed as extra types.
    // Collapse them onto the three the wizard offers.
    await dataSource.query(
      `UPDATE "orders" SET "transportType" = 'groupage' WHERE lower(trim("transportType")) IN ('ltl','grupaj','sammelgut','partial','less than truckload','less-than-truckload')`,
    ).catch(() => {});
    await dataSource.query(
      `UPDATE "orders" SET "transportType" = 'express' WHERE lower(trim("transportType")) IN ('expres','urgent')`,
    ).catch(() => {});
    await dataSource.query(
      `UPDATE "orders" SET "transportType" = 'ftl' WHERE lower(trim("transportType")) NOT IN ('ftl','groupage','express')`,
    ).catch(() => {});
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "priority" character varying NOT NULL DEFAULT 'normal'`);
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "currency" character varying`);

    // 5. Handle trip status enum migration
    await dataSource.query(`ALTER TABLE "trips" ALTER COLUMN "status" TYPE VARCHAR USING "status"::text`).catch(() => {});
    await dataSource.query(`UPDATE "trips" SET "status" = 'planning' WHERE "status" IN ('planned','pending')`);
    await dataSource.query(`UPDATE "trips" SET "status" = 'ready' WHERE "status" = 'confirmed'`);
    await dataSource.query(`UPDATE "trips" SET "status" = 'active' WHERE "status" IN ('in_progress','problem')`);
    await dataSource.query(`UPDATE "trips" SET "status" = 'loading' WHERE "status" IN ('unloading','delayed')`);

    // 6. Handle order status enum migration
    await dataSource.query(`ALTER TABLE "orders" ALTER COLUMN "status" TYPE VARCHAR USING "status"::text`).catch(() => {});
    await dataSource.query(`UPDATE "orders" SET "status" = 'draft' WHERE "status" = 'unassigned'`);
    await dataSource.query(`UPDATE "orders" SET "status" = 'in_transit' WHERE "status" = 'picked_up'`);
    await dataSource.query(`UPDATE "orders" SET "status" = 'closed' WHERE "status" = 'invoiced'`);

    // 7. Create trailers table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "trailers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "plateNumber" character varying NOT NULL,
        "type" character varying NOT NULL DEFAULT 'standard',
        "brand" character varying,
        "year" integer,
        "payloadCapacityWeight" numeric(10,2),
        "payloadCapacityPallets" integer,
        "status" character varying NOT NULL DEFAULT 'active',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_trailers_plate" UNIQUE ("plateNumber"),
        CONSTRAINT "PK_trailers" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 8. Create cargo_items table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "cargo_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "orderId" uuid,
        "unit" character varying NOT NULL DEFAULT 'pallet',
        "description" character varying NOT NULL,
        "weightKg" numeric(10,2),
        "volumeCbm" numeric(10,2),
        "lengthCm" numeric(10,2),
        "widthCm" numeric(10,2),
        "heightCm" numeric(10,2),
        "quantity" integer NOT NULL DEFAULT 1,
        "stackable" boolean NOT NULL DEFAULT false,
        "fragile" boolean NOT NULL DEFAULT false,
        "adrClass" character varying,
        "unNumber" character varying,
        "requiresTemperatureControl" boolean NOT NULL DEFAULT false,
        "temperatureMin" numeric(5,2),
        "temperatureMax" numeric(5,2),
        "insuredValue" numeric(10,2),
        "currency" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cargo_items" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 9. Create order_stops table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "order_stops" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "orderId" uuid,
        "type" character varying NOT NULL DEFAULT 'pickup',
        "sequence" integer NOT NULL DEFAULT 1,
        "address" character varying NOT NULL,
        "companyName" character varying,
        "country" character varying,
        "latitude" numeric(10,6),
        "longitude" numeric(10,6),
        "contactPerson" character varying,
        "phone" character varying,
        "scheduledFrom" TIMESTAMP,
        "scheduledTo" TIMESTAMP,
        "reference" character varying,
        "notes" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_order_stops" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 10. Create client_locations table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "client_locations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "clientId" uuid,
        "name" character varying NOT NULL,
        "address" character varying NOT NULL,
        "latitude" numeric(10,6),
        "longitude" numeric(10,6),
        "country" character varying,
        "contactPerson" character varying,
        "phone" character varying,
        "timeZone" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_client_locations" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 11. Add new columns to documents table
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "documentType" character varying DEFAULT 'other'`);
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "verified" boolean NOT NULL DEFAULT false`);
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "verifiedById" uuid`);
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "uploadedAt" TIMESTAMP DEFAULT now()`);
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "stopTaskId" uuid`).catch(() => {});
    await dataSource.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "type" character varying`).catch(() => {});
    // Backfill type from documentType for existing documents
    await dataSource.query(`UPDATE "documents" SET "type" = "documentType" WHERE "type" IS NULL`).catch(() => {});

    // 12. Create stops table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "stops" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tripId" uuid,
        "sequence" integer NOT NULL DEFAULT 1,
        "type" character varying NOT NULL DEFAULT 'pickup',
        "address" character varying NOT NULL,
        "companyName" character varying,
        "country" character varying,
        "latitude" numeric(10,6),
        "longitude" numeric(10,6),
        "contactPerson" character varying,
        "phone" character varying,
        "scheduledArrival" TIMESTAMP,
        "scheduledDeparture" TIMESTAMP,
        "actualArrival" TIMESTAMP,
        "actualDeparture" TIMESTAMP,
        "status" character varying NOT NULL DEFAULT 'pending',
        "notes" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_stops" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 13. Create stop_tasks table if it doesn't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "stop_tasks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "stopId" uuid,
        "orderId" uuid,
        "type" character varying NOT NULL DEFAULT 'load',
        "status" character varying NOT NULL DEFAULT 'pending',
        "notes" character varying,
        "completedAt" TIMESTAMP,
        "completedById" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_stop_tasks" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 14. Create telematics tables if they don't exist
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "telematics_devices" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "truck_id" varchar,
        "provider" varchar(50) NOT NULL DEFAULT 'test_simulator',
        "provider_device_id" varchar(100),
        "external_vehicle_id" varchar(100),
        "device_type" varchar(50) NOT NULL DEFAULT 'OBD_FMS',
        "status" varchar(20) NOT NULL DEFAULT 'active',
        "connection_status" varchar(30) NOT NULL DEFAULT 'NOT_CONFIGURED',
        "credentials_encrypted" text,
        "last_seen_at" TIMESTAMP WITH TIME ZONE,
        "last_latitude" double precision,
        "last_longitude" double precision,
        "last_speed" double precision,
        "last_heading" double precision,
        "last_odometer" double precision,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_telematics_devices" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "tachographs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "truck_id" varchar,
        "telematics_device_id" varchar,
        "provider" varchar(50) NOT NULL DEFAULT 'test_simulator',
        "external_id" varchar(100),
        "brand" varchar(50) NOT NULL DEFAULT 'VDO',
        "model" varchar(50) NOT NULL DEFAULT 'DTCO 4.1b',
        "serial_number" varchar(100),
        "firmware_version" varchar(50) NOT NULL DEFAULT 'v4.1.02',
        "generation" varchar(30) NOT NULL DEFAULT 'GEN2_SMART_2',
        "status" varchar(20) NOT NULL DEFAULT 'active',
        "last_sync_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tachographs" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "driver_tachograph_cards" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "driver_id" varchar,
        "card_number" varchar(50) NOT NULL,
        "card_issuer" varchar(50) NOT NULL DEFAULT 'ARR / RDW',
        "issue_date" date,
        "expiry_date" date,
        "status" varchar(20) NOT NULL DEFAULT 'valid',
        "last_sync_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_driver_tachograph_cards" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "vehicle_live_state" (
        "truck_id" varchar NOT NULL,
        "driver_id" varchar,
        "trip_id" varchar,
        "latitude" double precision NOT NULL DEFAULT 51.5074,
        "longitude" double precision NOT NULL DEFAULT 0.1278,
        "speed" double precision NOT NULL DEFAULT 0,
        "heading" double precision NOT NULL DEFAULT 0,
        "odometer" double precision NOT NULL DEFAULT 0,
        "country" varchar(10) NOT NULL DEFAULT 'NL',
        "current_activity" varchar(30) NOT NULL DEFAULT 'REST',
        "connection_status" varchar(30) NOT NULL DEFAULT 'LIVE',
        "last_provider_update" TIMESTAMP WITH TIME ZONE,
        "last_haptrans_update" TIMESTAMP WITH TIME ZONE,
        "eta" TIMESTAMP WITH TIME ZONE,
        "eta_status" varchar(30) NOT NULL DEFAULT 'ON_TIME',
        "route_progress" double precision NOT NULL DEFAULT 0,
        "distance_remaining" double precision NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_vehicle_live_state" PRIMARY KEY ("truck_id")
      )
    `).catch(() => {});

    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "tachograph_live_state" (
        "truck_id" varchar NOT NULL,
        "driver_id" varchar,
        "tachograph_id" varchar,
        "current_activity" varchar(30) NOT NULL DEFAULT 'REST',
        "driving_time_today" integer NOT NULL DEFAULT 0,
        "driving_time_remaining" integer NOT NULL DEFAULT 32400,
        "weekly_driving_time" integer NOT NULL DEFAULT 0,
        "weekly_driving_time_remaining" integer NOT NULL DEFAULT 201600,
        "break_time" integer NOT NULL DEFAULT 0,
        "break_required_in" integer NOT NULL DEFAULT 16200,
        "daily_rest_remaining" integer NOT NULL DEFAULT 39600,
        "working_time" integer NOT NULL DEFAULT 0,
        "availability_time" integer NOT NULL DEFAULT 0,
        "rest_time" integer NOT NULL DEFAULT 0,
        "speed" double precision NOT NULL DEFAULT 0,
        "odometer" double precision NOT NULL DEFAULT 0,
        "country" varchar(10) NOT NULL DEFAULT 'NL',
        "source" varchar(50) NOT NULL DEFAULT 'test_simulator',
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tachograph_live_state" PRIMARY KEY ("truck_id")
      )
    `).catch(() => {});

    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "tachograph_activity_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "truck_id" varchar,
        "driver_id" varchar,
        "trip_id" varchar,
        "activity" varchar(30) NOT NULL,
        "start_time" TIMESTAMP WITH TIME ZONE NOT NULL,
        "end_time" TIMESTAMP WITH TIME ZONE,
        "duration" integer NOT NULL DEFAULT 0,
        "latitude" double precision,
        "longitude" double precision,
        "source" varchar(50) NOT NULL DEFAULT 'telematics_sync',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tachograph_activity_events" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    console.log('v7.0 raw SQL migration completed successfully!');

    // 15. payments.date - entity was extended after legacy rows existed, so a
    // NOT NULL column can never be added by TypeORM synchronize on live data.
    // Add it nullable and backfill from createdAt, then leave it as-is.
    await dataSource.query(`ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "date" date`);
    await dataSource.query(`UPDATE "payments" SET "date" = "createdAt"::date WHERE "date" IS NULL`);

    // 16. Ensure the planning module's base table exists before TypeORM
    // migrations run, so the audit migration (ADD COLUMN IF NOT EXISTS / guarded
    // FK) cannot crash on a partially recreated database.
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "planning_actions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "userId" uuid,
        "truckId" uuid,
        "routePlanId" uuid,
        "action" character varying NOT NULL,
        "undoData" jsonb,
        "beforeState" jsonb,
        "afterState" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_planning_actions" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 17. Drop & Hook events
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "drop_hook_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "type" character varying(10) NOT NULL,
        "trailerId" uuid NOT NULL,
        "truckId" uuid,
        "driverId" uuid,
        "tripId" uuid,
        "locationName" character varying NOT NULL,
        "address" character varying,
        "latitude" numeric(10,6),
        "longitude" numeric(10,6),
        "eventTime" TIMESTAMP NOT NULL,
        "notes" text,
        "performedBy" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_drop_hook_events" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 18. Cross-dock transfers
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "cross_dock_transfers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "companyId" uuid,
        "orderId" uuid NOT NULL,
        "inboundTripId" uuid,
        "outboundTripId" uuid,
        "facilityName" character varying NOT NULL,
        "facilityAddress" character varying,
        "latitude" numeric(10,6),
        "longitude" numeric(10,6),
        "cargoDescription" character varying,
        "pallets" integer,
        "weightKg" numeric(10,2),
        "volumeCbm" numeric(10,2),
        "ldm" numeric(10,2),
        "status" character varying NOT NULL DEFAULT 'planned',
        "inboundEta" TIMESTAMP,
        "outboundEta" TIMESTAMP,
        "transferredAt" TIMESTAMP,
        "responsibleUser" character varying,
        "notes" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cross_dock_transfers" PRIMARY KEY ("id")
      )
    `).catch(() => {});

    // 19. Schema updates for trailers, cargo_items, and trips
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "isDropped" boolean DEFAULT false`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "dropLocation" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "dropLat" numeric(10,6)`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "dropLng" numeric(10,6)`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "droppedAt" TIMESTAMP`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "currentTripId" uuid`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "currentTruckId" uuid`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trailers" ADD COLUMN IF NOT EXISTS "features" text`).catch(() => {});

    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "properShippingName" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "packingGroup" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "tunnelRestrictionCode" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "transportCategory" integer`).catch(() => {});
    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "limitedQuantity" boolean DEFAULT false`).catch(() => {});
    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "exceptedQuantity" boolean DEFAULT false`).catch(() => {});
    await dataSource.query(`ALTER TABLE "cargo_items" ADD COLUMN IF NOT EXISTS "environmentalHazard" boolean DEFAULT false`).catch(() => {});

    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "fleetType" character varying DEFAULT 'own_fleet'`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierName" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierContact" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierPhone" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierEmail" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierRate" numeric(10,2)`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierCurrency" character varying DEFAULT 'EUR'`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierReference" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierStatus" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierTruckPlate" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierTrailerPlate" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierDriverName" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierDriverPhone" character varying`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierNotes" text`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierDocumentsValid" boolean DEFAULT true`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carrierInsuranceExpiry" date`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "tollStatus" character varying DEFAULT 'not_calculated'`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "tollCountries" text`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "trafficDelayMinutes" integer DEFAULT 0`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "trafficStatus" character varying DEFAULT 'normal'`).catch(() => {});
    await dataSource.query(`ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "hasOpenIncident" boolean NOT NULL DEFAULT false`).catch(() => {});
    await dataSource.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "hasOpenIncident" boolean NOT NULL DEFAULT false`).catch(() => {});

    // NOW run explicit TypeORM migrations (non-destructive, idempotent).
    // Only one instance may migrate at a time; a session-level advisory lock on
    // a dedicated connection is held for the whole migration run.
    const migrationLock = dataSource.createQueryRunner();
    await migrationLock.connect();
    await migrationLock.query(`SELECT pg_advisory_lock(hashtext('hapcargo:typeorm-migrations'))`);
    try {
      await dataSource.runMigrations();
      console.log('TypeORM migrations completed.');
    } finally {
      await migrationLock.query(`SELECT pg_advisory_unlock(hashtext('hapcargo:typeorm-migrations'))`).catch(() => {});
      await migrationLock.release().catch(() => {});
    }
  } catch (err) {
    // A missing required schema is not a degraded state: refuse to serve and
    // let the platform mark this deployment unhealthy.
    console.error('Required database migration failed; refusing to start:', err?.message || err);
    await app.close().catch(() => {});
    process.exitCode = 1;
    process.exit(1);
  }

  // Bind address is overridable so local verification stays on loopback;
  // deployments keep listening on all interfaces by default.
  await app.listen(port, process.env.HOST || '0.0.0.0');
  // Seed admin user on first run
  try {
    const authService = app.get(AuthService);
    await authService.seedAdmin();
  } catch (err) {
    console.error('SeedAdmin failed (non-fatal):', err.message);
  }
  console.log(`🚀 HapCargo Server running on http://localhost:${port}/api`);
}
bootstrap();
