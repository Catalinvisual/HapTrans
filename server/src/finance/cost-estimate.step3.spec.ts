import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { FinanceService } from './finance.service';

/**
 * Step 3: trailer, overhead, revenue-percentage driver pay and explicit cost
 * lines. The Cost Engine stays the only place that answers "what does this trip
 * cost us"; these tests prove each component is counted once, that a missing
 * input is null (never zero) and that complete and partial costs are distinct.
 */
function makeDataSource(overrides: { expenses?: any[]; trips?: any[]; trailer?: any; trucks?: any[] } = {}) {
  const truck = {
    id: 'truck-1', plate: 'AB-123-C', brand: 'Volvo', model: 'FH', status: 'active',
    cost_per_km: 1.4, maintenance_per_km: 0.12, fixed_per_day: 60,
    fuel_consumption: 30, fuel_price: 1.8, fuel_type: 'DIESEL', total_mileage: 0, max_weight: 24000,
  };
  const trailer = overrides.trailer === undefined
    ? {
      id: 'trailer-1', plate: 'TR-1', type: 'curtain', status: 'active',
      purchase_price: 30000, residual_value: 6000, depreciation_months: 60,
      insurance_monthly: 80, tire_per_km: 0.05, maintenance_per_km: 0.03,
      fridge_cost_per_day: 25,
    }
    : overrides.trailer;
  const driverPercent = {
    id: 'driver-pct', name: 'Ana', status: 'available', pay_mode: 'percent',
    pay_rate: 10, cost_per_day: null, cost_per_hour: null,
  };
  const driverPerKm = {
    id: 'driver-km', name: 'Jan', status: 'available', pay_mode: 'per_km',
    pay_rate: 0.4, cost_per_day: null, cost_per_hour: null,
  };
  const expenses = overrides.expenses ?? [{ id: 'e1', amount: 3000 }];
  // `revenue` is the SQL alias loadTrips returns; 4 trips × 2 500 km = 10 000 km.
  const trips = overrides.trips ?? [
    { id: 't1', distance: 2500, revenue: 12500 },
    { id: 't2', distance: 2500, revenue: 12500 },
    { id: 't3', distance: 2500, revenue: 12500 },
    { id: 't4', distance: 2500, revenue: 12500 },
  ];
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('information_schema')) return [];
    if (sql.includes('FROM trucks')) return overrides.trucks ?? [truck];
    if (sql.includes('FROM trailers')) return trailer ? [trailer] : [];
    if (sql.includes('FROM drivers')) return [driverPercent, driverPerKm];
    if (sql.includes('FROM expenses')) return expenses;
    // The trip list query contains `FROM trip_costs` and `FROM orders` in its
    // sub-selects, so it must be matched before those shapes.
    if (sql.includes('FROM trips t')) return trips;
    if (sql.includes('FROM trip_costs')) return [];
    return [];
  });
  return { query } as unknown as DataSource;
}

async function build(dataSource: DataSource = makeDataSource()) {
  const moduleRef = await Test.createTestingModule({
    providers: [FinanceService, { provide: DataSource, useValue: dataSource }],
  }).compile();
  return moduleRef.get(FinanceService);
}

