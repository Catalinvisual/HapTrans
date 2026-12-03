import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PricingRuleRow,
  ResolvedPricingRules,
  RuleInput,
  RuleValidationError,
  buildLegacyMigrationRows,
  day,
  resolvePricingRules,
  todayIso,
  validateRuleInput,
  LEGACY_SETTING_BY_RULE,
} from './pricing-rules.logic';
import { PRICING_RULE_BY_KEY, PRICING_RULE_DEFS } from './pricing-rule-defs';

const TABLE = 'pricing_rules';

function previousDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Repository + resolver for dated commercial pricing rules.
 *
 * One catalogue (`pricing-rule-defs.ts`), one resolver (`resolvePricingRules`)
 * and one version fingerprint, so the website, the TMS and the quote generator
 * can never read different tariffs for the same trip.
 */
@Injectable()
export class PricingRulesService implements OnModuleInit {
  private readonly logger = new Logger(PricingRulesService.name);

  constructor(private readonly dataSource: DataSource) {}

  /** Move existing tariff_settings into dated rules, once, without overwriting. */
  async onModuleInit() {
    try {
      const result = await this.migrateLegacy();
      if (result.inserted > 0) {
        this.logger.log(`Migrated ${result.inserted} legacy tariff settings into ${TABLE}`);
      }
    } catch (err) {
      // The app must still start if the migration cannot run; resolve() then
      // falls back to the legacy JSON, never to invented defaults.
      this.logger.warn(`Pricing rules migration skipped: ${(err as Error).message}`);
    }
  }

  async list(companyId?: string | null): Promise<PricingRuleRow[]> {
    const params: string[] = [];
    let where = '"companyId" IS NULL';
    if (companyId) {
      params.push(companyId);
      where = `("companyId" IS NULL OR "companyId" = $1::uuid)`;
    }
    const rows = await this.dataSource.query(
      `SELECT id, "companyId" AS "companyId", key, value::float AS value, "valueText",
              unit, enabled, "validFrom", "validTo", notes
       FROM ${TABLE} WHERE ${where}
       ORDER BY key, "validFrom" DESC`,
      params,
    );
    return (rows || []).map((row: any) => ({
      ...row,
      value: row.value === null || row.value === undefined ? null : Number(row.value),
      validFrom: day(row.validFrom),
      validTo: row.validTo ? day(row.validTo) : null,
    }));
  }

  /**
   * Rules valid on a date, plus the legacy-shaped settings the Pricing Engine
   * consumes. Falls back to the stored `tariff_settings` JSON only when the
   * table is missing or empty (rollout safety), and says so in `source`.
   */
  async resolve(date?: string, companyId?: string | null): Promise<ResolvedPricingRules> {
    const onDate = date ? day(date) : todayIso();
    try {
      const rows = await this.list(companyId);
      if (rows.length) return resolvePricingRules(rows, onDate, 'database');
    } catch (err) {
      this.logger.warn(`Reading ${TABLE} failed, using stored tariff settings: ${(err as Error).message}`);
    }
    return this.resolveFromLegacy(onDate);
  }

  private async resolveFromLegacy(date: string): Promise<ResolvedPricingRules> {
    let stored: Record<string, any> | null = null;
    try {
      const cms = await this.dataSource.query(
        `SELECT "value" FROM website_cms WHERE "key" = 'tariff_settings'`,
      );
      const raw = cms?.[0]?.value;
      stored = typeof raw === 'string' ? JSON.parse(raw) : raw ?? null;
    } catch {
      stored = null;
    }
    // Existing keys migrate with their stored value; only a company without any
    // stored settings gets the catalogue defaults.
    const rows = buildLegacyMigrationRows(stored, new Set(), date);
    return resolvePricingRules(rows, date, 'legacy_fallback');
  }

  async migrateLegacy(): Promise<{ inserted: number; skipped?: string }> {
    let existing: PricingRuleRow[] = [];
    try {
      existing = await this.list();
    } catch {
      return { inserted: 0, skipped: 'pricing_rules table not available' };
    }
    let stored: Record<string, any> | null = null;
    try {
      const cms = await this.dataSource.query(
        `SELECT "value" FROM website_cms WHERE "key" = 'tariff_settings'`,
      );
      const raw = cms?.[0]?.value;
      stored = typeof raw === 'string' ? JSON.parse(raw) : raw ?? null;
    } catch {
      stored = null;
    }
    const rows = buildLegacyMigrationRows(stored, new Set(existing.map((r) => r.key)), todayIso());
    for (const row of rows) {
      await this.insert(row);
    }
    return { inserted: rows.length };
  }

