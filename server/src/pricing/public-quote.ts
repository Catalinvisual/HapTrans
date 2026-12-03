// ---------------------------------------------------------------------------
// Public quote projection.
//
// The public website must be able to show an offer without ever receiving the
// internal side of the calculation: trip cost, fleet cost per km, break-even,
// cost floor, estimated profit, internal margin, the rule catalogue version or
// the arithmetic formulas. Everything here is a whitelist: a field that is not
// named below never leaves the server, so adding a field to the engine cannot
// leak it by accident.
// ---------------------------------------------------------------------------

import { vatBreakdown, VatRuleInput } from '../finance/rates';

export interface PublicPriceLine {
  /** Stable key the website translates; never a sentence. */
  key: string;
  amount: number;
}

export type VatTreatment = 'standard' | 'reverse_charge' | 'unconfigured';

export interface PublicQuote {
  success: true;
  currency: string;
  distanceKm: number;
  recommendedPrice: number;
  minEstimate: number;
  maxEstimate: number;
  price: {
    /** Net commercial price (what the customer pays before VAT). */
    net: number;
    /** VAT amount, or null when no VAT rule could be applied (never 0 by default). */
    vat: number | null;
    /** Net + VAT, or null when VAT is unknown. */
    gross: number | null;
    vatRate: number | null;
    vatTreatment: VatTreatment;
    vatReason: string;
  };
  /** Customer-facing itemisation: transport, surcharges and special services. */
  services: PublicPriceLine[];
  surchargesApplied: Record<string, number>;
  warnings: string[];
}

/** Line keys that describe what the customer is charged for. */
const CUSTOMER_LINE_KEYS = new Set([
  'transport',
  'weight_surcharge',
  'fuel_surcharge',
  'handling',
  'adr',
  'frigo',
  'urgent',
  'tail_lift',
  'night',
  'weekend',
  'holiday',
]);

/** Warnings that describe the request itself and reveal no internal figure. */
const SAFE_WARNINGS = new Set(['transport_mode_inferred', 'margin_capped']);

const num = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Projects an engine result into the public contract.
 *
 * `vatRule` is the dated `vat_rules` row that applies to the offer. When it is
 * missing the VAT fields stay null and the treatment is `unconfigured` — a
 * missing rule is never turned into a zero rate.
 */
export function toPublicQuote(
  engine: any,
  vatRule?: VatRuleInput | null,
  vatReason?: string,
): PublicQuote {
  const recommendedPrice = num(engine?.recommendedPrice) ?? 0;
  const rule = vatRule ?? null;
  const vat = vatBreakdown(recommendedPrice, rule, 'net');
  const treatment: VatTreatment = !rule
    ? 'unconfigured'
    : rule.reverseCharge
      ? 'reverse_charge'
      : 'standard';

  const services: PublicPriceLine[] = (Array.isArray(engine?.breakdown) ? engine.breakdown : [])
    .filter((line: any) => CUSTOMER_LINE_KEYS.has(String(line?.key)))
    .map((line: any) => ({ key: String(line.key), amount: num(line.amount) ?? 0 }));

  const surchargesApplied: Record<string, number> = {};
  for (const [key, value] of Object.entries(engine?.surchargesApplied || {})) {
    if (CUSTOMER_LINE_KEYS.has(key)) surchargesApplied[key] = num(value) ?? 0;
  }

  const warnings = (Array.isArray(engine?.warnings) ? engine.warnings : [])
    .map((w: any) => String(w))
    .filter((w: string) => SAFE_WARNINGS.has(w));

  return {
    success: true,
    currency: String(engine?.currency || 'EUR'),
    distanceKm: num(engine?.calculationDetails?.distanceKm) ?? 0,
    recommendedPrice,
    minEstimate: num(engine?.minEstimate) ?? recommendedPrice,
    maxEstimate: num(engine?.maxEstimate) ?? recommendedPrice,
    price: {
      net: recommendedPrice,
      vat: treatment === 'unconfigured' ? null : vat.vat,
      gross: treatment === 'unconfigured' ? null : vat.gross,
      vatRate: treatment === 'unconfigured' ? null : (num(rule?.rate) ?? (rule?.reverseCharge ? 0 : null)),
      vatTreatment: treatment,
      vatReason: treatment === 'unconfigured'
        ? (vatReason || 'vat_not_determined')
        : treatment === 'reverse_charge'
          ? 'reverse_charge'
          : 'standard_rate',
    },
    services,
    surchargesApplied,
    warnings,
  };
}

/**
 * Public tariff view: only the commercial values a customer-facing calculator
 * may know. The internal margin, the cost floor and any cost-model value are
 * not part of this list, so they cannot be published by mistake.
 */
export const PUBLIC_TARIFF_KEYS = [
  'minPricePerKm',
  'minTripPrice',
  'fuelSurchargePercent',
  'weightSurchargePercent',
  'weightThresholdKg',
  'handlingFee',
  'handlingAppliesTo',
  'palletFactorSmall',
  'palletFactorMedium',
  'palletFactorFull',
  'adrSurchargeFee',
  'frigoSurchargeFee',
  'urgentSurchargeFee',
  'tailLiftSurchargeFee',
  'nightSurchargeFee',
  'weekendSurchargeFee',
  'holidaySurchargeFee',
] as const;

export function toPublicTariffSettings(settings: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of PUBLIC_TARIFF_KEYS) {
    const value = settings?.[key];
    if (value === undefined || value === null || value === '') continue;
    out[key] = value;
  }
  return out;
}
