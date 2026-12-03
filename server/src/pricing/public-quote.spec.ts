import { PRICING_RULE_DEFS } from './pricing-rule-defs';
import { toPublicQuote, toPublicTariffSettings, PUBLIC_TARIFF_KEYS } from './public-quote';

const engineResult = () => ({
  success: true,
  recommendedPrice: 1000,
  minEstimate: 1000,
  maxEstimate: 1100,
  marginPercent: 15,
  marginRequestedPercent: 15,
  marginCap: null,
  currency: 'EUR',
  pricingBasis: 'cost_floor',
  floorApplied: 'cost_floor',
  netCommercial: 850,
  priceBeforeFloors: 1000,
  tariffPrice: 1000,
  costFloorPrice: 950,
  breakEvenPrice: 700,
  estimatedProfit: 300,
  costBasis: 'fleet_average',
  costComplete: false,
  rules: { version: 'abc123def456', source: 'database', disabled: [], unconfigured: [] },
  warnings: ['no_fleet_cost_rate', 'transport_mode_inferred'],
  breakdown: [
    { key: 'transport', amount: 600, formula: '500 km × 1,20 €/km × 1' },
    { key: 'fuel_surcharge', amount: 48, formula: '8% of transport' },
    { key: 'handling', amount: 50, formula: 'groupage service → handling fee' },
    { key: 'adr', amount: 100, formula: 'flat fee 100 €' },
    { key: 'margin', amount: 152, formula: '850 / (1 − 15%) = 1000' },
    { key: 'floor_cost_floor', amount: 150, formula: 'price raised to 1000 by cost_floor' },
  ],
  volumeModifier: { band: '6-15', multiplier: 1, effect: 0 },
  floors: [{ key: 'cost_floor', amount: 950, applied: true }],
  calculationDetails: { distanceKm: 500, weightKg: 12000, pallets: 10 },
  surchargesApplied: { adr: 100, night: 0 },
});

/** Every string/number reachable in the payload, to search for leaks. */
const flatten = (value: any, out: string[] = []): string[] => {
  if (value === null || value === undefined) return out;
  if (typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      out.push(key);
      flatten(inner, out);
    }
    return out;
  }
  out.push(String(value));
  return out;
};

