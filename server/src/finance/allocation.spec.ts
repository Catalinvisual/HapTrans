import { allocateAmount } from './allocation';

describe('allocateAmount', () => {
  it('allocates by revenue and sums exactly to the original amount', () => {
    const r = allocateAmount(1000, [
      { id: 'a', revenue: 5000 },
      { id: 'b', revenue: 3000 },
      { id: 'c', revenue: 2000 },
    ], 'revenue');
    expect(r.allocated).toBe(1000);
    expect(r.unallocated).toBe(0);
    expect(r.allocations.map(a => a.amount)).toEqual([500, 300, 200]);
    expect(r.complete).toBe(true);
  });

  it('keeps the total exact when the split does not divide evenly', () => {
    const r = allocateAmount(100, [
      { id: 'a', weight: 1 },
      { id: 'b', weight: 1 },
      { id: 'c', weight: 1 },
    ], 'weight');
    expect(r.allocated).toBe(100);
    expect(r.unallocated).toBe(0);
    expect(r.allocations.reduce((s, a) => s + a.amount, 0)).toBeCloseTo(100, 2);
  });

  it('allocates across every supported basis', () => {
    const bases = ['km', 'weight', 'pallets', 'volume', 'ldm', 'time', 'manual'] as const;
    for (const basis of bases) {
      const key = basis === 'time' ? 'hours' : basis === 'manual' ? 'manualShare' : basis;
      const r = allocateAmount(300, [
        { id: 'a', [key]: 2 },
        { id: 'b', [key]: 4 },
      ], basis);
      expect(r.allocated).toBe(300);
      expect(r.allocations[0].amount).toBe(100);
      expect(r.allocations[1].amount).toBe(200);
    }
  });

  it('flags orders without the basis value instead of guessing', () => {
    const r = allocateAmount(900, [
      { id: 'a', pallets: 10 },
      { id: 'b', pallets: 20 },
      { id: 'c', pallets: null },
    ], 'pallets');
    expect(r.missing).toEqual(['c']);
    expect(r.complete).toBe(false);
    expect(r.allocations[2].amount).toBe(0);
    expect(r.allocated).toBe(900);
  });

  it('returns the whole amount as unallocated when no order has a value', () => {
    const r = allocateAmount(500, [{ id: 'a' }, { id: 'b' }], 'volume');
    expect(r.allocated).toBe(0);
    expect(r.unallocated).toBe(500);
    expect(r.missing).toEqual(['a', 'b']);
  });

  it('never allocates a negative or zero amount', () => {
    const r = allocateAmount(0, [{ id: 'a', km: 10 }], 'km');
    expect(r.total).toBe(0);
    expect(r.allocations[0].amount).toBe(0);
  });

  it('ignores negative basis values (a credit line cannot absorb cost)', () => {
    const r = allocateAmount(100, [
      { id: 'a', revenue: 100 },
      { id: 'b', revenue: -50 },
    ], 'revenue');
    expect(r.allocations[0].amount).toBe(100);
    expect(r.allocations[1].amount).toBe(0);
    expect(r.missing).toEqual(['b']);
  });
});
