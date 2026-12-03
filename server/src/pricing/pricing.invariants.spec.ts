import { PricingService } from './pricing.service';
import { defaultTariffSettings } from './pricing-settings';

/**
 * Invariants of the commercial engine (Step 2). These do not lock specific
 * prices; they prove the rules the business approved:
 *   • margin is a margin on the selling price, never a markup;
 *   • floors are applied after every modifier and can never be undercut;
 *   • fuel and weight apply to the transport component only;
 *   • surcharges are flat, applied only when selected and enabled;
 *   • a missing cost is never turned into zero, and the pricing result never
 *     pretends to be a complete cost calculation.
 */
describe('PricingService — invariants', () => {
  const service = new PricingService();
  const settings = (overrides: Record<string, unknown> = {}) => ({
    ...defaultTariffSettings(),
    fuelSurchargePercent: 0,
    weightSurchargePercent: 0,
    handlingFee: 0,
    minTripPrice: 0,
    profitMarginPercent: 0,
    ...overrides,
  });
  const price = (body: any, distanceKm: number, overrides: Record<string, unknown> = {}, fleet: number | null = null) =>
    service.computeQuote(settings(overrides), distanceKm, body, fleet);

  describe('margin', () => {
    it('is a margin on the selling price (1 000 € at 20% sells for 1 250 €, not 1 200 €)', () => {
      const r = price({ pallets: 20, weightKg: 5000 }, 1000, { minPricePerKm: 1, profitMarginPercent: 20 });
      expect(r.netCommercial).toBe(1000);
      expect(r.priceBeforeFloors).toBe(1250);
      expect(r.recommendedPrice).toBe(1250);
    });

    it('never uses the selling price as the margin base again (no compounding)', () => {
      const r = price({ pallets: 20, weightKg: 5000 }, 1000, { minPricePerKm: 1, profitMarginPercent: 15 });
      const impliedMargin = (r.recommendedPrice - r.netCommercial) / r.recommendedPrice;
      expect(impliedMargin).toBeCloseTo(0.15, 2);
    });

    it('caps the margin at 95% and floors it at 0%', () => {
      expect(price({ pallets: 20 }, 100, { minPricePerKm: 1, profitMarginPercent: 99 }).marginPercent).toBe(95);
      expect(price({ pallets: 20 }, 100, { minPricePerKm: 1, profitMarginPercent: -10 }).marginPercent).toBe(0);
    });
  });

  describe('floors applied after every modifier', () => {
    it('raises a small trip to the minimum trip price', () => {
      const r = price({ pallets: 20, weightKg: 5000 }, 10, { minPricePerKm: 1, minTripPrice: 300, profitMarginPercent: 20 });
      expect(r.priceBeforeFloors).toBe(12.5);
      expect(r.recommendedPrice).toBe(300);
      expect(r.floorApplied).toBe('min_trip_price');
    });

    it('does not let the pallet discount push the price below the minimum trip price', () => {
      const r = price({ pallets: 1, weightKg: 500 }, 20, { minPricePerKm: 2, minTripPrice: 250 });
      expect(r.netCommercial).toBeLessThan(250);
      expect(r.recommendedPrice).toBe(250);
    });

    it('enforces the configured minimum €/km on the final price', () => {
      const r = price({ pallets: 3, weightKg: 500 }, 100, {
        minPricePerKm: 1,
        minPricePerKmFloor: 2.5,
        fuelSurchargePercent: 8,
        weightSurchargePercent: 8,
        weightThresholdKg: 100,
        handlingFee: 50,
        profitMarginPercent: 15,
      });
      expect(r.recommendedPrice).toBe(250);
      expect(r.recommendedPrice / 100).toBeGreaterThanOrEqual(2.5);
      expect(r.floorApplied).toBe('min_price_per_km');
    });

    it('keeps the margin when the fleet cost is the binding floor', () => {
      const r = price({ pallets: 3, weightKg: 500 }, 100, { minPricePerKm: 1, profitMarginPercent: 20 }, 1.2);
      expect(r.costFloorPrice).toBe(150);
      expect(r.recommendedPrice).toBe(150);
      expect(r.pricingBasis).toBe('cost_floor');
      expect(r.recommendedPrice - 120).toBeCloseTo(30, 2);
    });

    it('never lets a later modifier undercut any floor', () => {
      const r = price(
        { pallets: 1, weightKg: 30000, adr: true, frigo: true, urgent: true, tailLift: true, nightSurcharge: true, weekendSurcharge: true, holidaySurcharge: true },
        100,
        { minPricePerKm: 1, minTripPrice: 400, minPricePerKmFloor: 3, handlingFee: 50, profitMarginPercent: 10, fuelSurchargePercent: 8, weightSurchargePercent: 8, weightThresholdKg: 100 },
        0.5,
      );
      for (const floor of r.floors) {
        expect(r.recommendedPrice).toBeGreaterThanOrEqual(floor.amount);
      }
      expect(r.recommendedPrice).toBeGreaterThanOrEqual(400);
      expect(r.recommendedPrice).toBeGreaterThanOrEqual(300);
    });
  });

  describe('fuel and weight surcharges', () => {
    const base = { minPricePerKm: 1, profitMarginPercent: 15, fuelSurchargePercent: 8, weightSurchargePercent: 8, weightThresholdKg: 10000 };

    it('applies weight only above the threshold and only to transport', () => {
      const light = price({ pallets: 20, weightKg: 9000 }, 1000, base);
      const heavy = price({ pallets: 20, weightKg: 24000 }, 1000, base);
      expect(light.breakdown.find((b) => b.key === 'weight_surcharge')).toBeUndefined();
      const weight = heavy.breakdown.find((b) => b.key === 'weight_surcharge')!;
      expect(weight.amount).toBe(80);
    });

    it('applies fuel only to transport, never to handling or special services', () => {
      const noFuel = price({ pallets: 20, weightKg: 5000, mode: 'groupage' }, 1000, { ...base, fuelSurchargePercent: 0, handlingFee: 50 });
      const withFuel = price({ pallets: 20, weightKg: 5000, mode: 'groupage' }, 1000, { ...base, handlingFee: 50 });
      expect(withFuel.breakdown.find((b) => b.key === 'handling')!.amount).toBe(50);
      // 8% of 1 000 € transport = 80 €, independent of the 50 € handling fee.
      expect(Math.abs((withFuel.priceBeforeFloors - noFuel.priceBeforeFloors) - 80 / 0.85)).toBeLessThan(0.05);
    });
  });

  describe('special services', () => {
    const fees = {
      adr: 100, frigo: 120, urgent: 150, tail_lift: 60, night: 80, weekend: 150, holiday: 200,
    };
    const flags = {
      adr: true, frigo: true, urgent: true, tailLift: true,
      nightSurcharge: true, weekendSurcharge: true, holidaySurcharge: true,
    };

    it('adds each selected service exactly once, at its configured fee', () => {
      const none = price({ pallets: 20, weightKg: 5000 }, 500, { minPricePerKm: 1, profitMarginPercent: 15 });
      const all = price({ ...flags, pallets: 20, weightKg: 5000 }, 500, { minPricePerKm: 1, profitMarginPercent: 15 });
      const totalFees = Object.values(fees).reduce((s, v) => s + v, 0);
      expect(all.priceBeforeFloors - none.priceBeforeFloors).toBeCloseTo(totalFees / 0.85, 1);
      for (const [key, amount] of Object.entries(fees)) {
        expect(all.breakdown.find((b) => b.key === key)!.amount).toBe(amount);
      }
    });

    it('does not apply a service that was not selected', () => {
      const r = price({ pallets: 20, weightKg: 5000 }, 500, { minPricePerKm: 1, profitMarginPercent: 15 });
      expect(r.breakdown.some((b) => ['adr', 'frigo', 'urgent', 'tail_lift', 'night', 'weekend', 'holiday'].includes(b.key))).toBe(false);
    });

    it('does not apply a selected service whose rule is inactive', () => {
      const active = price({ adr: true, pallets: 20 }, 500, { minPricePerKm: 1, profitMarginPercent: 15 });
      const inactive = price({ adr: true, pallets: 20 }, 500, { minPricePerKm: 1, profitMarginPercent: 15, adrSurchargeEnabled: false });
      expect(active.breakdown.find((b) => b.key === 'adr')!.amount).toBe(100);
      expect(inactive.breakdown.find((b) => b.key === 'adr')).toBeUndefined();
      expect(active.recommendedPrice - inactive.recommendedPrice).toBe(118); // 100 / 0.85, rounded
    });

    it('does not multiply special services by the fuel or weight surcharge', () => {
      const noAdr = price({ pallets: 20, weightKg: 24000 }, 1000, {
        minPricePerKm: 1, profitMarginPercent: 15, fuelSurchargePercent: 8, weightSurchargePercent: 8, weightThresholdKg: 10000,
      });
      const adr = price({ adr: true, pallets: 20, weightKg: 24000 }, 1000, {
        minPricePerKm: 1, profitMarginPercent: 15, fuelSurchargePercent: 8, weightSurchargePercent: 8, weightThresholdKg: 10000,
      });
      expect(Math.abs((adr.priceBeforeFloors - noAdr.priceBeforeFloors) - 100 / 0.85)).toBeLessThan(0.05);
    });
  });

  describe('handling', () => {
    it('applies to groupage by default and not to full truck loads', () => {
      const groupage = price({ pallets: 3 }, 200, { minPricePerKm: 1, handlingFee: 50 });
      const ftl = price({ pallets: 20 }, 200, { minPricePerKm: 1, handlingFee: 50 });
      expect(groupage.handlingApplied).toBe(true);
      expect(groupage.breakdown.find((b) => b.key === 'handling')!.amount).toBe(50);
      expect(ftl.handlingApplied).toBe(false);
      expect(ftl.breakdown.find((b) => b.key === 'handling')).toBeUndefined();
    });

    it('can be configured to apply to every transport mode', () => {
      const r = price({ pallets: 20 }, 200, { minPricePerKm: 1, handlingFee: 50, handlingAppliesTo: 'all' });
      expect(r.handlingApplied).toBe(true);
    });
  });

  describe('explainability and honesty', () => {
    it('returns a breakdown whose additive lines equal the final price', () => {
      const cases = [
        price({ pallets: 1 }, 25, { minPricePerKm: 1.3, minTripPrice: 250, handlingFee: 50, fuelSurchargePercent: 8 }),
        price({ pallets: 10, weightKg: 24000, adr: true }, 800, { minPricePerKm: 1.3, handlingFee: 50, fuelSurchargePercent: 8, weightSurchargePercent: 8, weightThresholdKg: 20000 }),
        price({ pallets: 33 }, 1200, { minPricePerKm: 1.3, minPricePerKmFloor: 1.5, profitMarginPercent: 22 }),
      ];
      for (const r of cases) {
        const sum = r.breakdown.reduce((s, line) => s + line.amount, 0);
        expect(sum).toBeCloseTo(r.recommendedPrice, 0);
        for (const line of r.breakdown) {
          expect(line.key).toBeTruthy();
        }
      }
    });

    it('never reports a missing cost as zero or as a complete calculation', () => {
      const r = price({ pallets: 10 }, 400, { minPricePerKm: 1.3 }, null);
      expect(r.costFloorPrice).toBeNull();
      expect(r.costBasis).toBe('none');
      expect(r.costComplete).toBe(false);
      expect(r.estimatedProfit).toBeNull();
      expect(r.warnings).toContain('no_fleet_cost_rate');
      expect(r.recommendedPrice).toBeGreaterThan(0);
    });

    it('produces finite numbers for a zero distance', () => {
      const r = price({ pallets: 1 }, 0, { minPricePerKm: 1.3, minTripPrice: 250 });
      expect(Number.isFinite(r.recommendedPrice)).toBe(true);
      expect(r.recommendedPrice).toBe(250);
    });
  });
});
