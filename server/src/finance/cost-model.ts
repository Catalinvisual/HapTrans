// ---------------------------------------------------------------------------
// HapCargo — Central Cost Management model (single source of truth)
//
// Every financial figure shown in Orders, Planning, Trips, Fleet and
// Financials must be produced by this model (directly or through
// `financial-calculator.ts`, which delegates its per-trip cost to
// `tripDirectCost` below). Nothing in the UI may recompute an authoritative
// monetary value on its own.
//
// MODEL VERSION: v2.1 (2026-12)
//
// COST LAYERS (never added blindly — each layer says what it is):
//   1. `operatingCost`  — managerial cost of running a trip: documented direct
//                         costs (trip_costs) + km × the vehicle's configured
//                         all-in €/km rate. This is THE cost used for margin
//                         and profitability, everywhere.
//   2. `ownershipCost`  — reference-only fixed cost of the vehicle per period
//                         (leasing/insurance/road tax per day). When the truck
//                         has a configured €/km rate this cost is ALREADY
//                         inside that rate, so it is reported with
//                         `includedInRate = true` and is NOT added again.
//   3. `documentedCost` — invoices/expenses that really exist for the vehicle
//                         (maintenance rows, fuel receipts). Reported next to
//                         the model, never summed into it, so a real invoice is
//                         not counted twice.
//
// MISSING DATA: a rate that is not configured is returned as `null` with the
// field listed in `missingFields`. It is never silently turned into 0, and a
// default rate is only used when explicitly marked `rateSource = 'default'`.
//
// MONEY: all math is done on 2-decimal rounded values so the same inputs
// always produce the same output (no float drift between modules).
// ---------------------------------------------------------------------------

import { num, round2 } from '../analytics/analytics.utils';
import { DEFAULT_COST_PER_KM } from '../analytics/financial-calculator';

/** Canonical model identifier, stored with every calculation that uses it. */
export const COST_MODEL_VERSION = 'v2.1';

/** Average days per month used to normalise monthly/yearly figures. */
export const DAYS_PER_MONTH = 30.44;
/** Average weeks per month. */
export const WEEKS_PER_MONTH = 4.348;

/**
 * Fallback all-in €/km used only when a truck has no configured rate.
 * Re-exported from the canonical calculator so the two modules can never
 * drift apart.
 */
export { DEFAULT_COST_PER_KM };

export type CostRateSource = 'configured' | 'default' | 'unavailable';

/**
 * Fixed (ownership) cost of a vehicle. Three separate views are produced on
 * purpose, because adding them together would double-count the vehicle:
 *   · `accountingMonthly` — depreciation + interest (the books)
 *   · `cashOutMonthly`    — what actually leaves the bank (leasing, insurance…)
 *   · `totalMonthly`      — the managerial cost, counting the ownership charge
 *                           ONCE (leasing when financed, otherwise depreciation)
 */
export interface FixedCostBreakdown {
  depreciationMonthly: number | null;
  leasingMonthly: number | null;
  interestMonthly: number | null;
  insuranceMonthly: number | null;
  roadTaxMonthly: number | null;
  apkMonthly: number | null;
  parkingMonthly: number | null;
  washingMonthly: number | null;
  otherMonthly: number | null;
  accountingMonthly: number | null;
  cashOutMonthly: number | null;
  totalMonthly: number | null;
  perDay: number | null;
  ownership: 'leasing' | 'owned' | 'unknown';
  missingFields: string[];
}

export interface VariableCostBreakdown {
  fuelPerKm: number | null;
  adBluePerKm: number | null;
  tirePerKm: number | null;
  maintenancePerKm: number | null;
  repairPerKm: number | null;
  totalPerKm: number | null;
  missingFields: string[];
}

export interface TruckCostProfile {
  ratePerKm: number;
  rateSource: CostRateSource;
  /** Fuel €/km derived from consumption × configured price, null when unknown. */
  fuelCostPerKm: number | null;
  /** Maintenance €/km from the vehicle profile, null when unknown. */
  maintenanceCostPerKm: number | null;
  /** Fixed ownership cost per calendar day, null when unknown. */
  fixedCostPerDay: number | null;
  /** True when the €/km rate is an all-in rate that already contains fixed cost. */
  rateIncludesFixedCost: boolean;
  fixed: FixedCostBreakdown;
  variable: VariableCostBreakdown;
  /** Fields a controller must fill in for the cost to be complete. */
  missingFields: string[];
}

