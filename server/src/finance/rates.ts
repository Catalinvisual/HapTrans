// ---------------------------------------------------------------------------
// Dated financial rules: driver employer cost, VAT, FX and toll estimation.
//
// Pure functions only. Every function states what it could not compute instead
// of returning a silent zero, and every rule carries the date it applies from.
// ---------------------------------------------------------------------------

import { num, round2 } from '../analytics/analytics.utils';

export interface DriverCostRuleInput {
  currency?: string | null;
  grossMonthly?: number | string | null;
  employerSocialPct?: number | string | null;
  pensionPct?: number | string | null;
  holidayAllowancePct?: number | string | null;
  overtimeMultiplier?: number | string | null;
  perDiemPerDay?: number | string | null;
  otherMonthly?: number | string | null;
}

export interface DriverCostUsage {
  workDays?: number | null;
  hours?: number | null;
  perDiemDays?: number | null;
  overtimeHours?: number | null;
  km?: number | null;
  trips?: number | null;
}

export interface DriverEmployerCost {
  currency: string;
  grossMonthly: number | null;
  employerSocial: number | null;
  pension: number | null;
  holidayAllowance: number | null;
  overtime: number | null;
  perDiem: number | null;
  otherMonthly: number | null;
  totalMonthly: number | null;
  costPerWorkday: number | null;
  costPerHour: number | null;
  costPerKm: number | null;
  costPerTrip: number | null;
  missingFields: string[];
  formula: string;
}

const optional = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const perUnit = (total: number | null, unit: number | null | undefined): number | null => {
  if (total === null || unit === null || unit === undefined) return null;
  if (!Number.isFinite(Number(unit)) || Number(unit) <= 0) return null;
  return round2(total / Number(unit));
};

/**
 * Employer cost of a driver for one month.
 *
 * The employee gross is the base; employer social contributions, pension and
 * holiday allowance are percentages of that gross and are therefore added on
 * top (they are not part of it). Overtime is priced at the hourly rate implied
 * by the gross and the contractual hours, times the multiplier. Nothing is
 * assumed: a percentage that is not configured stays out of the total and is
 * reported in `missingFields`.
 */
export function driverEmployerCost(
  rule: DriverCostRuleInput | null | undefined,
  usage: DriverCostUsage = {},
): DriverEmployerCost {
  const currency = (rule?.currency || 'EUR').toUpperCase();
  const gross = optional(rule?.grossMonthly);
  const socialPct = optional(rule?.employerSocialPct);
  const pensionPct = optional(rule?.pensionPct);
  const holidayPct = optional(rule?.holidayAllowancePct);
  const other = optional(rule?.otherMonthly);
  const perDiemPerDay = optional(rule?.perDiemPerDay);
  const multiplier = optional(rule?.overtimeMultiplier);
  const workDays = optional(usage.workDays);
  const hours = optional(usage.hours);
  const perDiemDays = optional(usage.perDiemDays);
  const overtimeHours = optional(usage.overtimeHours);

  const missingFields: string[] = [];
  if (gross === null) missingFields.push('grossMonthly');
  if (socialPct === null) missingFields.push('employerSocialPct');
  if (pensionPct === null) missingFields.push('pensionPct');
  if (holidayPct === null) missingFields.push('holidayAllowancePct');

  const social = gross !== null && socialPct !== null ? round2(gross * socialPct / 100) : null;
  const pension = gross !== null && pensionPct !== null ? round2(gross * pensionPct / 100) : null;
  const holiday = gross !== null && holidayPct !== null ? round2(gross * holidayPct / 100) : null;
  const perDiem = perDiemPerDay !== null && perDiemDays !== null ? round2(perDiemPerDay * perDiemDays) : null;

  let overtime: number | null = null;
  if (gross !== null && overtimeHours !== null && hours !== null && hours > 0) {
    const hourly = gross / hours;
    overtime = round2(hourly * overtimeHours * (multiplier ?? 1));
    if (multiplier === null) missingFields.push('overtimeMultiplier');
  }

  const parts = [gross, social, pension, holiday, other, overtime, perDiem]
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const totalMonthly = parts.length ? round2(parts.reduce((s, v) => s + v, 0)) : null;

  return {
    currency,
    grossMonthly: gross === null ? null : round2(gross),
    employerSocial: social,
    pension,
    holidayAllowance: holiday,
    overtime,
    perDiem,
    otherMonthly: other === null ? null : round2(other),
    totalMonthly,
    costPerWorkday: perUnit(totalMonthly, workDays),
    costPerHour: perUnit(totalMonthly, hours),
    costPerKm: perUnit(totalMonthly, usage.km),
    costPerTrip: perUnit(totalMonthly, usage.trips),
    missingFields,
    formula:
      'total = gross + gross×social% + gross×pension% + gross×holiday% + other + (gross/hours)×overtimeHours×multiplier + perDiem×days',
  };
}

export interface VatRuleInput {
  rate?: number | string | null;
  reverseCharge?: boolean | null;
  deductiblePct?: number | string | null;
}

export interface VatBreakdown {
  net: number | null;
  vat: number | null;
  gross: number | null;
  deductibleVat: number | null;
  nonDeductibleVat: number | null;
  reverseCharge: boolean;
  rate: number | null;
  missingFields: string[];
  formula: string;
}

