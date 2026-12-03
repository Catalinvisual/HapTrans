import { createHash } from 'crypto';
import { PRICING_RULE_DEFS, PRICING_RULE_BY_KEY, PricingRuleDef } from './pricing-rule-defs';

export interface PricingRuleRow {
  id?: string;
  key: string;
  value: number | string | null;
  valueText?: string | null;
  unit: string;
  enabled: boolean;
  validFrom: string;
  validTo?: string | null;
  companyId?: string | null;
  notes?: string | null;
}

export type RuleState = 'active' | 'disabled' | 'unconfigured';

export interface ResolvedRule {
  key: string;
  unit: string;
  state: RuleState;
  value: number | null;
  valueText: string | null;
  enabled: boolean;
  validFrom: string | null;
  validTo: string | null;
  id: string | null;
}

export interface ResolvedPricingRules {
  date: string;
  /** Legacy-shaped settings the Pricing Engine consumes (single source). */
  settings: Record<string, any>;
  /** Quote rules (validity, payment terms) used by the Quote Generator. */
  quote: { validityDays: number | null; paymentTermsDays: number | null };
  rules: ResolvedRule[];
  states: Record<string, RuleState>;
  version: string;
  missingRequired: string[];
  unconfigured: string[];
  disabled: string[];
  source: 'database' | 'legacy_fallback';
}

/** Rule → legacy settings field the Pricing Engine reads. */
export const LEGACY_SETTING_BY_RULE: Record<string, string> = {
  base_rate_per_km: 'minPricePerKm',
  default_margin_pct: 'profitMarginPercent',
  handling_fee: 'handlingFee',
  handling_applies_to: 'handlingAppliesTo',
  fuel_surcharge_pct: 'fuelSurchargePercent',
  weight_surcharge_pct: 'weightSurchargePercent',
  weight_threshold_kg: 'weightThresholdKg',
  pallet_factor_0_5: 'palletFactorSmall',
  pallet_factor_6_15: 'palletFactorMedium',
  pallet_factor_16_33: 'palletFactorFull',
  adr_fee: 'adrSurchargeFee',
  frigo_fee: 'frigoSurchargeFee',
  urgent_fee: 'urgentSurchargeFee',
  tail_lift_fee: 'tailLiftSurchargeFee',
  night_fee: 'nightSurchargeFee',
  weekend_fee: 'weekendSurchargeFee',
  holiday_fee: 'holidaySurchargeFee',
  min_price_per_km: 'minPricePerKmFloor',
  min_trip_price: 'minTripPrice',
};