  /**
   * Saves a batch of rules. A new version is inserted with its `validFrom`; the
   * previous open-ended rule is closed the day before so periods never overlap
   * and history is preserved. An invalid batch writes nothing.
   */
  async save(inputs: RuleInput[], user?: any): Promise<{
    success: boolean;
    inserted: number;
    errors: RuleValidationError[];
  }> {
    if (!Array.isArray(inputs) || !inputs.length) {
      return {
        success: false,
        inserted: 0,
        errors: [{ key: '', field: 'key', message: 'no rules submitted' }],
      };
    }
    const existing = await this.list();
    const errors: RuleValidationError[] = [];
    const prepared: Array<RuleInput & { validFrom: string; replaceId?: string | null }> = [];
    // A new version closes the previous open-ended period the day before it
    // starts. The closure is simulated for validation and only written once
    // the whole batch is valid, so a rejected batch changes nothing.
    const snapshot = existing.map((row) => ({ ...row }));
    const closures = new Map<string, string>();

    for (const input of inputs) {
      if (!PRICING_RULE_BY_KEY[input?.key]) {
        errors.push(...validateRuleInput({ ...input, validFrom: todayIso() }, snapshot));
        continue;
      }
      const validFrom = input?.validFrom ? day(input.validFrom) : todayIso();
      const cutoff = previousDay(validFrom);
      // A rule that already starts on this same day is replaced in place: a
      // correction made the day it was written must not overlap itself.
      let replaceId: string | null = null;
      for (let i = snapshot.length - 1; i >= 0; i -= 1) {
        const row = snapshot[i];
        if (row.key !== input.key || row.validTo !== null) continue;
        if (day(row.validFrom) < validFrom) {
          row.validTo = cutoff;
          closures.set(row.id!, cutoff);
        } else if (day(row.validFrom) === validFrom) {
          replaceId = row.id!;
          snapshot.splice(i, 1);
        }
      }
      const ruleErrors = validateRuleInput({ ...input, validFrom }, snapshot);
      if (ruleErrors.length) {
        errors.push(...ruleErrors);
        continue;
      }
      prepared.push({ ...input, validFrom, replaceId });
    }

    if (errors.length) return { success: false, inserted: 0, errors };

    for (const [id, validTo] of closures) {
      await this.closeRule(id, validTo);
    }

    let inserted = 0;
    for (const rule of prepared) {
      const def = PRICING_RULE_BY_KEY[rule.key];
      const unit = rule.unit || def.unit;
      const isModes = unit === 'modes';
      const value = isModes ? null : Number(rule.value);
      const valueText = isModes ? String(rule.valueText ?? '').trim() : null;
      const enabled = rule.enabled !== false;
      const notes = rule.notes ?? (user?.email ? `saved by ${user.email}` : null);
      if (rule.replaceId) {
        await this.dataSource.query(
          `UPDATE ${TABLE} SET value = $1, "valueText" = $2, unit = $3, enabled = $4, notes = $5, "updatedAt" = now()
           WHERE id = $6::uuid`,
          [value, valueText, unit, enabled, notes, rule.replaceId],
        );
      } else {
        await this.dataSource.query(
          `INSERT INTO ${TABLE} (key, value, "valueText", unit, enabled, "validFrom", "validTo", notes)
           VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8) RETURNING id`,
          [
            rule.key,
            value,
            valueText,
            unit,
            enabled,
            rule.validFrom,
            rule.validTo ? day(rule.validTo) : null,
            notes,
          ],
        );
      }
      inserted += 1;
    }
    return { success: true, inserted, errors: [] };
  }

  /** Legacy-shaped settings for a date (used by the public settings endpoint). */
  async settingsFor(date?: string, companyId?: string | null): Promise<Record<string, any>> {
    const resolved = await this.resolve(date, companyId);
    return resolved.settings;
  }

  private async closeRule(id: string, validTo: string) {
    await this.dataSource.query(
      `UPDATE ${TABLE} SET "validTo" = $1::date, "updatedAt" = now() WHERE id = $2::uuid`,
      [validTo, id],
    );
  }

  private async insert(row: {
    key: string; value: number | null; valueText: string | null; unit: string;
    enabled: boolean; validFrom: string;
  }) {
    await this.dataSource.query(
      `INSERT INTO ${TABLE} (key, value, "valueText", unit, enabled, "validFrom")
       VALUES ($1, $2, $3, $4, $5, $6::date)`,
      [row.key, row.value, row.valueText, row.unit, row.enabled, row.validFrom],
    );
  }
}

export const PRICING_RULE_KEYS = PRICING_RULE_DEFS.map((d) => d.key);
export { LEGACY_SETTING_BY_RULE };