export interface TruckCostInput {
  costPerKm?: number | string | null;
  maintenanceCostPerKm?: number | string | null;
  fixedCostPerDay?: number | string | null;
  fuelConsumption?: number | string | null;
  fuelPricePerLiter?: number | string | null;
  purchasePrice?: number | string | null;
  residualValue?: number | string | null;
  depreciationMonths?: number | string | null;
  leasingMonthly?: number | string | null;
  leasingInterestMonthly?: number | string | null;
  insuranceMonthly?: number | string | null;
  roadTaxAnnual?: number | string | null;
  apkCostAnnual?: number | string | null;
  otherFixedMonthly?: number | string | null;
  parkingMonthly?: number | string | null;
  washingMonthly?: number | string | null;
  tireCostPerKm?: number | string | null;
  repairCostPerKm?: number | string | null;
  adBlueConsumptionL100?: number | string | null;
  adBluePricePerLiter?: number | string | null;
}

export interface TrailerCostInput {
  purchasePrice?: number | string | null;
  residualValue?: number | string | null;
  depreciationMonths?: number | string | null;
  leasingMonthly?: number | string | null;
  insuranceMonthly?: number | string | null;
  apkCostAnnual?: number | string | null;
  tireCostPerKm?: number | string | null;
  maintenanceCostPerKm?: number | string | null;
  parkingMonthly?: number | string | null;
  fridgeCostPerDay?: number | string | null;
}

export interface TrailerCostProfile {
  fixed: FixedCostBreakdown;
  variable: VariableCostBreakdown;
  /** Refrigeration cost per day, null when not configured or not a frigo. */
  fridgeCostPerDay: number | null;
  missingFields: string[];
}

/** Sums the known values; returns null when nothing at all is known. */
function sumKnown(values: Array<number | null>): number | null {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (known.length === 0) return null;
  return round2(known.reduce((s, v) => s + v, 0));
}

