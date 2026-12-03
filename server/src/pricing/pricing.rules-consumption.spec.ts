import { PricingService } from './pricing.service';
import { buildLegacyMigrationRows, resolvePricingRules } from './pricing-rules.logic';
import { PRICING_BASELINE } from './__fixtures__/pricing-baseline';
import { PRICING_STEP2 } from './__fixtures__/pricing-step2';

/**
 * The engine must price from resolved rules and nothing else: a disabled rule
 * is skipped, an absent required rule stops the price, and migrating the
 * stored settings into rules changes none of the 12 approved prices.
 */
describe('PricingService — consumes resolved rules', () => {
  const service = new PricingService();
  const DATE = '2026-06-01';

  it('reproduces all 12 approved prices from migrated rules', () => {
    for (const scenario of PRICING_STEP2) {
      const baseline = PRICING_BASELINE.find((b) => b.id === scenario.id)!;
      const rows = buildLegacyMigrationRows(baseline.settings, new Set(), '2026-01-01');
      const resolved = resolvePricingRules(rows, DATE);

      const result = service.computeQuote(
        resolved.settings,
        baseline.distanceKm,
        baseline.body,
        baseline.fleetCostPerKm,
        { version: resolved.version, source: resolved.source, disabled: resolved.disabled, unconfigured: resolved.unconfigured },
      );

      expect(result.success).toBe(true);
      expect(result.recommendedPrice).toBe(scenario.after);
      expect(result.rules!.version).toBe(resolved.version);
    }
  });

  it('skips a disabled rule instead of applying zero as if it were configured', () => {
    const source = buildLegacyMigrationRows({ ...PRICING_BASELINE[1].settings, fuelSurchargePercent: 8 }, new Set(), '2026-01-01');
    const rows = source.map((r) => (r.key === 'fuel_surcharge_pct' ? { ...r, enabled: false } : r));
    const resolved = resolvePricingRules(rows, DATE);

    const withDisabledFuel = service.computeQuote(resolved.settings, 1000, { pallets: 20 }, null, {
      version: resolved.version, disabled: resolved.disabled, unconfigured: resolved.unconfigured,
    });
    const withZeroFuel = service.computeQuote({ ...resolved.settings, fuelSurchargePercent: 0 }, 1000, { pallets: 20 }, null);

    expect(resolved.settings.fuelSurchargePercent).toBeUndefined();
    expect(withDisabledFuel.rules!.disabled).toContain('fuel_surcharge_pct');
    expect(withDisabledFuel.warnings).not.toContain('rule_disabled');
    expect(withDisabledFuel.recommendedPrice).toBe(withZeroFuel.recommendedPrice);
    expect(withDisabledFuel.breakdown.some((line) => line.key === 'fuel_surcharge')).toBe(false);
  });

  it('refuses to price when a required rule is missing', () => {
    const result = service.computeQuote({}, 500, { pallets: 10 }, null, { version: 'none' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('pricing_rules_incomplete');
    expect(result.missingRules).toEqual(expect.arrayContaining(['base_rate_per_km', 'default_margin_pct']));
  });

  it('prices with the rules in force on the calculation date, not today', () => {
    const rows = [
      ...buildLegacyMigrationRows({ ...PRICING_BASELINE[1].settings, minPricePerKm: 1.3 }, new Set(), '2026-01-01'),
    ].map((r) => (r.key === 'base_rate_per_km' ? { ...r, validTo: '2026-05-31' } : r));
    rows.push({
      key: 'base_rate_per_km', value: 1.8, valueText: null, unit: 'eur_per_km', enabled: true, validFrom: '2026-06-01',
    });
    const may = resolvePricingRules(rows, '2026-03-01');
    const june = resolvePricingRules(rows, '2026-06-01');
    expect(may.settings.minPricePerKm).toBe(1.3);
    expect(june.settings.minPricePerKm).toBe(1.8);
    const priceMay = service.computeQuote(may.settings, 1000, { pallets: 20 }, null);
    const priceJune = service.computeQuote(june.settings, 1000, { pallets: 20 }, null);
    expect(priceJune.recommendedPrice).toBeGreaterThan(priceMay.recommendedPrice);
  });
});
