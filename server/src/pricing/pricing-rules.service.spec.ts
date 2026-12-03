import { DataSource } from 'typeorm';
import { PricingRulesService } from './pricing-rules.service';

/**
 * In-memory stand-in for the `pricing_rules` table. It answers only the three
 * statements the repository issues, which keeps the migration and save tests
 * honest about the SQL they exercise without a database.
 */
function makeDataSource(options: {
  rules?: any[];
  cms?: Record<string, any> | null;
  failRulesTable?: boolean;
} = {}) {
  const state = {
    rules: (options.rules || []).map((r, index) => ({
      id: r.id || `r${index + 1}`,
      companyId: null,
      valueText: null,
      notes: null,
      enabled: true,
      validTo: null,
      ...r,
    })),
    cms: options.cms,
    writes: 0,
  };
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    if (sql.includes('FROM website_cms')) {
      return state.cms === undefined || state.cms === null ? [] : [{ value: JSON.stringify(state.cms) }];
    }
    if (sql.includes('FROM pricing_rules')) {
      if (options.failRulesTable) throw new Error('relation "pricing_rules" does not exist');
      return state.rules;
    }
    if (sql.startsWith('INSERT INTO pricing_rules')) {
      state.writes += 1;
      const created = {
        id: `r${state.rules.length + 1}`,
        companyId: null,
        key: params[0],
        value: params[1],
        valueText: params[2],
        unit: params[3],
        enabled: params[4],
        validFrom: params[5],
        validTo: params[6],
        notes: params[7],
      };
      state.rules.push(created as any);
      return [created];
    }
    if (sql.startsWith('UPDATE pricing_rules')) {
      state.writes += 1;
      const target = state.rules.find((r) => r.id === params[1]);
      if (target) target.validTo = params[0];
      return [];
    }
    return [];
  });
  return { dataSource: { query } as unknown as DataSource, state };
}

