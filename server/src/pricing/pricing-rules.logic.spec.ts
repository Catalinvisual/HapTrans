import {
  PricingRuleRow,
  buildLegacyMigrationRows,
  resolvePricingRules,
  rulesVersion,
  selectRuleForDate,
  validateRuleInput,
} from './pricing-rules.logic';

const row = (over: Partial<PricingRuleRow>): PricingRuleRow => ({
  id: 'r1',
  key: 'base_rate_per_km',
  value: 1.3,
  unit: 'eur_per_km',
  enabled: true,
  validFrom: '2026-01-01',
  validTo: null,
  ...over,
});

describe('pricing rules — migration', () => {
  it('keeps every stored custom value instead of replacing it with a default', () => {
    const legacy = {
      minPricePerKm: 1.75,
      minTripPrice: 310,
      fuelSurchargePercent: 11,
      profitMarginPercent: 22,
      handlingFee: 65,
      weightSurchargePercent: 6,
      weightThresholdKg: 18000,
      palletFactorSmall: 55,
      palletFactorMedium: 82,
      palletFactorFull: 98,
      adrSurchargeFee: 130,
      frigoSurchargeFee: 140,
      urgentSurchargeFee: 175,
      tailLiftSurchargeFee: 70,
      nightSurchargeFee: 90,
      weekendSurchargeFee: 160,
      holidaySurchargeFee: 210,
    };
    const rows = buildLegacyMigrationRows(legacy, new Set(), '2026-12-03');
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));

    expect(byKey.base_rate_per_km.value).toBe(1.75);
    expect(byKey.min_trip_price.value).toBe(310);
    expect(byKey.fuel_surcharge_pct.value).toBe(11);
    expect(byKey.default_margin_pct.value).toBe(22);
    expect(byKey.handling_fee.value).toBe(65);
    expect(byKey.pallet_factor_0_5.value).toBe(55);
    expect(byKey.adr_fee.value).toBe(130);
    expect(byKey.holiday_fee.value).toBe(210);
    // New rules (no legacy field) are seeded with their documented default so
    // behaviour does not change; a rule with no default stays unconfigured.
    expect(byKey.handling_applies_to.valueText).toBe('groupage');
    expect(byKey.quote_validity_days.value).toBe(14);
    expect(byKey.min_price_per_km).toBeUndefined();
    for (const r of rows) expect(r.validFrom).toBe('2026-12-03');
  });

  it('is idempotent: keys already migrated are never inserted twice', () => {
    const rows = buildLegacyMigrationRows({ minPricePerKm: 2 }, new Set(['base_rate_per_km']), '2026-12-03');
    expect(rows.find((r) => r.key === 'base_rate_per_km')).toBeUndefined();
    expect(rows.length).toBeGreaterThan(0);
  });

  it('does not invent values for keys missing from the legacy JSON', () => {
    const rows = buildLegacyMigrationRows({ minPricePerKm: 1.4 }, new Set(), '2026-12-03');
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(byKey.fuel_surcharge_pct).toBeUndefined();
    expect(byKey.min_trip_price).toBeUndefined();
  });
});