// PostgreSQL returns `date` columns as Date objects at local midnight, so a
// plain String().slice(0, 10) would yield "Thu Dec 03" and every rule would look
// out of range. Format Date values locally; keep strings as they are.
export const day = (value: string | Date | null | undefined): string => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const date = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${date}`;
  }
  return String(value ?? '').slice(0, 10);
};

export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isRuleValidOn(row: PricingRuleRow, date: string): boolean {
  const from = day(row.validFrom);
  const to = row.validTo ? day(row.validTo) : null;
  return from <= date && (to === null || to >= date);
}

/** The rule in force for a key on a date: latest validFrom wins. */
export function selectRuleForDate(rows: PricingRuleRow[], key: string, date: string): PricingRuleRow | null {
  const candidates = rows
    .filter((row) => row.key === key && isRuleValidOn(row, date))
    .sort((a, b) => day(b.validFrom).localeCompare(day(a.validFrom)));
  return candidates[0] || null;
}

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Stable fingerprint of the rules that produced a price. */
export function rulesVersion(rules: PricingRuleRow[]): string {
  const payload = rules
    .map((r) => [r.key, String(r.value ?? ''), String(r.valueText ?? ''), r.enabled ? 1 : 0, day(r.validFrom), r.validTo ? day(r.validTo) : null].join(':'))
    .sort()
    .join('|');
  return createHash('sha1').update(payload).digest('hex').slice(0, 12);
}

export function resolvePricingRules(
  rows: PricingRuleRow[],
  date: string = todayIso(),
  source: ResolvedPricingRules['source'] = 'database',
): ResolvedPricingRules {
  const settings: Record<string, any> = {};
  const rules: ResolvedRule[] = [];
  const states: Record<string, RuleState> = {};
  const missingRequired: string[] = [];
  const unconfigured: string[] = [];
  const disabled: string[] = [];
  const activeRows: PricingRuleRow[] = [];

  for (const def of PRICING_RULE_DEFS) {
    const row = selectRuleForDate(rows, def.key, date);
    const legacy = LEGACY_SETTING_BY_RULE[def.key];
    const state: RuleState = !row ? 'unconfigured' : row.enabled ? 'active' : 'disabled';
    states[def.key] = state;
    if (state === 'unconfigured') unconfigured.push(def.key);
    if (state === 'disabled') disabled.push(def.key);
    if (!row) {
      rules.push({
        key: def.key, unit: def.unit, state, value: null, valueText: null,
        enabled: false, validFrom: null, validTo: null, id: null,
      });
      if (def.required) missingRequired.push(def.key);
      continue;
    }
    activeRows.push(row);
    const value = numeric(row.value);
    const valueText = row.valueText ?? null;
    rules.push({
      key: def.key, unit: def.unit, state,
      value: state === 'active' ? value : null,
      valueText: state === 'active' ? valueText : null,
      enabled: row.enabled,
      validFrom: day(row.validFrom),
      validTo: row.validTo ? day(row.validTo) : null,
      id: row.id ?? null,
    });
    if (state !== 'active' || !legacy) {
      if (state === 'disabled' && def.required) missingRequired.push(def.key);
      continue;
    }
    if (def.required && def.unit !== 'modes' && value === null) {
      missingRequired.push(def.key);
      continue;
    }
    if (legacy) {
      settings[legacy] = def.unit === 'modes' ? valueText : value;
    }
  }

  const activeValue = (key: string): number | null => {
    const rule = rules.find((r) => r.key === key);
    return rule && rule.state === 'active' ? numeric(rule.value) : null;
  };

  return {
    date,
    settings,
    quote: {
      validityDays: activeValue('quote_validity_days'),
      paymentTermsDays: activeValue('payment_terms_days'),
    },
    rules,
    states,
    version: rulesVersion(activeRows),
    missingRequired,
    unconfigured,
    disabled,
    source,
  };
}

export interface RuleValidationError {
  key: string;
  field: 'key' | 'value' | 'unit' | 'enabled' | 'validFrom' | 'validTo' | 'overlap';
  message: string;
}

export interface RuleInput {
  key: string;
  value?: number | string | null;
  valueText?: string | null;
  unit?: string;
  enabled?: boolean;
  validFrom?: string;
  validTo?: string | null;
  notes?: string | null;
}

function overlaps(a: { validFrom: string; validTo?: string | null }, b: { validFrom: string; validTo?: string | null }): boolean {
  const aFrom = day(a.validFrom);
  const aTo = a.validTo ? day(a.validTo) : '9999-12-31';
  const bFrom = day(b.validFrom);
  const bTo = b.validTo ? day(b.validTo) : '9999-12-31';
  return aFrom <= bTo && bFrom <= aTo;
}

/** Validates one rule against the catalogue and the existing history. */
export function validateRuleInput(
  input: RuleInput,
  existing: PricingRuleRow[] = [],
): RuleValidationError[] {
  const errors: RuleValidationError[] = [];
  const def: PricingRuleDef | undefined = PRICING_RULE_BY_KEY[input?.key];
  if (!def) {
    return [{ key: String(input?.key ?? ''), field: 'key', message: 'unknown rule key' }];
  }
  const validFrom = input.validFrom ? day(input.validFrom) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) {
    errors.push({ key: def.key, field: 'validFrom', message: 'validFrom must be a date (YYYY-MM-DD)' });
  }
  if (input.validTo) {
    const validTo = day(input.validTo);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validTo)) {
      errors.push({ key: def.key, field: 'validTo', message: 'validTo must be a date (YYYY-MM-DD)' });
    } else if (validFrom && validTo < validFrom) {
      errors.push({ key: def.key, field: 'validTo', message: 'validTo cannot be before validFrom' });
    }
  }
  if (input.unit && input.unit !== def.unit) {
    errors.push({ key: def.key, field: 'unit', message: `unit must be ${def.unit}` });
  }
  if (def.unit === 'modes') {
    const modes = String(input.valueText ?? '').trim();
    const allowed = ['ftl', 'groupage', 'express', 'all'];
    if (!modes) errors.push({ key: def.key, field: 'value', message: 'mode selection is required' });
    else if (!modes.split(',').every((m) => allowed.includes(m.trim()))) {
      errors.push({ key: def.key, field: 'value', message: `modes must be one of ${allowed.join(', ')}` });
    }
  } else {
    const value = numeric(input.value);
    if (value === null) {
      errors.push({ key: def.key, field: 'value', message: 'a numeric value is required' });
    } else {
      if (def.min !== undefined && value < def.min) {
        errors.push({ key: def.key, field: 'value', message: `value must be at least ${def.min}` });
      }
      if (def.max !== undefined && value > def.max) {
        errors.push({ key: def.key, field: 'value', message: `value must be at most ${def.max}` });
      }
    }
  }
  if (validFrom) {
    const clash = existing.some((row) => row.key === def.key && overlaps(row, { validFrom, validTo: input.validTo }));
    if (clash) {
      errors.push({ key: def.key, field: 'overlap', message: 'another rule for this key is valid in the same period' });
    }
  }
  return errors;
}

/**
 * Rows to insert when moving the legacy `tariff_settings` JSON into dated
 * rules. Existing keys are never touched, so a company's custom values are
 * preserved; a key that was absent stays unconfigured instead of becoming a
 * default or a zero.
 */
export function buildLegacyMigrationRows(
  legacyJson: Record<string, any> | null,
  existingKeys: Set<string>,
  date: string = todayIso(),
): Array<{ key: string; value: number | null; valueText: string | null; unit: string; enabled: boolean; validFrom: string }> {
  const rows: Array<{ key: string; value: number | null; valueText: string | null; unit: string; enabled: boolean; validFrom: string }> = [];
  for (const def of PRICING_RULE_DEFS) {
    if (existingKeys.has(def.key)) continue;
    let raw: unknown;
    if (legacyJson) {
      raw = def.legacyKey ? legacyJson[def.legacyKey] : legacyJson[def.key];
      if (def.key === 'handling_applies_to' && raw === undefined) raw = legacyJson.handlingAppliesTo;
      // A rule introduced after the legacy JSON was written has no stored value
      // to preserve; it is seeded with its documented default so behaviour does
      // not change. Existing legacy values are never overwritten.
      if (raw === undefined && !def.legacyKey) raw = def.defaultValue;
    } else {
      raw = def.defaultValue;
    }
    if (raw === undefined || raw === null || raw === '') continue;
    if (def.unit === 'modes') {
      rows.push({
        key: def.key, value: null, valueText: String(raw), unit: def.unit,
        enabled: true, validFrom: date,
      });
    } else {
      const value = numeric(raw);
      if (value === null) continue;
      rows.push({
        key: def.key, value, valueText: null, unit: def.unit,
        enabled: true, validFrom: date,
      });
    }
  }
  return rows;
}
