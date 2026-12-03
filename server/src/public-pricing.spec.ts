import { AppController } from './app.controller';
import { PricingService } from './pricing/pricing.service';

/**
 * Public endpoints must never leak the internal half of a calculation: trip
 * cost, fleet cost, break-even, cost floor, profit, margin, the rules version
 * or the arithmetic formulas. The projection is done on the server, so hiding
 * a field in the frontend is not what protects it.
 */
describe('public pricing endpoints', () => {
  let controller: AppController;
  let settings: any;
  let fleetRows: any[];

  const build = () => {
    const pricingRules = {
      settingsFor: jest.fn(async () => settings),
      resolve: jest.fn(async () => ({
        settings,
        version: 'abc123def456',
        source: 'database',
        disabled: [],
        unconfigured: [],
        missingRequired: [],
      })),
    };
    controller = new AppController(
      { query: jest.fn(async () => fleetRows) } as any,
      { getHello: () => 'ok' } as any,
      {} as any,
      { geocode: jest.fn(async () => null), calculateRoute: jest.fn(async () => null) } as any,
      new PricingService(),
      pricingRules as any,
    );
    return pricingRules;
  };

  beforeEach(() => {
    settings = {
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
    };
    fleetRows = [{ cost_per_km: 1.1 }];
    build();
  });

  const allText = (value: any): string => JSON.stringify(value).toLowerCase();

  it('publishes a price without any internal figure', async () => {
    const res: any = await controller.calculateQuote({ from: 'A', to: 'B', distanceKm: 1000, pallets: 10 });

    expect(res.success).toBe(true);
    expect(typeof res.recommendedPrice).toBe('number');
    expect(res.price.net).toBeGreaterThan(0);

    const text = allText(res);
    expect(text).not.toContain('margin_capped');
    for (const forbidden of [
      'margin', 'costfloor', 'break_even', 'breakeven', 'estimatedprofit',
      'costbasis', 'fleet', 'rulesversion', 'abc123def456', 'costcomplete',
      'fleet_average', 'netcommercial', 'formula', 'no_fleet_cost_rate',
    ]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('keeps the customer-facing services and the estimate range', async () => {
    const res: any = await controller.calculateQuote({
      from: 'A', to: 'B', distanceKm: 1000, pallets: 10, adr: true,
    });
    expect(res.minEstimate).toBeGreaterThan(0);
    expect(res.maxEstimate).toBeGreaterThanOrEqual(res.minEstimate);
    expect(res.minEstimate).toBeLessThanOrEqual(res.recommendedPrice);
    expect(res.services.map((l: any) => l.key)).toContain('transport');
    expect(res.services.map((l: any) => l.key)).toContain('adr');
    expect(res.surchargesApplied.adr).toBe(100);
    // The itemisation is additive: it never contradicts the total.
    const sum = res.services.reduce((total: number, line: any) => total + line.amount, 0);
    expect(Number(sum.toFixed(2))).toBe(res.price.net);
  });

  it('returns VAT as undetermined instead of assuming zero', async () => {
    const res: any = await controller.calculateQuote({ from: 'A', to: 'B', distanceKm: 1000 });
    expect(res.price.vat).toBeNull();
    expect(res.price.gross).toBeNull();
    expect(res.price.vatTreatment).toBe('unconfigured');
  });

  it('fails with a generic error, not with the missing rule', async () => {
    const pricingRules = build();
    pricingRules.resolve.mockResolvedValue({
      settings: {}, version: 'v', source: 'database', disabled: [], unconfigured: [], missingRequired: ['base_rate_per_km'],
    });
    const res: any = await controller.calculateQuote({ from: 'A', to: 'B', distanceKm: 1000 });
    expect(res).toEqual({ success: false, error: 'pricing_unavailable' });
  });

  it('asks for both addresses without exposing anything else', async () => {
    const res: any = await controller.calculateQuote({ from: 'A' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('origin_and_destination_required');
  });

  it('sanitises the public tariff settings', async () => {
    const res: any = await controller.getTariffSettings();
    expect(res.minPricePerKm).toBe(1.3);
    expect(res.adrSurchargeFee).toBe(100);
    expect(res.profitMarginPercent).toBeUndefined();
    expect(res.minPricePerKmFloor).toBeUndefined();
  });

  it('keeps the authenticated price endpoint complete for internal users', async () => {
    const res: any = await controller.quotePrice({ distanceKm: 1000, pallets: 10 });
    expect(res.success).toBe(true);
    expect(res.marginPercent).toBe(15);
    expect(res.costFloorPrice).not.toBeUndefined();
    expect(res.rules.version).toBe('abc123def456');
  });
});
