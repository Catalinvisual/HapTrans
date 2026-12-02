import {
  DAYS_PER_MONTH, breakEven, daysInPeriod, driverCost, expansionScenario,
  marginFromPrice, markupFromPrice, overheadRates, periodCostSheet,
  sellingPriceForMargin, toMonthly, toYearly, truckCostProfile,
} from './cost-model';

describe('cost-model', () => {
  describe('truckCostProfile', () => {
    it('uses the configured all-in rate and flags it as including fixed cost', () => {
      const p = truckCostProfile({
        costPerKm: 1.42, fixedCostPerDay: 55, maintenanceCostPerKm: 0.11,
        fuelConsumption: 32, fuelPricePerLiter: 1.75,
      });
      expect(p.ratePerKm).toBe(1.42);
      expect(p.rateSource).toBe('configured');
      expect(p.rateIncludesFixedCost).toBe(true);
      expect(p.fuelCostPerKm).toBe(0.56);
      expect(p.missingFields).toEqual([]);
    });

    it('never returns a silent zero: a missing rate is the documented default, flagged', () => {
      const p = truckCostProfile({});
      expect(p.ratePerKm).toBe(1.15);
      expect(p.rateSource).toBe('default');
      expect(p.rateIncludesFixedCost).toBe(false);
      expect(p.fixedCostPerDay).toBeNull();
      expect(p.missingFields).toContain('costPerKm');
      expect(p.missingFields).toContain('fixedCostPerDay');
    });

    it('derives no fuel cost when consumption or price is absent', () => {
      expect(truckCostProfile({ fuelConsumption: 30 }).fuelCostPerKm).toBeNull();
      expect(truckCostProfile({ fuelPricePerLiter: 1.8 }).fuelCostPerKm).toBeNull();
    });
  });

  describe('period helpers', () => {
    it('counts inclusive calendar days', () => {
      expect(daysInPeriod(new Date('2026-01-01T00:00:00'), new Date('2026-01-01T00:00:00'))).toBe(1);
      expect(daysInPeriod(new Date('2026-01-01T00:00:00'), new Date('2026-01-31T00:00:00'))).toBe(31);
    });

    it('normalises a period amount to a month and a year', () => {
      const monthly = toMonthly(1000, 15);
      expect(monthly).toBe(Math.round((1000 / 15) * DAYS_PER_MONTH * 100) / 100);
      expect(toYearly(1000, 15)).toBe(Math.round(monthly! * 12 * 100) / 100);
      expect(toMonthly(1000, 0)).toBeNull();
    });
  });

  describe('driverCost', () => {
    it('pays per km from the driver profile', () => {
      const r = driverCost({ payMode: 'per_km', payRate: 0.42 }, { km: 1000, revenue: 3000, tripDays: 2, hours: 20 });
      expect(r.cost).toBe(420);
      expect(r.basis).toBe('per_km');
    });

    it('pays a revenue percentage', () => {
      const r = driverCost({ payMode: 'percent', payRate: 12 }, { km: 1000, revenue: 5000, tripDays: 2, hours: 20 });
      expect(r.cost).toBe(600);
    });

    it('normalises camelCase pay modes', () => {
      const r = driverCost({ payMode: 'perDay', costPerDay: 180 }, { km: 0, revenue: 0, tripDays: 3, hours: 0 });
      expect(r.cost).toBe(540);
      expect(r.basis).toBe('per_day');
    });

    it('returns null plus the missing field instead of zero', () => {
      const r = driverCost({ payMode: 'per_km' }, { km: 900, revenue: 0, tripDays: 1, hours: 0 });
      expect(r.cost).toBeNull();
      expect(r.missingFields).toContain('payRate');
    });
  });

  describe('overhead allocation', () => {
    it('allocates overhead per km, per trip and per revenue unit', () => {
      const rates = overheadRates(3000, { km: 10000, trips: 20, revenue: 60000 });
      expect(rates.perKm).toBe(0.3);
      expect(rates.perTrip).toBe(150);
      expect(rates.perRevenueUnit).toBe(0.05);
    });

    it('returns null rates when a basis is empty', () => {
      const rates = overheadRates(3000, { km: 0, trips: 0, revenue: 0 });
      expect(rates.perKm).toBeNull();
      expect(rates.perTrip).toBeNull();
      expect(rates.appliedRate).toBeNull();
    });
  });

  describe('margin vs markup', () => {
    it('a 20% margin on 1000 cost is 1250, not 1200', () => {
      expect(sellingPriceForMargin(1000, 20)).toBe(1250);
      expect(sellingPriceForMargin(1000, 0)).toBe(1000);
    });

    it('refuses an impossible margin', () => {
      expect(sellingPriceForMargin(1000, 100)).toBeNull();
      expect(sellingPriceForMargin(1000, -5)).toBeNull();
    });

    it('computes margin and markup separately', () => {
      expect(marginFromPrice(800, 1000)).toBe(20);
      expect(markupFromPrice(800, 1000)).toBe(25);
      expect(marginFromPrice(800, 0)).toBeNull();
    });
  });

  describe('breakEven', () => {
    const base = {
      fixedMonthly: 2000, driverMonthly: 4000, overheadMonthly: 1000,
      variableCostPerKm: 0.6, revenuePerKm: 1.6, avgTripKm: 500,
    };

    it('computes the monthly cost, contribution and required km/trips', () => {
      const r = breakEven(base);
      expect(r.monthlyCost).toBe(7000);
      expect(r.contributionPerKm).toBe(1);
      expect(r.breakEvenKm).toBe(7000);
      expect(r.breakEvenTrips).toBe(14);
      expect(r.breakEvenRevenue).toBe(11200);
      expect(r.complete).toBe(true);
    });

    it('returns null instead of inventing a break-even when contribution is negative', () => {
      const r = breakEven({ ...base, revenuePerKm: 0.5 });
      expect(r.contributionPerKm).toBe(-0.1);
      expect(r.breakEvenKm).toBeNull();
      expect(r.breakEvenTrips).toBeNull();
    });

    it('lists the missing inputs', () => {
      const r = breakEven({ ...base, fixedMonthly: 0, revenuePerKm: 0 });
      expect(r.complete).toBe(false);
      expect(r.missingFields).toEqual(expect.arrayContaining(['fixedMonthly', 'revenuePerKm']));
    });
  });

  describe('expansionScenario', () => {
    it('scales revenue, cost and payback for 5 trucks', () => {
      const r = expansionScenario({
        trucks: 5, drivers: 5,
        purchasePricePerTruck: 90000, monthlyFinancePerTruck: 900,
        monthlyFixedPerTruck: 400, monthlyDriverCost: 4200,
        monthlyOverheadPerTruck: 300, revenuePerTruckMonth: 12000,
        variableCostPerKm: 0.65, kmPerTruckMonth: 9000,
      });
      expect(r.monthlyRevenue).toBe(60000);
      // (900 + 400 + 300 + 0.65*9000) * 5 + 4200*5
      expect(r.monthlyCost).toBe(round(7450 * 5 + 21000));
      expect(r.monthlyProfit).toBe(round(60000 - (7450 * 5 + 21000)));
      expect(r.initialCapital).toBe(450000);
      expect(r.paybackMonths).toBe(round(450000 / r.monthlyProfit!));
      expect(r.complete).toBe(true);
    });

    it('marks incomplete assumptions instead of reporting a fake profit', () => {
      const r = expansionScenario({ trucks: 2, drivers: 2, monthlyDriverCost: 4000 });
      expect(r.monthlyRevenue).toBeNull();
      expect(r.monthlyProfit).toBeNull();
      expect(r.complete).toBe(false);
      expect(r.missingFields).toEqual(expect.arrayContaining(['revenuePerTruckMonth', 'kmPerTruckMonth']));
    });
  });

  describe('periodCostSheet', () => {
    it('derives per-km, per-trip, per-day, monthly and yearly costs', () => {
      const sheet = periodCostSheet(
        { operatingCost: 3000, documentedCost: 0, ownershipCost: 0, km: 10000, trips: 20, revenue: 4500 },
        30,
      );
      expect(sheet.costPerKm).toBe(0.3);
      expect(sheet.costPerTrip).toBe(150);
      expect(sheet.costPerDay).toBe(100);
      expect(sheet.costPerMonth).toBe(round((3000 / 30) * DAYS_PER_MONTH));
      expect(sheet.costPerYear).toBe(round((3000 / 30) * DAYS_PER_MONTH * 12));
      expect(sheet.revenuePerKm).toBe(0.45);
      expect(sheet.profitPerKm).toBe(0.15);
      expect(sheet.margin).toBe(33.33);
    });

    it('returns null unit costs when there are no km or trips', () => {
      const sheet = periodCostSheet(
        { operatingCost: 0, documentedCost: 0, ownershipCost: 0, km: 0, trips: 0, revenue: 0 },
        30,
      );
      expect(sheet.costPerKm).toBeNull();
      expect(sheet.costPerTrip).toBeNull();
      expect(sheet.margin).toBeNull();
    });
  });
});

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
