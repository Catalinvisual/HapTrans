import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { FinanceService } from './finance.service';

/**
 * These tests exercise the service without a database: `DataSource.query` is
 * stubbed per SQL shape. They prove the cost estimate uses one model, that a
 * missing input never becomes €0, and that the module's dependency graph
 * (DataSource → FinanceService) resolves.
 */
function makeDataSource(trucks?: any[]) {
  const truck = {
    id: 'truck-1', plate: 'AB-123-C', brand: 'Volvo', model: 'FH', status: 'active',
    cost_per_km: 1.4, maintenance_per_km: 0.12, fixed_per_day: 60,
    fuel_consumption: 30, fuel_price: 1.8, fuel_type: 'DIESEL', total_mileage: 0, max_weight: 24000,
  };
  const secondTruck = {
    ...truck, id: 'truck-2', plate: 'XY-987-Z', cost_per_km: 1.2,
  };
  const fleet = trucks || [truck, secondTruck];
  const driver = {
    id: 'driver-1', name: 'Jan', status: 'available', pay_mode: 'per_km',
    pay_rate: 0.4, cost_per_day: null, cost_per_hour: null,
  };
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FROM trucks')) return fleet;
    if (sql.includes('FROM drivers')) return [driver];
    return [];
  });
  return { query } as unknown as DataSource;
}

describe('FinanceService.costEstimate', () => {
  let service: FinanceService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        FinanceService,
        { provide: DataSource, useValue: makeDataSource() },
      ],
    }).compile();
    service = moduleRef.get(FinanceService);
  });

  it('prices from the configured all-in €/km and the driver profile', async () => {
    const res = await service.costEstimate({
      distanceKm: 500,
      truckId: 'truck-1',
      driverId: 'driver-1',
      tollCost: 80,
      targetMarginPercent: 20,
    });

    expect(res.components.vehicle.value).toBe(700); // 500 × 1.40
    expect(res.components.vehicle.rateSource).toBe('configured');
    expect(res.components.fuel.value).toBe(270); // 500/100 × 30 × 1.80 (component only)
    expect(res.components.fuel.includedInRate).toBe(true);
    expect(res.components.driver.value).toBe(200); // 500 × 0.40
    expect(res.total).toBe(980); // 700 + 80 + 200
    expect(res.costComplete).toBe(true);
    expect(res.costPerKm).toBe(1.96);
    expect(res.minPrice).toBe(980);
    expect(res.recommendedPrice).toBe(1225); // 980 / (1 − 0.20)
  });

  it('never turns a missing driver or toll into a silent zero', async () => {
    const res = await service.costEstimate({ distanceKm: 500, truckId: 'truck-1' });
    expect(res.costComplete).toBe(false);
    expect(res.minPrice).toBeNull();
    expect(res.missingFields).toEqual(expect.arrayContaining(['driverId']));
    expect(res.estimatedFields).toContain('tollCost');
    // The partial total is still reported, but flagged incomplete.
    expect(res.total).toBe(700);
  });

  it('returns no total at all when the vehicle cost cannot be derived', async () => {
    const res = await service.costEstimate({ distanceKm: 500 });
    expect(res.components.vehicle.value).toBeNull();
    expect(res.total).toBeNull();
    expect(res.costPerKm).toBeNull();
    expect(res.missingFields).toEqual(expect.arrayContaining(['truckId']));
  });

  it('derives the assumed trip days and flags them as an estimate', async () => {
    const res = await service.costEstimate({ distanceKm: 1200, truckId: 'truck-1' });
    // tripDays = ceil(1200 / 500) = 3, fixed cost inside the configured rate
    expect(res.estimatedFields).toContain('tripDays');
    expect(res.components.fixed.value).toBe(180); // 3 × 60
    expect(res.components.fixed.includedInRate).toBe(true);
    // The vehicle cost is still the all-in rate: fixed cost is not added twice.
    expect(res.components.vehicle.value).toBe(1680);
  });

  it('assumes the only truck of a one-truck company and says so', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [FinanceService, { provide: DataSource, useValue: makeDataSource([
        { id: 'truck-1', plate: 'AB-123-C', cost_per_km: 1.4, fixed_per_day: 60 },
      ]) }],
    }).compile();
    const single = moduleRef.get(FinanceService);
    const res = await single.costEstimate({ distanceKm: 500 });
    expect(res.truck).toEqual({ id: 'truck-1', plate: 'AB-123-C', assumed: true });
    expect(res.components.vehicle.value).toBe(700);
  });

  it('computes the margin at a proposed price', async () => {
    const res = await service.costEstimate({
      distanceKm: 500, truckId: 'truck-1', driverId: 'driver-1', tollCost: 80, price: 1400,
    });
    expect(res.marginAtPrice).toBe(30); // (1400 − 980) / 1400
  });
});