const LEGACY = {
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

describe('PricingRulesService — migration', () => {
  it('migrates the stored tariff settings with their real values', async () => {
    const { dataSource, state } = makeDataSource({ cms: LEGACY });
    const service = new PricingRulesService(dataSource);

    const result = await service.migrateLegacy();

    expect(result.inserted).toBeGreaterThan(0);
    const byKey = Object.fromEntries(state.rules.map((r) => [r.key, r]));
    expect(Number(byKey.base_rate_per_km.value)).toBe(1.75);
    expect(Number(byKey.default_margin_pct.value)).toBe(22);
    expect(Number(byKey.handling_fee.value)).toBe(65);
    expect(byKey.handling_applies_to.valueText).toBe('groupage');
    // A rule with no stored value and no default is not invented.
    expect(byKey.min_price_per_km).toBeUndefined();
  });

  it('is idempotent on a second start', async () => {
    const { dataSource } = makeDataSource({ cms: LEGACY });
    const service = new PricingRulesService(dataSource);
    await service.migrateLegacy();
    const second = await service.migrateLegacy();
    expect(second.inserted).toBe(0);
  });

  it('seeds the documented defaults only when no stored settings exist', async () => {
    const { dataSource, state } = makeDataSource({ cms: null });
    const service = new PricingRulesService(dataSource);
    const result = await service.migrateLegacy();
    expect(result.inserted).toBeGreaterThan(0);
    const base = state.rules.find((r) => r.key === 'base_rate_per_km');
    expect(Number(base!.value)).toBe(1.3);
  });

  it('skips the migration when the table is not available yet', async () => {
    const { dataSource } = makeDataSource({ cms: LEGACY, failRulesTable: true });
    const service = new PricingRulesService(dataSource);
    await expect(service.migrateLegacy()).resolves.toEqual(
      expect.objectContaining({ inserted: 0 }),
    );
  });
});

describe('PricingRulesService — resolution', () => {
  it('falls back to the stored tariff JSON when the table is unavailable', async () => {
    const { dataSource } = makeDataSource({ cms: LEGACY, failRulesTable: true });
    const service = new PricingRulesService(dataSource);
    const resolved = await service.resolve('2026-06-01');
    expect(resolved.source).toBe('legacy_fallback');
    expect(resolved.settings.minPricePerKm).toBe(1.75);
    expect(resolved.missingRequired).toEqual([]);
  });

  it('prefers the dated rules once they exist', async () => {
    const { dataSource } = makeDataSource({
      cms: LEGACY,
      rules: [
        { key: 'base_rate_per_km', value: 1.4, unit: 'eur_per_km', validFrom: '2026-01-01', enabled: true },
        { key: 'default_margin_pct', value: 18, unit: 'percent', validFrom: '2026-01-01', enabled: true },
      ],
    });
    const service = new PricingRulesService(dataSource);
    const resolved = await service.resolve('2026-06-01');
    expect(resolved.source).toBe('database');
    expect(resolved.settings.minPricePerKm).toBe(1.4);
    expect(resolved.quote.validityDays).toBeNull();
  });
});

describe('PricingRulesService — saving new versions', () => {
  it('closes the previous open period and keeps history for the old date', async () => {
    const { dataSource, state } = makeDataSource({
      rules: [
        { id: 'old', key: 'base_rate_per_km', value: 1.3, unit: 'eur_per_km', validFrom: '2026-01-01', enabled: true },
        { id: 'margin', key: 'default_margin_pct', value: 15, unit: 'percent', validFrom: '2026-01-01', enabled: true },
      ],
    });
    const service = new PricingRulesService(dataSource);

    const saved = await service.save([{ key: 'base_rate_per_km', value: 1.6, validFrom: '2026-06-01' }]);
    expect(saved.success).toBe(true);
    expect(saved.inserted).toBe(1);

    const before = await service.resolve('2026-03-01');
    const after = await service.resolve('2026-07-01');
    expect(before.settings.minPricePerKm).toBe(1.3);
    expect(after.settings.minPricePerKm).toBe(1.6);
    expect(state.rules.find((r) => r.id === 'old')!.validTo).toBe('2026-05-31');
    expect(before.version).not.toBe(after.version);
  });

  it('writes nothing when any submitted rule is invalid', async () => {
    const { dataSource, state } = makeDataSource({
      rules: [
        { id: 'margin', key: 'default_margin_pct', value: 15, unit: 'percent', validFrom: '2026-01-01', enabled: true },
      ],
    });
    const service = new PricingRulesService(dataSource);
    const result = await service.save([
      { key: 'base_rate_per_km', value: 1.5, validFrom: '2026-06-01' },
      { key: 'default_margin_pct', value: 99, validFrom: '2026-06-01' },
    ]);
    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.field === 'value')).toBe(true);
    expect(state.writes).toBe(0);
    expect(state.rules.find((r) => r.key === 'default_margin_pct')!.value).toBe(15);
  });

  it('rejects a period that would overlap a future rule', async () => {
    const { dataSource } = makeDataSource({
      rules: [
        { id: 'future', key: 'min_trip_price', value: 300, unit: 'eur', validFrom: '2027-01-01', enabled: true },
      ],
    });
    const service = new PricingRulesService(dataSource);
    const result = await service.save([{ key: 'min_trip_price', value: 280, validFrom: '2026-06-01' }]);
    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.field === 'overlap')).toBe(true);
  });

  it('accepts a disabled rule without treating it as a zero value', async () => {
    const { dataSource } = makeDataSource();
    const service = new PricingRulesService(dataSource);
    const saved = await service.save([{ key: 'fuel_surcharge_pct', value: 9, enabled: false, validFrom: '2026-06-01' }]);
    expect(saved.success).toBe(true);
    const resolved = await service.resolve('2026-06-01');
    expect(resolved.states.fuel_surcharge_pct).toBe('disabled');
    expect(resolved.settings.fuelSurchargePercent).toBeUndefined();
  });

  it('rejects an empty payload', async () => {
    const { dataSource } = makeDataSource();
    const service = new PricingRulesService(dataSource);
    const result = await service.save([]);
    expect(result.success).toBe(false);
  });
});