function optional(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function depreciationMonthly(
  purchasePrice: number | string | null | undefined,
  residualValue: number | string | null | undefined,
  months: number | string | null | undefined,
): number | null {
  const price = optional(purchasePrice);
  const life = optional(months);
  if (price === null || life === null) return null;
  const residual = optional(residualValue) ?? 0;
  const depreciable = price - residual;
  if (depreciable <= 0) return null;
  return round2(depreciable / life);
}

export function fixedCostBreakdown(input: {
  purchasePrice?: number | string | null;
  residualValue?: number | string | null;
  depreciationMonths?: number | string | null;
  leasingMonthly?: number | string | null;
  leasingInterestMonthly?: number | string | null;
  insuranceMonthly?: number | string | null;
  roadTaxAnnual?: number | string | null;
  apkCostAnnual?: number | string | null;
  otherFixedMonthly?: number | string | null;
  parkingMonthly?: number | string | null;
  washingMonthly?: number | string | null;
  fixedCostPerDay?: number | string | null;
}): FixedCostBreakdown {
  const deprec = depreciationMonthly(input.purchasePrice, input.residualValue, input.depreciationMonths);
  const leasing = optional(input.leasingMonthly);
  const interest = optional(input.leasingInterestMonthly);
  const insurance = optional(input.insuranceMonthly);
  const roadTaxAnnual = optional(input.roadTaxAnnual);
  const apkAnnual = optional(input.apkCostAnnual);
  const parking = optional(input.parkingMonthly);
  const washing = optional(input.washingMonthly);
  const other = optional(input.otherFixedMonthly);
  const roadTax = roadTaxAnnual === null ? null : round2(roadTaxAnnual / 12);
  const apk = apkAnnual === null ? null : round2(apkAnnual / 12);

  // One ownership charge only: a financed vehicle contributes its lease, an
  // owned one contributes depreciation. Adding both would double-count it.
  const ownershipCharge = leasing !== null ? leasing : deprec;
  const totalMonthly = sumKnown([ownershipCharge, insurance, roadTax, apk, parking, washing, other]);
  const accountingMonthly = sumKnown([deprec, interest]);
  const cashOutMonthly = sumKnown([leasing, insurance, roadTax, apk, parking, washing, other]);
  const configuredPerDay = optional(input.fixedCostPerDay);
  const perDay = configuredPerDay !== null
    ? round2(configuredPerDay)
    : totalMonthly === null ? null : round2(totalMonthly / DAYS_PER_MONTH);

  const missingFields: string[] = [];
  if (ownershipCharge === null) missingFields.push('purchasePrice/depreciationMonths or leasingMonthly');
  if (insurance === null) missingFields.push('insuranceMonthly');
  if (roadTax === null) missingFields.push('roadTaxAnnual');
  if (apk === null) missingFields.push('apkCostAnnual');

  return {
    depreciationMonthly: deprec,
    leasingMonthly: leasing,
    interestMonthly: interest,
    insuranceMonthly: insurance,
    roadTaxMonthly: roadTax,
    apkMonthly: apk,
    parkingMonthly: parking,
    washingMonthly: washing,
    otherMonthly: other,
    accountingMonthly,
    cashOutMonthly,
    totalMonthly,
    perDay,
    ownership: leasing !== null ? 'leasing' : deprec !== null ? 'owned' : 'unknown',
    missingFields,
  };
}

export function truckVariableCost(input: TruckCostInput): VariableCostBreakdown {
  const consumption = optional(input.fuelConsumption);
  const price = optional(input.fuelPricePerLiter);
  const fuelPerKm = consumption !== null && price !== null ? round2((consumption / 100) * price) : null;

  const adBlueL100 = optional(input.adBlueConsumptionL100);
  const adBluePrice = optional(input.adBluePricePerLiter);
  const adBluePerKm = adBlueL100 !== null && adBluePrice !== null ? round2((adBlueL100 / 100) * adBluePrice) : null;

  const tire = optional(input.tireCostPerKm);
  const maintenance = optional(input.maintenanceCostPerKm);
  const repair = optional(input.repairCostPerKm);
  const totalPerKm = sumKnown([fuelPerKm, adBluePerKm, tire, maintenance, repair]);

  const missingFields: string[] = [];
  if (fuelPerKm === null) missingFields.push('fuelConsumption/fuelPricePerLiter');
  if (tire === null) missingFields.push('tireCostPerKm');
  if (maintenance === null) missingFields.push('maintenanceCostPerKm');

  return {
    fuelPerKm,
    adBluePerKm,
    tirePerKm: tire === null ? null : round2(tire),
    maintenancePerKm: maintenance === null ? null : round2(maintenance),
    repairPerKm: repair === null ? null : round2(repair),
    totalPerKm,
    missingFields,
  };
}

export function trailerCostProfile(trailer: TrailerCostInput | null | undefined): TrailerCostProfile {
  const fixed = fixedCostBreakdown({
    purchasePrice: trailer?.purchasePrice,
    residualValue: trailer?.residualValue,
    depreciationMonths: trailer?.depreciationMonths,
    leasingMonthly: trailer?.leasingMonthly,
    insuranceMonthly: trailer?.insuranceMonthly,
    apkCostAnnual: trailer?.apkCostAnnual,
    parkingMonthly: trailer?.parkingMonthly,
  });
  const tire = optional(trailer?.tireCostPerKm);
  const maintenance = optional(trailer?.maintenanceCostPerKm);
  const totalPerKm = sumKnown([tire, maintenance]);
  const missingFields: string[] = [];
  if (tire === null) missingFields.push('tireCostPerKm');
  if (maintenance === null) missingFields.push('maintenanceCostPerKm');
  return {
    fixed,
    variable: {
      fuelPerKm: null,
      adBluePerKm: null,
      tirePerKm: tire === null ? null : round2(tire),
      maintenancePerKm: maintenance === null ? null : round2(maintenance),
      repairPerKm: null,
      totalPerKm,
      missingFields,
    },
    fridgeCostPerDay: optional(trailer?.fridgeCostPerDay),
    missingFields: [...fixed.missingFields, ...missingFields],
  };
}

/**
 * Resolves the cost profile of a truck. The configured `costPerKm` is the
 * managerial all-in rate; when it is absent the documented default is used
 * but flagged (`rateSource = 'default'`, `missingFields = ['costPerKm']`).
 */
export function truckCostProfile(truck: TruckCostInput | null | undefined): TruckCostProfile {
  const configuredRate = num(truck?.costPerKm);
  const hasRate = truck?.costPerKm !== null && truck?.costPerKm !== undefined && configuredRate > 0;

  const maintenance = num(truck?.maintenanceCostPerKm);
  const hasMaintenance = truck?.maintenanceCostPerKm !== null &&
    truck?.maintenanceCostPerKm !== undefined && maintenance > 0;

  const fixed = num(truck?.fixedCostPerDay);
  const hasFixed = truck?.fixedCostPerDay !== null &&
    truck?.fixedCostPerDay !== undefined && fixed > 0;

  const consumption = num(truck?.fuelConsumption);
  const price = num(truck?.fuelPricePerLiter);
  const fuelPerKm = consumption > 0 && price > 0
    ? (consumption / 100) * price
    : null;

  const missingFields: string[] = [];
  if (!hasRate) missingFields.push('costPerKm');
  if (!hasFixed) missingFields.push('fixedCostPerDay');
  if (!hasMaintenance) missingFields.push('maintenanceCostPerKm');
  if (fuelPerKm === null) missingFields.push('fuelConsumption/fuelPricePerLiter');

  const fixedBreakdown = fixedCostBreakdown(truck || {});
  const variableBreakdown = truckVariableCost(truck || {});
  // An all-in configured €/km already covers the fixed cost, so an empty
  // ownership breakdown is only a transparency gap, not a costing gap.
  if (!hasRate && fixedBreakdown.totalMonthly === null) missingFields.push('fixedCostProfile');
  if (variableBreakdown.totalPerKm === null) missingFields.push('variableCostProfile');

  return {
    ratePerKm: hasRate ? round2(configuredRate) : DEFAULT_COST_PER_KM,
    rateSource: hasRate ? 'configured' : 'default',
    fuelCostPerKm: fuelPerKm === null ? null : round2(fuelPerKm * 100) / 100,
    maintenanceCostPerKm: hasMaintenance ? round2(maintenance) : null,
    fixedCostPerDay: hasFixed ? round2(fixed) : fixedBreakdown.perDay,
    // An explicitly configured €/km is treated as the all-in managerial rate.
    rateIncludesFixedCost: hasRate,
    fixed: fixedBreakdown,
    variable: variableBreakdown,
    missingFields: Array.from(new Set(missingFields)),
  };
}

export function daysInPeriod(from: Date, to: Date): number {
  const a = new Date(from); a.setHours(0, 0, 0, 0);
  const b = new Date(to); b.setHours(0, 0, 0, 0);
  const days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
  return days > 0 ? days : 0;
}

/** Normalises an amount for a period to a 30.44-day month. */
export function toMonthly(amount: number, periodDays: number): number | null {
  if (!Number.isFinite(amount) || !periodDays || periodDays <= 0) return null;
  return round2((amount / periodDays) * DAYS_PER_MONTH);
}

export function toYearly(amount: number, periodDays: number): number | null {
  const monthly = toMonthly(amount, periodDays);
  return monthly === null ? null : round2(monthly * 12);
}

export function perUnit(total: number, units: number): number | null {
  if (!Number.isFinite(total) || !units || units <= 0) return null;
  return round2(total / units);
}

// ---------------------------------------------------------------------------
// Driver cost
// ---------------------------------------------------------------------------

export type DriverCostBasis = 'per_km' | 'percent' | 'per_day' | 'per_hour' | 'unavailable';

export interface DriverCostInput {
  payMode?: string | null;
  payRate?: number | string | null;
  costPerDay?: number | string | null;
  costPerHour?: number | string | null;
}

export interface DriverCostContext {
  km: number;
  revenue: number;
  tripDays: number;
  hours: number;
}

export interface DriverCostResult {
  cost: number | null;
  basis: DriverCostBasis;
  rate: number | null;
  /** Human-readable, already-formatted formula (not translated copy). */
  formula: string;
  missingFields: string[];
}

/** Normalises `perKm` / `PER_KM` / `per km` to `per_km`. */
export function normalizePayMode(mode: string | null | undefined): string {
  return String(mode || '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/**
 * Driver cost for a period/trip. Only the driver's own configured profile is
 * used — no market salary is ever assumed. An incomplete profile returns
 * `cost: null` plus the missing field names.
 */
export function driverCost(
  driver: DriverCostInput | null | undefined,
  ctx: DriverCostContext,
): DriverCostResult {
  if (!driver) {
    return { cost: null, basis: 'unavailable', rate: null, formula: '', missingFields: ['driver'] };
  }
  const mode = normalizePayMode(driver.payMode);
  const rate = num(driver.payRate);
  const perDay = num(driver.costPerDay);
  const perHour = num(driver.costPerHour);

  if (mode === 'per_km') {
    if (!(rate > 0)) {
      return { cost: null, basis: 'unavailable', rate: null, formula: '', missingFields: ['payRate'] };
    }
    return {
      cost: round2(ctx.km * rate), basis: 'per_km', rate,
      formula: `${round2(ctx.km)} km × ${rate} €/km`, missingFields: [],
    };
  }
  if (mode === 'percent') {
    if (!(rate > 0)) {
      return { cost: null, basis: 'unavailable', rate: null, formula: '', missingFields: ['payRate'] };
    }
    // A revenue percentage without a revenue is unknown, not zero: quoting a
    // zero driver cost would silently inflate the trip profit.
    if (!(ctx.revenue > 0)) {
      return { cost: null, basis: 'unavailable', rate, formula: '', missingFields: ['revenue'] };
    }
    return {
      cost: round2(ctx.revenue * (rate / 100)), basis: 'percent', rate,
      formula: `${rate}% × ${round2(ctx.revenue)} €`, missingFields: [],
    };
  }
  if (mode === 'per_day') {
    if (!(perDay > 0)) {
      return { cost: null, basis: 'unavailable', rate: null, formula: '', missingFields: ['costPerDay'] };
    }
    return {
      cost: round2(ctx.tripDays * perDay), basis: 'per_day', rate: perDay,
      formula: `${ctx.tripDays} ${'days'} × ${perDay} €`, missingFields: [],
    };
  }
  if (mode === 'per_hour') {
    if (!(perHour > 0)) {
      return { cost: null, basis: 'unavailable', rate: null, formula: '', missingFields: ['costPerHour'] };
    }
    return {
      cost: round2(ctx.hours * perHour), basis: 'per_hour', rate: perHour,
      formula: `${round2(ctx.hours)} h × ${perHour} €`, missingFields: [],
    };
  }

  // No explicit mode: accept a configured day rate (legacy profiles), never a
  // guessed market value.
  if (perDay > 0) {
    return {
      cost: round2(ctx.tripDays * perDay), basis: 'per_day', rate: perDay,
      formula: `${ctx.tripDays} ${'days'} × ${perDay} €`, missingFields: [],
    };
  }
  return {
    cost: null, basis: 'unavailable', rate: null, formula: '',
    missingFields: ['payMode', 'costPerDay'],
  };
}

// ---------------------------------------------------------------------------
// Overhead allocation
// ---------------------------------------------------------------------------

export type OverheadAllocationMethod = 'per_km' | 'per_trip' | 'per_revenue';

export interface OverheadBasisTotals {
  km: number;
  trips: number;
  revenue: number;
}

export interface OverheadRates {
  method: OverheadAllocationMethod;
  perKm: number | null;
  perTrip: number | null;
  perRevenueUnit: number | null;
  /** Rate actually applied for the selected method (null when basis is empty). */
  appliedRate: number | null;
}

/**
 * Converts a period overhead amount into allocation rates. A method whose
 * basis is zero yields `null` (no allocation) instead of inventing a rate.
 * Overhead is never assigned in full to a single trip.
 */
export function overheadRates(
  total: number,
  basis: OverheadBasisTotals,
  method: OverheadAllocationMethod = 'per_km',
): OverheadRates {
  const amount = num(total);
  const perKm = basis.km > 0 ? round2(amount / basis.km) : null;
  const perTrip = basis.trips > 0 ? round2(amount / basis.trips) : null;
  const perRevenueUnit = basis.revenue > 0 ? round2(amount / basis.revenue) : null;
  // The rate actually used follows the requested method; a method whose basis
  // is empty yields null instead of falling back to another method.
  const appliedRate = method === 'per_trip' ? perTrip : method === 'per_revenue' ? perRevenueUnit : perKm;
  return {
    method,
    perKm,
    perTrip,
    perRevenueUnit,
    appliedRate,
  };
}

export function overheadRateFor(method: OverheadAllocationMethod, rates: OverheadRates): number | null {
  if (method === 'per_trip') return rates.perTrip;
  if (method === 'per_revenue') return rates.perRevenueUnit;
  return rates.perKm;
}

// ---------------------------------------------------------------------------
// Price / margin (never confuse margin with markup)
// ---------------------------------------------------------------------------

/**
 * Selling price for a target margin: price = cost / (1 − margin).
 * A 20 % margin on 1000 € costs 1250 €, not 1200 €.
 */
export function sellingPriceForMargin(cost: number, targetMarginPct: number): number | null {
  const c = num(cost);
  const m = num(targetMarginPct) / 100;
  if (c < 0 || !Number.isFinite(m) || m < 0 || m >= 1) return null;
  return round2(c / (1 - m));
}

/** Margin (%) = (price − cost) / price × 100. Null when price is 0. */
export function marginFromPrice(cost: number, price: number): number | null {
  const p = num(price);
  if (p <= 0) return null;
  return round2(((p - num(cost)) / p) * 100);
}

/** Markup (%) = (price − cost) / cost × 100. */
export function markupFromPrice(cost: number, price: number): number | null {
  const c = num(cost);
  if (c <= 0) return null;
  return round2(((num(price) - c) / c) * 100);
}

// ---------------------------------------------------------------------------
// Break-even (one truck)
// ---------------------------------------------------------------------------

export interface BreakEvenInput {
  fixedMonthly: number;
  driverMonthly: number;
  overheadMonthly: number;
  variableCostPerKm: number;
  revenuePerKm: number;
  avgTripKm: number;
  /** Optional configured minimum price per trip. */
  minPricePerTrip?: number | null;
}

export interface BreakEvenResult {
  monthlyCost: number;
  variableCostPerTrip: number;
  contributionPerKm: number | null;
  breakEvenKm: number | null;
  breakEvenTrips: number | null;
  breakEvenRevenue: number | null;
  minPricePerTrip: number | null;
  variable: {
    fixedMonthly: number;
    driverMonthly: number;
    overheadMonthly: number;
    variableCostPerKm: number;
    revenuePerKm: number;
    avgTripKm: number;
  };
  complete: boolean;
  missingFields: string[];
}

/**
 * Break-even for a single truck:
 *   monthlyCost = fixed + driver + overhead
 *   contribution/km = revenue/km − variable/km
 *   breakEvenKm = monthlyCost / contribution/km
 */
export function breakEven(input: BreakEvenInput): BreakEvenResult {
  const fixedMonthly = num(input.fixedMonthly);
  const driverMonthly = num(input.driverMonthly);
  const overheadMonthly = num(input.overheadMonthly);
  const variablePerKm = num(input.variableCostPerKm);
  const revenuePerKm = num(input.revenuePerKm);
  const avgTripKm = num(input.avgTripKm);
  const monthlyCost = round2(fixedMonthly + driverMonthly + overheadMonthly);
  const contributionPerKm = revenuePerKm > 0 ? round2(revenuePerKm - variablePerKm) : null;
  const missingFields: string[] = [];
  if (!(fixedMonthly > 0)) missingFields.push('fixedMonthly');
  if (!(driverMonthly > 0)) missingFields.push('driverMonthly');
  if (!(variablePerKm > 0)) missingFields.push('variableCostPerKm');
  if (!(revenuePerKm > 0)) missingFields.push('revenuePerKm');
  if (!(avgTripKm > 0)) missingFields.push('avgTripKm');

  const breakEvenKm = contributionPerKm !== null && contributionPerKm > 0
    ? round2(monthlyCost / contributionPerKm)
    : null;
  const breakEvenTrips = breakEvenKm !== null && avgTripKm > 0
    ? Math.ceil(breakEvenKm / avgTripKm)
    : null;
  const breakEvenRevenue = revenuePerKm > 0 && breakEvenKm !== null
    ? round2(breakEvenKm * revenuePerKm)
    : null;
  const variablePerTrip = round2(variablePerKm * avgTripKm);
  const derivedMinPrice = avgTripKm > 0
    ? round2((monthlyCost / (breakEvenTrips || 1)) )
    : null;

  return {
    monthlyCost,
    variableCostPerTrip: variablePerTrip,
    contributionPerKm,
    breakEvenKm,
    breakEvenTrips,
    breakEvenRevenue,
    minPricePerTrip: input.minPricePerTrip ?? derivedMinPrice,
    variable: {
      fixedMonthly, driverMonthly, overheadMonthly,
      variableCostPerKm: variablePerKm, revenuePerKm, avgTripKm,
    },
    complete: missingFields.length === 0,
    missingFields,
  };
}

// ---------------------------------------------------------------------------
// Fleet expansion scenario
// ---------------------------------------------------------------------------

export interface ExpansionScenarioInput {
  trucks: number;
  drivers: number;
  purchasePricePerTruck?: number | null;
  monthlyFinancePerTruck?: number | null;
  monthlyFixedPerTruck?: number | null;
  monthlyDriverCost?: number | null;
  monthlyOverheadPerTruck?: number | null;
  revenuePerTruckMonth?: number | null;
  variableCostPerKm?: number | null;
  kmPerTruckMonth?: number | null;
}

export interface ExpansionResult {
  trucks: number;
  drivers: number;
  monthlyRevenue: number | null;
  monthlyCost: number | null;
  monthlyProfit: number | null;
  margin: number | null;
  initialCapital: number | null;
  paybackMonths: number | null;
  complete: boolean;
  missingFields: string[];
}

export function expansionScenario(input: ExpansionScenarioInput): ExpansionResult {
  const trucks = Math.max(0, Math.round(num(input.trucks)));
  const drivers = Math.max(0, Math.round(num(input.drivers)));
  const revenuePerTruck = num(input.revenuePerTruckMonth);
  const finance = num(input.monthlyFinancePerTruck);
  const fixed = num(input.monthlyFixedPerTruck);
  const driverCost = num(input.monthlyDriverCost);
  const overhead = num(input.monthlyOverheadPerTruck);
  const variablePerKm = num(input.variableCostPerKm);
  const kmPerTruck = num(input.kmPerTruckMonth);
  const purchase = num(input.purchasePricePerTruck);

  const missingFields: string[] = [];
  if (!(revenuePerTruck > 0)) missingFields.push('revenuePerTruckMonth');
  if (!(kmPerTruck > 0)) missingFields.push('kmPerTruckMonth');
  if (!(variablePerKm > 0)) missingFields.push('variableCostPerKm');

  const monthlyRevenue = revenuePerTruck > 0 ? round2(revenuePerTruck * trucks) : null;
  const costPerTruck = finance + fixed + overhead + variablePerKm * kmPerTruck;
  const monthlyCost = round2(costPerTruck * trucks + driverCost * drivers);
  const monthlyProfit = monthlyRevenue === null ? null : round2(monthlyRevenue - monthlyCost);
  const initialCapital = purchase > 0 ? round2(purchase * trucks) : null;
  const paybackMonths = monthlyProfit !== null && monthlyProfit > 0 && initialCapital !== null
    ? round2(initialCapital / monthlyProfit)
    : null;

  return {
    trucks, drivers, monthlyRevenue, monthlyCost, monthlyProfit,
    margin: monthlyRevenue && monthlyRevenue > 0 && monthlyProfit !== null
      ? round2((monthlyProfit / monthlyRevenue) * 100)
      : null,
    initialCapital,
    paybackMonths,
    complete: missingFields.length === 0,
    missingFields,
  };
}

// ---------------------------------------------------------------------------
// Period cost aggregation helpers
// ---------------------------------------------------------------------------

export interface PeriodCostTotals {
  operatingCost: number;
  documentedCost: number;
  ownershipCost: number;
  km: number;
  trips: number;
  revenue: number;
}

export function periodCostSheet(
  totals: PeriodCostTotals,
  periodDays: number,
): {
  costPerKm: number | null;
  costPerTrip: number | null;
  costPerDay: number | null;
  costPerMonth: number | null;
  costPerYear: number | null;
  revenuePerKm: number | null;
  profitPerKm: number | null;
  profitPerTrip: number | null;
  margin: number | null;
} {
  const cost = totals.operatingCost;
  const profit = totals.revenue - cost;
  return {
    costPerKm: perUnit(cost, totals.km),
    costPerTrip: perUnit(cost, totals.trips),
    costPerDay: perUnit(cost, periodDays),
    costPerMonth: toMonthly(cost, periodDays),
    costPerYear: toYearly(cost, periodDays),
    revenuePerKm: perUnit(totals.revenue, totals.km),
    profitPerKm: perUnit(profit, totals.km),
    profitPerTrip: perUnit(profit, totals.trips),
    margin: marginFromPrice(cost, totals.revenue),
  };
}