/**
 * VAT split of an amount. `mode` says what the input is: a net amount (VAT is
 * added) or a gross amount (VAT is extracted). Reverse charge produces zero VAT
 * and is flagged, never silently treated as exempt.
 */
export function vatBreakdown(
  amount: number | string | null | undefined,
  rule: VatRuleInput | null | undefined,
  mode: 'net' | 'gross' = 'net',
): VatBreakdown {
  const value = optional(amount);
  const rate = optional(rule?.rate);
  const reverseCharge = !!rule?.reverseCharge;
  const deductiblePct = optional(rule?.deductiblePct);
  const missingFields: string[] = [];
  if (value === null) missingFields.push('amount');
  if (rate === null && !reverseCharge) missingFields.push('rate');

  if (value === null) {
    return { net: null, vat: null, gross: null, deductibleVat: null, nonDeductibleVat: null, reverseCharge, rate, missingFields, formula: '' };
  }
  if (reverseCharge) {
    const net = round2(value);
    return {
      net, vat: 0, gross: net,
      deductibleVat: 0, nonDeductibleVat: 0, reverseCharge: true, rate,
      missingFields,
      formula: 'reverse charge: VAT declared by the recipient, no VAT on the invoice',
    };
  }
  if (rate === null) {
    return { net: null, vat: null, gross: null, deductibleVat: null, nonDeductibleVat: null, reverseCharge: false, rate: null, missingFields, formula: '' };
  }
  const net = mode === 'net' ? round2(value) : round2(value / (1 + rate / 100));
  const vat = mode === 'net' ? round2(value * rate / 100) : round2(value - net);
  const gross = round2(net + vat);
  const nonDeductible = deductiblePct === null ? null : round2(vat * Math.min(100, Math.max(0, 100 - deductiblePct)) / 100);
  const deductible = deductiblePct === null ? null : round2(vat - (nonDeductible ?? 0));
  return {
    net, vat, gross, deductibleVat: deductible, nonDeductibleVat: nonDeductible,
    reverseCharge: false, rate, missingFields,
    formula: mode === 'net' ? 'vat = net × rate%; gross = net + vat' : 'net = gross / (1 + rate%); vat = gross - net',
  };
}

/** Converts with an explicit historical rate; never uses "today" implicitly. */
export function convertAmount(amount: number | string | null | undefined, rate: number | string | null | undefined): number | null {
  const value = optional(amount);
  const r = optional(rate);
  if (value === null || r === null || r <= 0) return null;
  return round2(value * r);
}

export interface TollRuleLike {
  countryCode?: string | null;
  systemName?: string | null;
  chargingBasis?: string | null;
  tariff?: Record<string, any> | null;
  operatorName?: string | null;
  officialUrl?: string | null;
  effectiveFrom?: string | Date | null;
  requirements?: string | null;
}

export interface TollEstimate {
  country: string | null;
  system: string | null;
  basis: string | null;
  operator: string | null;
  source: string | null;
  effectiveFrom: string | null;
  ratePerKm: number | null;
  amount: number | null;
  currency: string | null;
  available: boolean;
  missingFields: string[];
}

/**
 * Reads a tariff row that was transcribed from an official source. Tariff
 * objects differ per country, so only the values that are actually present are
 * used; an empty/unverified tariff yields `available: false`, not €0.
 */
export function tollEstimate(
  rule: TollRuleLike | null | undefined,
  opts: { km?: number | null; days?: number | null; vehicleCategory?: string | null; euroClass?: string | null } = {},
): TollEstimate {
  const tariff = rule?.tariff || null;
  const perKm = optional(tariff?.amountPerKm ?? tariff?.ratePerKm);
  const perDay = optional(tariff?.amountPerDay ?? tariff?.ratePerDay);
  const fixed = optional(tariff?.amount ?? tariff?.fixed);
  const currency = tariff?.currency ? String(tariff.currency).toUpperCase() : null;
  const km = optional(opts.km);
  const days = optional(opts.days);

  if (!rule) {
    return {
      country: null, system: null, basis: null, operator: null, source: null, effectiveFrom: null,
      ratePerKm: null, amount: null, currency: null, available: false,
      missingFields: ['no tariff valid for this country and date'],
    };
  }

  let amount: number | null = null;
  const missingFields: string[] = [];
  if (perKm !== null && km !== null) amount = round2(perKm * km);
  else if (perDay !== null && days !== null) amount = round2(perDay * days);
  else if (fixed !== null) amount = round2(fixed);
  else missingFields.push(perKm === null && perDay === null && fixed === null ? 'tariff not transcribed' : 'distance or days missing');

  return {
    country: rule.countryCode || null,
    system: rule.systemName || null,
    basis: rule.chargingBasis || null,
    operator: rule.operatorName || null,
    source: rule.officialUrl || null,
    effectiveFrom: rule.effectiveFrom
      ? (rule.effectiveFrom instanceof Date
        ? rule.effectiveFrom.toISOString().slice(0, 10)
        : String(rule.effectiveFrom).slice(0, 10))
      : null,
    ratePerKm: perKm,
    amount,
    currency,
    available: amount !== null,
    missingFields,
  };
}
