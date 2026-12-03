import { PricingService } from './pricing.service';
import { PRICING_BASELINE } from './__fixtures__/pricing-baseline';
import { PRICING_STEP2 } from './__fixtures__/pricing-step2';

/**
 * Step 2 regression lock.
 *
 * `pricing-baseline.ts` is the frozen pre-refactor behaviour captured from the
 * old engine (Step 0). `pricing-step2.ts` is the approved calculation order
 * (floors applied last, fuel/weight on transport only, conditional handling).
 * Both stay in the repo so the difference is auditable, not remembered.
 */
describe('PricingService — approved Step 2 prices', () => {
  const service = new PricingService();

  it('keeps the pre-refactor fixture frozen for comparison', () => {
    expect(PRICING_BASELINE).toHaveLength(12);
    expect(PRICING_STEP2).toHaveLength(12);
  });

  for (const scenario of PRICING_STEP2) {
    it(`prices "${scenario.id}" as approved (${scenario.note})`, () => {
      const baseline = PRICING_BASELINE.find((b) => b.id === scenario.id)!;
      // The pre-Step-4 fixtures predate the handling rule; its documented
      // default (groupage) is an input, not a new price.
      const settings = { ...baseline.settings, handlingAppliesTo: 'groupage' };
      const result = service.computeQuote(
        settings,
        baseline.distanceKm,
        baseline.body,
        baseline.fleetCostPerKm,
      );

      // The "before" column in the fixture must be the frozen old price.
      expect(scenario.before).toBe(baseline.result.recommendedPrice);
      expect(result.recommendedPrice).toBe(scenario.after);
      expect(result.transportMode).toBe(scenario.mode);
      expect(result.handlingApplied).toBe(scenario.handlingApplied);
      expect(result.floorApplied).toBe(scenario.floorApplied);
      expect(PRICING_STEP2.find((s) => s.id === scenario.id)!.delta)
        .toBe(scenario.after - scenario.before);
    });
  }
});
