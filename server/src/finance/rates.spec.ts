import { convertAmount, driverEmployerCost, tollEstimate, vatBreakdown } from './rates';

describe('driverEmployerCost', () => {
  const rule = {
    grossMonthly: 2800,
    employerSocialPct: 25,
    pensionPct: 5,
    holidayAllowancePct: 8,
    overtimeMultiplier: 1.5,
    perDiemPerDay: 45,
    otherMonthly: 120,
  };

  it('adds employer components on top of gross and prices overtime from the hourly rate', () => {
    const c = driverEmployerCost(rule, { hours: 160, workDays: 20, overtimeHours: 10, perDiemDays: 18, km: 9000, trips: 8 });
    expect(c.grossMonthly).toBe(2800);
    expect(c.employerSocial).toBe(700);
    expect(c.pension).toBe(140);
    expect(c.holidayAllowance).toBe(224);
    expect(c.perDiem).toBe(810);
    expect(c.overtime).toBe(262.5); // 2800/160 = 17.5 * 10 * 1.5
    expect(c.totalMonthly).toBe(2800 + 700 + 140 + 224 + 120 + 262.5 + 810);
    expect(c.costPerWorkday).toBe(252.83);
    expect(c.costPerKm).toBe(0.56);
    expect(c.costPerTrip).toBe(632.06);
    expect(c.missingFields).toEqual([]);
  });

  it('never invents a missing percentage or gross', () => {
    const c = driverEmployerCost({ grossMonthly: 2000 }, {});
    expect(c.employerSocial).toBeNull();
    expect(c.pension).toBeNull();
    expect(c.costPerWorkday).toBeNull();
    expect(c.missingFields).toEqual(expect.arrayContaining(['employerSocialPct', 'pensionPct', 'holidayAllowancePct']));
    expect(c.totalMonthly).toBe(2000);
  });

  it('returns no total when there is no rule at all', () => {
    const c = driverEmployerCost(null, {});
    expect(c.totalMonthly).toBeNull();
    expect(c.missingFields).toContain('grossMonthly');
  });
});

describe('vatBreakdown', () => {
  it('adds 21% VAT to a net amount', () => {
    const b = vatBreakdown(1000, { rate: 21, deductiblePct: 100 });
    expect(b).toMatchObject({ net: 1000, vat: 210, gross: 1210, deductibleVat: 210, nonDeductibleVat: 0 });
  });

  it('extracts VAT from a gross amount', () => {
    const b = vatBreakdown(1210, { rate: 21 }, 'gross');
    expect(b.net).toBe(1000);
    expect(b.vat).toBe(210);
  });

  it('handles reverse charge without inventing VAT', () => {
    const b = vatBreakdown(1000, { rate: 21, reverseCharge: true });
    expect(b.vat).toBe(0);
    expect(b.gross).toBe(1000);
    expect(b.reverseCharge).toBe(true);
  });

  it('reports a missing rate instead of assuming zero', () => {
    const b = vatBreakdown(1000, null);
    expect(b.vat).toBeNull();
    expect(b.missingFields).toContain('rate');
  });

  it('splits a partially deductible VAT', () => {
    const b = vatBreakdown(1000, { rate: 20, deductiblePct: 50 });
    expect(b.vat).toBe(200);
    expect(b.deductibleVat).toBe(100);
    expect(b.nonDeductibleVat).toBe(100);
  });
});

describe('convertAmount', () => {
  it('uses the given historical rate only', () => {
    expect(convertAmount(100, 4.97)).toBe(497);
  });
  it('returns null without a positive rate', () => {
    expect(convertAmount(100, null)).toBeNull();
    expect(convertAmount(100, 0)).toBeNull();
  });
});

describe('tollEstimate', () => {
  it('prices a valid tariff by km', () => {
    const e = tollEstimate({ countryCode: 'DE', tariff: { amountPerKm: 0.2, currency: 'EUR' } }, { km: 500 });
    expect(e.amount).toBe(100);
    expect(e.available).toBe(true);
  });
  it('does not return zero when the tariff is not transcribed', () => {
    const e = tollEstimate({ countryCode: 'FR', tariff: null }, { km: 500 });
    expect(e.amount).toBeNull();
    expect(e.available).toBe(false);
    expect(e.missingFields).toContain('tariff not transcribed');
  });
});
