/**
 * The single catalogue of commercial pricing rules.
 *
 * Everything the Pricing Engine needs is declared here once: the storage key,
 * the unit, the default, valid bounds, the section it belongs to and the legacy
 * `tariff_settings` field it was migrated from. Defaults exist ONLY here — the
 * engine, the API and the settings screen all read them from this catalogue.
 */
export type PricingRuleUnit = 'eur' | 'eur_per_km' | 'percent' | 'kg' | 'days' | 'modes';
export type PricingRuleSection = 'commercial' | 'minimum' | 'surcharges' | 'volume' | 'quote';

export interface PricingRuleDef {
  key: string;
  /** Field name in the legacy `tariff_settings` JSON (null for new rules). */
  legacyKey: string | null;
  unit: PricingRuleUnit;
  section: PricingRuleSection;
  defaultValue: number | string | null;
  min?: number;
  max?: number;
  /** Core rules are required to price a trip; optional ones can be unconfigured. */
  required?: boolean;
  /** Trip flag that selects this service, when the rule is a surcharge. */
  serviceFlag?: 'adr' | 'frigo' | 'urgent' | 'tailLift' | 'night' | 'weekend' | 'holiday';
  labelKey: string;
}

export const PRICING_RULE_DEFS: PricingRuleDef[] = [
  {
    key: 'base_rate_per_km', legacyKey: 'minPricePerKm', unit: 'eur_per_km',
    section: 'commercial', defaultValue: 1.30, min: 0.01, max: 50, required: true,
    labelKey: 'rule_base_rate_per_km',
  },
  {
    key: 'default_margin_pct', legacyKey: 'profitMarginPercent', unit: 'percent',
    section: 'commercial', defaultValue: 15, min: 0, max: 95, required: true,
    labelKey: 'rule_default_margin_pct',
  },
  {
    key: 'handling_fee', legacyKey: 'handlingFee', unit: 'eur',
    section: 'commercial', defaultValue: 50, min: 0, max: 10000,
    labelKey: 'rule_handling_fee',
  },
  {
    key: 'handling_applies_to', legacyKey: null, unit: 'modes',
    section: 'commercial', defaultValue: 'groupage',
    labelKey: 'rule_handling_applies_to',
  },
  {
    key: 'fuel_surcharge_pct', legacyKey: 'fuelSurchargePercent', unit: 'percent',
    section: 'surcharges', defaultValue: 8, min: 0, max: 100,
    labelKey: 'rule_fuel_surcharge_pct',
  },
  {
    key: 'weight_surcharge_pct', legacyKey: 'weightSurchargePercent', unit: 'percent',
    section: 'surcharges', defaultValue: 8, min: 0, max: 100,
    labelKey: 'rule_weight_surcharge_pct',
  },
  {
    key: 'weight_threshold_kg', legacyKey: 'weightThresholdKg', unit: 'kg',
    section: 'surcharges', defaultValue: 20000, min: 0, max: 60000,
    labelKey: 'rule_weight_threshold_kg',
  },
  {
    key: 'pallet_factor_0_5', legacyKey: 'palletFactorSmall', unit: 'percent',
    section: 'volume', defaultValue: 60, min: 0, max: 300,
    labelKey: 'rule_pallet_factor_0_5',
  },
  {
    key: 'pallet_factor_6_15', legacyKey: 'palletFactorMedium', unit: 'percent',
    section: 'volume', defaultValue: 85, min: 0, max: 300,
    labelKey: 'rule_pallet_factor_6_15',
  },
  {
    key: 'pallet_factor_16_33', legacyKey: 'palletFactorFull', unit: 'percent',
    section: 'volume', defaultValue: 100, min: 0, max: 300,
    labelKey: 'rule_pallet_factor_16_33',
  },
  {
    key: 'adr_fee', legacyKey: 'adrSurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 100, min: 0, max: 100000, serviceFlag: 'adr',
    labelKey: 'rule_adr_fee',
  },
  {
    key: 'frigo_fee', legacyKey: 'frigoSurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 120, min: 0, max: 100000, serviceFlag: 'frigo',
    labelKey: 'rule_frigo_fee',
  },
  {
    key: 'urgent_fee', legacyKey: 'urgentSurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 150, min: 0, max: 100000, serviceFlag: 'urgent',
    labelKey: 'rule_urgent_fee',
  },
  {
    key: 'tail_lift_fee', legacyKey: 'tailLiftSurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 60, min: 0, max: 100000, serviceFlag: 'tailLift',
    labelKey: 'rule_tail_lift_fee',
  },
  {
    key: 'night_fee', legacyKey: 'nightSurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 80, min: 0, max: 100000, serviceFlag: 'night',
    labelKey: 'rule_night_fee',
  },
  {
    key: 'weekend_fee', legacyKey: 'weekendSurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 150, min: 0, max: 100000, serviceFlag: 'weekend',
    labelKey: 'rule_weekend_fee',
  },
  {
    key: 'holiday_fee', legacyKey: 'holidaySurchargeFee', unit: 'eur',
    section: 'surcharges', defaultValue: 200, min: 0, max: 100000, serviceFlag: 'holiday',
    labelKey: 'rule_holiday_fee',
  },
  {
    // A real minimum price per km, distinct from the base rate. Unconfigured by
    // default: turning it on at the base rate would cancel the groupage discount.
    key: 'min_price_per_km', legacyKey: null, unit: 'eur_per_km',
    section: 'minimum', defaultValue: null, min: 0.01, max: 50,
    labelKey: 'rule_min_price_per_km',
  },
  {
    key: 'min_trip_price', legacyKey: 'minTripPrice', unit: 'eur',
    section: 'minimum', defaultValue: 250, min: 0, max: 100000,
    labelKey: 'rule_min_trip_price',
  },
  {
    key: 'quote_validity_days', legacyKey: null, unit: 'days',
    section: 'quote', defaultValue: 14, min: 1, max: 365,
    labelKey: 'rule_quote_validity_days',
  },
  {
    // No universal default: payment terms exist only when a value was agreed.
    // The rule stays unconfigured instead of silently becoming 14 days.
    key: 'payment_terms_days', legacyKey: null, unit: 'days',
    section: 'quote', defaultValue: null, min: 0, max: 365,
    labelKey: 'rule_payment_terms_days',
  },
];

export const PRICING_RULE_BY_KEY: Record<string, PricingRuleDef> = Object.fromEntries(
  PRICING_RULE_DEFS.map((def) => [def.key, def]),
);