describe('FinanceService.costEstimate — Step 3 components', () => {
  it('adds the trailer as a separate asset: variable €/km + fixed €/day', async () => {
    const service = await build();
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', trailerId: 'trailer-1',
      driverId: 'driver-km', tollCost: 80, revenue: 2000,
    });

    const trailerVariable = res.lines.find((l) => l.key === 'trailer_variable')!;
    const trailerFixed = res.lines.find((l) => l.key === 'trailer_fixed')!;
    expect(trailerVariable.amount).toBe(40);        // 500 × (0.05 + 0.03)
    expect(trailerFixed.amount).toBe(15.77);        // (400 + 80) / 30.44 × 1 day
    expect(res.trailer).toEqual({ id: 'trailer-1', cost: 55.77 });
    expect(res.total).toBe(1035.77);                // 700 + 80 + 200 + 55.77
    expect(res.costComplete).toBe(true);
    expect(res.costQuality).toBe('complete');
  });

  it('charges the fridge cost only when refrigeration is requested', async () => {
    const service = await build();
    const plain = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1', trailerId: 'trailer-1', driverId: 'driver-km', tollCost: 80 });
    const chilled = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1', trailerId: 'trailer-1', driverId: 'driver-km', tollCost: 80, fridge: true });
    expect(chilled.total! - plain.total!).toBe(25);
    expect(chilled.lines.find((l) => l.key === 'trailer_fridge')!.amount).toBe(25);
  });

  it('keeps an incomplete trailer cost null instead of zero', async () => {
    const service = await build(makeDataSource({
      trailer: { id: 'trailer-1', plate: 'TR-1', purchase_price: 30000, depreciation_months: 60, insurance_monthly: 80 },
    }));
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', trailerId: 'trailer-1', driverId: 'driver-km', tollCost: 80,
    });
    expect(res.trailer).toEqual({ id: 'trailer-1', cost: null });
    expect(res.costComplete).toBe(false);
    expect(res.costQuality).toBe('partial');
    expect(res.missingFields).toEqual(expect.arrayContaining(['trailer.tireCostPerKm/maintenanceCostPerKm']));
    expect(res.lines.find((l) => l.key === 'trailer_variable')!.counted).toBe(false);
  });

  it('reports an unknown trailer instead of silently ignoring it', async () => {
    const service = await build();
    const res = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1', trailerId: 'missing', driverId: 'driver-km', tollCost: 80 });
    expect(res.missingFields).toContain('trailerId');
    expect(res.costComplete).toBe(false);
  });

  it('allocates overhead per km at the recorded expense rate', async () => {
    const service = await build();
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80,
      includeOverhead: true, overheadMethod: 'per_km',
    });
    expect(res.overhead.rate).toBe(0.3);            // 3 000 € / 10 000 km
    expect(res.overhead.amount).toBe(150);          // 500 km × 0,30
    expect(res.total).toBe(1130);                   // 700 + 80 + 200 + 150
    expect(res.lines.find((l) => l.key === 'overhead')!.amount).toBe(150);
    expect(res.costComplete).toBe(true);
  });

  it('allocates overhead per trip', async () => {
    const service = await build();
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80,
      includeOverhead: true, overheadMethod: 'per_trip',
    });
    expect(res.overhead.rate).toBe(750);            // 3 000 € / 4 trips
    expect(res.overhead.amount).toBe(750);
  });

  it('allocates overhead per revenue unit and needs the revenue to do it', async () => {
    const service = await build();
    const withRevenue = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80, revenue: 2000,
      includeOverhead: true, overheadMethod: 'per_revenue',
    });
    expect(withRevenue.overhead.rate).toBe(0.06);   // 3 000 € / 50 000 €
    expect(withRevenue.overhead.amount).toBe(120);

    const withoutRevenue = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80,
      includeOverhead: true, overheadMethod: 'per_revenue',
    });
    expect(withoutRevenue.overhead.amount).toBeNull();
    expect(withoutRevenue.missingFields).toContain('overhead.revenue');
    expect(withoutRevenue.costComplete).toBe(false);
  });

  it('does not invent an overhead rate when the period has no basis', async () => {
    const service = await build(makeDataSource({ trips: [] }));
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80,
      includeOverhead: true, overheadMethod: 'per_km',
    });
    expect(res.overhead.rate).toBeNull();
    expect(res.overhead.amount).toBeNull();
    expect(res.missingFields).toContain('overhead.basis.km');
  });

  it('leaves overhead out unless it is requested (no change to earlier estimates)', async () => {
    const service = await build();
    const res = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80 });
    expect(res.overhead).toBeNull();
    expect(res.total).toBe(980);
  });

  it('costs a revenue-percentage driver only when a revenue exists', async () => {
    const service = await build();
    const withRevenue = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-pct', tollCost: 80, revenue: 2000,
    });
    expect(withRevenue.components.driver.value).toBe(200);

    const withoutRevenue = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-pct', tollCost: 80,
    });
    expect(withoutRevenue.components.driver.value).toBeNull();
    expect(withoutRevenue.missingFields).toContain('driver.revenue');
    expect(withoutRevenue.costComplete).toBe(false);
    expect(withoutRevenue.costQuality).toBe('partial');
  });

  it('combines truck, trailer, driver and overhead without double counting', async () => {
    const service = await build();
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', trailerId: 'trailer-1', driverId: 'driver-km',
      tollCost: 80, includeOverhead: true, overheadMethod: 'per_km',
    });
    const counted = res.lines.filter((l) => l.counted).reduce((s, l) => s + (l.amount ?? 0), 0);
    expect(counted).toBeCloseTo(res.total!, 2);
    expect(res.total).toBe(1185.77);                // 700 + 80 + 200 + 55.77 + 150
    // Fuel is inside the all-in €/km: shown, but never added on top.
    const fuel = res.lines.find((l) => l.key === 'fuel')!;
    expect(fuel.amount).toBe(270);
    expect(fuel.counted).toBe(false);
    expect(fuel.includedIn).toBe('vehicle');
  });

  it('separates complete, partial and unavailable costs', async () => {
    const twoTrucks = [
      { id: 'truck-1', cost_per_km: 1.4, fixed_per_day: 60 },
      { id: 'truck-2', cost_per_km: 1.2, fixed_per_day: 50 },
    ];
    const service = await build();
    const complete = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km', tollCost: 80 });
    expect(complete.costQuality).toBe('complete');

    const partial = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1', driverId: 'driver-km' });
    expect(partial.costQuality).toBe('partial');
    expect(partial.missingFields).toContain('tollCost');

    const ambiguous = await build(makeDataSource({ trucks: twoTrucks }));
    const unavailable = await ambiguous.costEstimate({ distanceKm: 500 });
    expect(unavailable.costQuality).toBe('unavailable');
    expect(unavailable.total).toBeNull();
  });
});