describe('pricing rules — resolution by date', () => {
  const history: PricingRuleRow[] = [
    row({ id: 'old', value: 1.3, validFrom: '2026-01-01', validTo: '2026-05-31' }),
    row({ id: 'new', value: 1.55, validFrom: '2026-06-01', validTo: null }),
    row({ id: 'future', key: 'fuel_surcharge_pct', unit: 'percent', value: 12, validFrom: '2027-01-01' }),
  ];

  it('selects the rule in force on the calculation date', () => {
    expect(selectRuleForDate(history, 'base_rate_per_km', '2026-03-15')!.id).toBe('old');
    expect(selectRuleForDate(history, 'base_rate_per_km', '2026-07-01')!.id).toBe('new');
    expect(selectRuleForDate(history, 'fuel_surcharge_pct', '2026-07-01')).toBeNull();
    expect(selectRuleForDate(history, 'fuel_surcharge_pct', '2027-02-01')!.id).toBe('future');
  });

  it('reports active, disabled and unconfigured rules separately', () => {
    const resolved = resolvePricingRules(
      [
        row({ key: 'base_rate_per_km', value: 1.4 }),
        row({ key: 'default_margin_pct', unit: 'percent', value: 18 }),
        row({ key: 'fuel_surcharge_pct', unit: 'percent', value: 9, enabled: false }),
      ],
      '2026-06-01',
    );
    expect(resolved.states.base_rate_per_km).toBe('active');
    expect(resolved.states.fuel_surcharge_pct).toBe('disabled');
    expect(resolved.states.adr_fee).toBe('unconfigured');
    expect(resolved.settings.minPricePerKm).toBe(1.4);
    expect(resolved.settings.fuelSurchargePercent).toBeUndefined();
    expect(resolved.disabled).toContain('fuel_surcharge_pct');
    expect(resolved.unconfigured).toContain('adr_fee');
    expect(resolved.missingRequired).toEqual([]);
  });

  it('never turns an absent optional rule into a zero value', () => {
    const resolved = resolvePricingRules([row({})], '2026-06-01');
    expect(resolved.states.fuel_surcharge_pct).toBe('unconfigured');
    expect(resolved.settings.fuelSurchargePercent).toBeUndefined();
    expect(resolved.settings).not.toHaveProperty('adrSurchargeFee');
  });

  it('flags a disabled or missing required rule instead of pricing with zero', () => {
    const disabled = resolvePricingRules([row({ key: 'base_rate_per_km', enabled: false })], '2026-06-01');
    expect(disabled.missingRequired).toContain('base_rate_per_km');
    const missing = resolvePricingRules([], '2026-06-01');
    expect(missing.missingRequired).toEqual(expect.arrayContaining(['base_rate_per_km', 'default_margin_pct']));
  });

  it('keeps a stable version per set of rules and changes it when a value changes', () => {
    const a = resolvePricingRules([row({})], '2026-06-01');
    const b = resolvePricingRules([row({})], '2026-06-01');
    const c = resolvePricingRules([row({ value: 1.4 })], '2026-06-01');
    expect(a.version).toBe(b.version);
    expect(a.version).not.toBe(c.version);
    expect(a.version).toHaveLength(12);
    expect(rulesVersion([])).toHaveLength(12);
  });
});

describe('pricing rules — validation', () => {
  it('rejects an unknown rule key', () => {
    const errors = validateRuleInput({ key: 'nope', value: 1, validFrom: '2026-06-01' });
    expect(errors[0].field).toBe('key');
  });

  it('rejects a missing or non numeric value', () => {
    expect(validateRuleInput({ key: 'min_trip_price', validFrom: '2026-06-01' })[0].field).toBe('value');
    expect(validateRuleInput({ key: 'min_trip_price', value: 'abc', validFrom: '2026-06-01' })[0].field).toBe('value');
  });

  it('rejects values outside the catalogue bounds', () => {
    expect(validateRuleInput({ key: 'default_margin_pct', value: 96, validFrom: '2026-06-01' })
      .some((e) => e.field === 'value')).toBe(true);
    expect(validateRuleInput({ key: 'base_rate_per_km', value: -1, validFrom: '2026-06-01' })
      .some((e) => e.field === 'value')).toBe(true);
    expect(validateRuleInput({ key: 'pallet_factor_0_5', value: 400, validFrom: '2026-06-01' })
      .some((e) => e.field === 'value')).toBe(true);
  });

  it('rejects a malformed period and a validTo before validFrom', () => {
    expect(validateRuleInput({ key: 'min_trip_price', value: 250, validFrom: '01-06-2026' })
      .some((e) => e.field === 'validFrom')).toBe(true);
    expect(validateRuleInput({ key: 'min_trip_price', value: 250, validFrom: '2026-06-10', validTo: '2026-06-01' })
      .some((e) => e.field === 'validTo')).toBe(true);
  });

  it('rejects a unit that does not match the catalogue', () => {
    expect(validateRuleInput({ key: 'min_trip_price', value: 250, unit: 'percent', validFrom: '2026-06-01' })
      .some((e) => e.field === 'unit')).toBe(true);
  });

  it('rejects ambiguous overlapping periods for the same rule', () => {
    const existing = [row({ key: 'min_trip_price', unit: 'eur', value: 250, validFrom: '2026-01-01', validTo: '2026-12-31' })];
    const errors = validateRuleInput({ key: 'min_trip_price', value: 300, validFrom: '2026-06-01' }, existing);
    expect(errors.some((e) => e.field === 'overlap')).toBe(true);
  });

  it('accepts a new period that starts after the previous one ends', () => {
    const existing = [row({ key: 'min_trip_price', unit: 'eur', value: 250, validFrom: '2026-01-01', validTo: '2026-05-31' })];
    expect(validateRuleInput({ key: 'min_trip_price', value: 300, validFrom: '2026-06-01' }, existing)).toEqual([]);
  });

  it('validates the mode selection of the handling rule', () => {
    expect(validateRuleInput({ key: 'handling_applies_to', valueText: 'groupage,express', validFrom: '2026-06-01' })).toEqual([]);
    expect(validateRuleInput({ key: 'handling_applies_to', valueText: 'boat', validFrom: '2026-06-01' })
      .some((e) => e.field === 'value')).toBe(true);
  });
});