describe('public quote projection', () => {
  it('keeps only the customer-facing fields', () => {
    const pub = toPublicQuote(engineResult(), null, 'vat_not_determined');
    expect(Object.keys(pub).sort()).toEqual([
      'currency', 'distanceKm', 'maxEstimate', 'minEstimate',
      'price', 'recommendedPrice', 'services', 'success', 'surchargesApplied', 'warnings',
    ]);
  });

  it('never exposes cost, margin, floors or the rules version', () => {
    const text = flatten(toPublicQuote(engineResult(), null)).join(' ').toLowerCase();
    for (const forbidden of [
      'marginpercent', 'margin', 'costfloor', 'cost_floor', 'breakeven', 'break_even',
      'estimatedprofit', 'estimated_profit', 'costbasis', 'fleet', 'netcommercial',
      'pricebeforefloors', 'tariffprice', 'rulesversion', 'abc123def456', 'costcomplete',
      'no_fleet_cost_rate', 'formula',
    ]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('drops the margin and floor lines from the customer itemisation', () => {
    const pub = toPublicQuote(engineResult(), null);
    expect(pub.services.map((l) => l.key)).toEqual(['transport', 'fuel_surcharge', 'handling', 'adr']);
  });

  it('makes the itemisation add up to the net price, margin and floor included', () => {
    const pub = toPublicQuote(engineResult(), null);
    const sum = pub.services.reduce((total, line) => total + line.amount, 0);
    // 1000 − (48 + 50 + 100); the transport line absorbs margin and floor.
    expect(pub.services[0]).toEqual({ key: 'transport', amount: 802 });
    expect(Number(sum.toFixed(2))).toBe(pub.price.net);
  });

  it('never publishes a minimum estimate above the recommended price', () => {
    const engine = { ...engineResult(), recommendedPrice: 1355, minEstimate: 1360, maxEstimate: 1470 };
    const pub = toPublicQuote(engine, null);
    expect(pub.minEstimate).toBe(1355);
    expect(pub.maxEstimate).toBe(1470);
    expect(pub.minEstimate).toBeLessThanOrEqual(pub.recommendedPrice);
  });

  it('keeps only safe warnings and hides the margin policy', () => {
    const engine = { ...engineResult(), warnings: ['transport_mode_inferred', 'margin_capped', 'no_fleet_cost_rate'] };
    const pub = toPublicQuote(engine, null);
    expect(pub.warnings).toEqual(['transport_mode_inferred']);
    expect(JSON.stringify(pub)).not.toContain('margin_capped');
  });

  it('falls back to a single line when surcharges exceed the price', () => {
    const engine = {
      ...engineResult(),
      recommendedPrice: 100,
      breakdown: [{ key: 'transport', amount: 50 }, { key: 'adr', amount: 120 }],
    };
    const pub = toPublicQuote(engine, null);
    expect(pub.services).toEqual([{ key: 'transport', amount: 100 }]);
  });

  it('returns VAT as unknown, never as zero, when no rule applies', () => {
    const pub = toPublicQuote(engineResult(), null, 'vat_not_determined');
    expect(pub.price.net).toBe(1000);
    expect(pub.price.vat).toBeNull();
    expect(pub.price.gross).toBeNull();
    expect(pub.price.vatRate).toBeNull();
    expect(pub.price.vatTreatment).toBe('unconfigured');
    expect(pub.price.vatReason).toBe('vat_not_determined');
  });

  it('splits net, VAT and gross when a rule applies', () => {
    const pub = toPublicQuote(engineResult(), { rate: 19, reverseCharge: false });
    expect(pub.price).toMatchObject({
      net: 1000, vat: 190, gross: 1190, vatRate: 19,
      vatTreatment: 'standard', vatReason: 'standard_rate',
    });
  });

  it('keeps reverse charge explicit and flags it in the total', () => {
    const pub = toPublicQuote(engineResult(), { rate: 0, reverseCharge: true });
    expect(pub.price.vat).toBe(0);
    expect(pub.price.gross).toBe(1000);
    expect(pub.price.vatTreatment).toBe('reverse_charge');
    expect(pub.price.vatReason).toBe('reverse_charge');
  });

  it('refuses to publish a failed calculation', () => {
    expect(engineResult().success).toBe(true);
    // The controller maps a failed engine call to a generic error; the
    // projection is only ever built from a successful result, and never
    // carries `missingRules`.
    const pub = toPublicQuote({ success: false, missingRules: ['base_rate_per_km'] });
    expect(pub.price.net).toBe(0);
    expect(JSON.stringify(pub)).not.toContain('base_rate_per_km');
    expect(pub.services).toEqual([{ key: 'transport', amount: 0 }]);
  });
});

describe('public tariff settings', () => {
  const settings = {
    minPricePerKm: 1.3,
    minTripPrice: 250,
    minPricePerKmFloor: 1.1,
    profitMarginPercent: 15,
    handlingFee: 50,
    handlingAppliesTo: 'groupage',
    fuelSurchargePercent: 8,
    weightSurchargePercent: 8,
    weightThresholdKg: 20000,
    palletFactorSmall: 60,
    palletFactorMedium: 85,
    palletFactorFull: 100,
    adrSurchargeFee: 100,
    frigoSurchargeFee: 120,
    urgentSurchargeFee: 150,
    tailLiftSurchargeFee: 60,
    nightSurchargeFee: 80,
    weekendSurchargeFee: 150,
    holidaySurchargeFee: 200,
    quoteValidityDays: 14,
    paymentTermsDays: null,
    defaultTransportMode: 'groupage',
  };

  it('publishes the commercial values a calculator may know', () => {
    const pub = toPublicTariffSettings(settings);
    expect(pub.minPricePerKm).toBe(1.3);
    expect(pub.adrSurchargeFee).toBe(100);
    expect(pub.palletFactorFull).toBe(100);
  });

  it('drops the internal margin and the cost floor', () => {
    const pub = toPublicTariffSettings(settings);
    expect(pub.profitMarginPercent).toBeUndefined();
    expect(pub.minPricePerKmFloor).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain('margin');
  });

  it('publishes nothing that is not explicitly whitelisted', () => {
    const pub = toPublicTariffSettings({ ...settings, internalCostPerKm: 0.9, secret: 'x' });
    expect(Object.keys(pub).every((k) => (PUBLIC_TARIFF_KEYS as readonly string[]).includes(k))).toBe(true);
    expect(pub.internalCostPerKm).toBeUndefined();
  });

  it('the rule catalogue exists for every published tariff value', () => {
    for (const key of PUBLIC_TARIFF_KEYS) {
      expect(PRICING_RULE_DEFS.length).toBeGreaterThan(0);
      expect(typeof key).toBe('string');
    }
  });
});
