import { PricingService } from './pricing.service';
import { defaultTariffSettings } from './pricing-settings';

/**
 * The transport mode is a business classification (FTL / groupage / express),
 * not a pallet count, and the 95% margin cap is reported instead of quietly
 * replacing the requested value.
 */
describe('PricingService — transport mode and margin cap', () => {
  const service = new PricingService();
  const settings = (overrides: Record<string, unknown> = {}) => ({
    ...defaultTariffSettings(),
    minPricePerKm: 1.3,
    minTripPrice: 250,
    handlingFee: 50,
    fuelSurchargePercent: 0,
    weightSurchargePercent: 0,
    profitMarginPercent: 15,
    ...overrides,
  });
  const trip = (body: any, overrides: Record<string, unknown> = {}) =>
    service.computeQuote(settings(overrides), 400, { pallets: 8, weightKg: 6000, ...body }, null);

  it('uses the transport type stored on the order when no mode is selected', () => {
    const r = trip({ transportType: 'ftl' });
    expect(r.transportMode).toBe('ftl');
    expect(r.transportModeSource).toBe('transportType');
    expect(r.handlingApplied).toBe(false);
  });

  it('lets an explicit selection override the transport type', () => {
    const r = trip({ transportType: 'ftl', transportMode: 'groupage' });
    expect(r.transportMode).toBe('groupage');
    expect(r.transportModeSource).toBe('request');
    expect(r.handlingApplied).toBe(true);
  });

  it('prices an 8-pallet groupage shipment as groupage, including handling', () => {
    const ftl = trip({ transportMode: 'ftl' });
    const groupage = trip({ transportMode: 'groupage' });
    expect(groupage.transportMode).toBe('groupage');
    expect(groupage.priceBeforeFloors - ftl.priceBeforeFloors).toBeCloseTo(50 / 0.85, 2);
  });

  it('accepts the legacy spellings (ltl, expres, dedicated)', () => {
    expect(trip({ transportMode: 'ltl' }).transportMode).toBe('groupage');
    expect(trip({ transportMode: 'expres' }).transportMode).toBe('express');
    expect(trip({ transportMode: 'dedicated' }).transportMode).toBe('ftl');
  });

  it('falls back to the configured default mode before any heuristic', () => {
    const r = trip({}, { defaultTransportMode: 'groupage' });
    expect(r.transportMode).toBe('groupage');
    expect(r.transportModeSource).toBe('settings');
    expect(r.warnings).not.toContain('transport_mode_inferred');
  });

  it('flags the pallet heuristic instead of presenting it as a real classification', () => {
    const r = trip({});
    expect(r.transportModeSource).toBe('pallets');
    expect(r.warnings).toContain('transport_mode_inferred');
  });

  it('reports the effective margin, the requested one and the cap', () => {
    const r = trip({ profitMarginPercent: 99 });
    expect(r.marginPercent).toBe(95);
    expect(r.marginRequestedPercent).toBe(99);
    expect(r.marginCap).toEqual({ requestedPercent: 99, maxPercent: 95, appliedPercent: 95 });
    expect(r.warnings).toContain('margin_capped');
    // The applied price is the 95% price, and it is not silently labelled 99%.
    const at95 = trip({ profitMarginPercent: 95 });
    expect(r.recommendedPrice).toBe(at95.recommendedPrice);
  });

  it('does not warn when the margin is within the allowed range', () => {
    const r = trip({ profitMarginPercent: 40 });
    expect(r.marginPercent).toBe(40);
    expect(r.marginCap).toBeNull();
    expect(r.warnings).not.toContain('margin_capped');
  });
});
