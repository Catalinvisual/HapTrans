// ---------------------------------------------------------------------------
// FinanceService — the financial control centre of HapCargo.
//
// ONE cost model, ONE set of definitions:
//   * per-trip revenue / cost / profit come from `financial-calculator.ts`
//     (`tripRevenue`, `tripDirectCost`, `tripDistance`) — the same functions
//     used by the Executive dashboard and the Financial Intelligence page;
//   * every vehicle / driver sheet is produced by `cost-model.ts` (v2.1),
//     which explains what is inside the cost and what is missing;
//   * nothing here invents a rate. A missing input becomes `null` plus a
//     `missingFields` entry, never a silent zero.
//
// All endpoints are read-only. They never write, migrate or backfill.
// ---------------------------------------------------------------------------

import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  num, round2, parseRange, isoDaysBetween, resolveCreatedAtExpr,
  PeriodRange,
} from '../analytics/analytics.utils';
import {
  tripRevenue, tripDirectCost, tripProfit, tripDistance,
} from '../analytics/financial-calculator';
import { allocateAmount, ALLOCATION_BASES, type AllocationBasis } from './allocation';
import { driverEmployerCost } from './rates';
import {
  COST_MODEL_VERSION, DAYS_PER_MONTH, daysInPeriod, driverCost, expansionScenario,
  marginFromPrice, overheadRateFor, overheadRates, periodCostSheet,
  sellingPriceForMargin, toMonthly, truckCostProfile, trailerCostProfile,
  breakEven as computeBreakEven, BreakEvenInput, OverheadAllocationMethod,
} from './cost-model';

export interface FinanceFilters {
  from?: string;
  to?: string;
  truckId?: string;
  driverId?: string;
  clientId?: string;
}

export interface DriverCostLine {
  value: number | null;
  basis: string;
  formula: string;
  missingFields: string[];
}

interface TripRowLite {
  id: string;
  trip_number: string | null;
  status: string;
  distance: number;
  truckId: string | null;
  driverId: string | null;
  trailerId: string | null;
  created_at: Date;
  plannedDeparture: Date | null;
  plannedArrival: Date | null;
  actualDeparture: Date | null;
  actualArrival: Date | null;
  estimated_cost: number;
  estimated_breakdown: any;
  toll_status: string | null;
  toll_cost: number | null;
  revenue: number;
  /** Order revenue aggregated in the query, in the shape tripRevenue reads. */
  revenue_amount?: number;
  manual_cost: number;
  order_count: number;
  costs: any[];
}

const COMPLETED = new Set(['completed', 'closed']);
const CANCELLED = new Set(['cancelled']);

function isoDay(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const date = new Date(d);
  if (isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function tripDays(t: TripRowLite): number {
  if (t.plannedDeparture && t.plannedArrival) {
    const ms = new Date(t.plannedArrival).getTime() - new Date(t.plannedDeparture).getTime();
    if (ms > 0) return Math.max(1, Math.ceil(ms / 86400000));
  }
  if (t.actualDeparture && t.actualArrival) {
    const ms = new Date(t.actualArrival).getTime() - new Date(t.actualDeparture).getTime();
    if (ms > 0) return Math.max(1, Math.ceil(ms / 86400000));
  }
  return 0;
}

function tripHours(t: TripRowLite): number {
  if (t.plannedDeparture && t.plannedArrival) {
    const ms = new Date(t.plannedArrival).getTime() - new Date(t.plannedDeparture).getTime();
    if (ms > 0) return round2(ms / 3600000);
  }
  if (t.actualDeparture && t.actualArrival) {
    const ms = new Date(t.actualArrival).getTime() - new Date(t.actualDeparture).getTime();
    if (ms > 0) return round2(ms / 3600000);
  }
  return 0;
}

@Injectable()
export class FinanceService {
  constructor(private readonly dataSource: DataSource) {}

  // =========================================================================
  // Data loading (one query set per request, bounded by the period)
  // =========================================================================
  private companyClause(alias: string, companyId: string | null | undefined, params: any[]): string {
    if (!companyId) return '';
    params.push(companyId);
    return ` AND (${alias}."companyId" IS NULL OR ${alias}."companyId" = $${params.length})`;
  }

  private async loadTrips(period: PeriodRange, f: FinanceFilters, companyId?: string | null): Promise<TripRowLite[]> {
    const ts = await resolveCreatedAtExpr(this.dataSource, 'trips', 't');
    const params: any[] = [period.from.toISOString(), period.to.toISOString()];
    let where = `${ts} BETWEEN $1 AND $2`;
    where += this.companyClause('t', companyId, params);
    if (f.truckId) { params.push(f.truckId); where += ` AND t."truckId" = $${params.length}`; }
    if (f.driverId) { params.push(f.driverId); where += ` AND t."driverId" = $${params.length}`; }

    const rows: TripRowLite[] = await this.dataSource.query(
      `SELECT t.id, t."tripNumber" AS trip_number, t.status,
         COALESCE(NULLIF(TRIM(t.distance_km), '')::float, t."distanceKm"::float, 0) AS distance,
         t."truckId", t."driverId", t."trailerId", ${ts} AS created_at,
         t."plannedDeparture", t."plannedArrival", t."actualDeparture", t."actualArrival",
         COALESCE(t."estimatedCost"::float, 0) AS estimated_cost,
         t."estimatedCostBreakdown" AS estimated_breakdown,
         t."tollStatus" AS toll_status, t."tollCost"::float AS toll_cost,
         COALESCE((SELECT SUM(o.price::float) FROM orders o
                   WHERE o."tripId" = t.id AND lower(o.status::text) <> 'cancelled'), 0) AS revenue,
         COALESCE((SELECT SUM(tc.amount::float) FROM trip_costs tc WHERE tc."tripId" = t.id), 0) AS manual_cost,
         (SELECT COUNT(*)::int FROM orders o WHERE o."tripId" = t.id AND lower(o.status::text) <> 'cancelled') AS order_count
       FROM trips t
       WHERE ${where}
       ORDER BY ${ts} ASC`,
      params,
    );

    const ids = rows.map(r => r.id);
    let costs: any[] = [];
    if (ids.length) {
      costs = await this.dataSource.query(
        `SELECT tc."tripId", tc.type, tc.category, tc.description, tc."receiptUrl",
                COALESCE(tc.amount::float, 0) AS amount
         FROM trip_costs tc WHERE tc."tripId" = ANY($1)`,
        [ids],
      );
    }
    const byTrip: Record<string, any[]> = {};
    for (const c of costs) (byTrip[c.tripId] ||= []).push(c);
    for (const r of rows) {
      r.costs = byTrip[r.id] || [];
      // `tripRevenue` reads `revenue_amount`; without this map the aggregated
      // order revenue was invisible and every revenue-based scenario (fleet
      // expansion, break-even, cost sheets) came out as zero.
      r.revenue_amount = num(r.revenue);
    }
    return rows;
  }

  private async loadTrucks(companyId?: string | null): Promise<any[]> {
    const params: any[] = [];
    const where = `1=1${this.companyClause('t', companyId, params)}`;
    return this.dataSource.query(
      `SELECT t.id, t."plateNumber" AS plate, t.brand, t.model, t.status,
         t."costPerKm"::float AS cost_per_km,
         t."maintenanceCostPerKm"::float AS maintenance_per_km,
         t."fixedCostPerDay"::float AS fixed_per_day,
         t."fuelConsumption"::float AS fuel_consumption,
         t."fuelPricePerLiter"::float AS fuel_price,
         t."fuelType" AS fuel_type,
         COALESCE(t."totalMileage"::float, 0) AS total_mileage,
         COALESCE(t."maxWeightKg"::float, 0) AS max_weight,
         t."purchasePrice"::float AS purchase_price,
         t."residualValue"::float AS residual_value,
         t."depreciationMonths"::int AS depreciation_months,
         t."leasingMonthly"::float AS leasing_monthly,
         t."leasingInterestMonthly"::float AS leasing_interest_monthly,
         t."insuranceMonthly"::float AS insurance_monthly,
         t."roadTaxAnnual"::float AS road_tax_annual,
         t."apkCostAnnual"::float AS apk_cost_annual,
         t."otherFixedMonthly"::float AS other_fixed_monthly,
         t."parkingMonthly"::float AS parking_monthly,
         t."washingMonthly"::float AS washing_monthly,
         t."tireCostPerKm"::float AS tire_per_km,
         t."repairCostPerKm"::float AS repair_per_km,
         t."adBlueConsumptionL100"::float AS adblue_l100,
         t."adBluePricePerLiter"::float AS adblue_price
       FROM trucks t WHERE ${where} ORDER BY t."plateNumber"`,
      params,
    );
  }

  private async loadOrderRows(period: PeriodRange, f: FinanceFilters, companyId?: string | null): Promise<any[]> {
    const ts = await resolveCreatedAtExpr(this.dataSource, 'orders', 'o');
    const params: any[] = [period.from.toISOString(), period.to.toISOString()];
    let where = `${ts} BETWEEN $1 AND $2 AND lower(o.status::text) <> 'cancelled'`;
    where += this.companyClause('o', companyId, params);
    if (f.clientId) { params.push(f.clientId); where += ` AND o."clientId" = $${params.length}`; }
    return this.dataSource.query(
      `SELECT o.id, o."orderNumber" AS order_number, COALESCE(o.price::float, 0) AS price,
              o."clientId" AS client_id, c.name AS client_name, o."tripId" AS trip_id,
              o.status, o.origin_country, o.destination_country,
              COALESCE(o.weight_kg::float, 0) AS weight,
              COALESCE(o.pallets::float, 0) AS pallets,
              COALESCE(o.volume_m3::float, 0) AS volume,
              COALESCE(o.loading_meters::float, 0) AS ldm,
              o."distanceKm"::float AS km,
              ${ts} AS created_at
       FROM orders o LEFT JOIN clients c ON c.id = o."clientId"
       WHERE ${where}
       ORDER BY ${ts} ASC`,
      params,
    );
  }

  /**
   * Order profitability: one trip can carry several orders, so the trip cost is
   * split with the configured allocation basis and each order gets exactly its
   * share. Whatever cannot be allocated stays visible as `unallocated`.
   */
  async getOrderProfitability(f: FinanceFilters, companyId?: string | null, method?: string) {
    const basis = (ALLOCATION_BASES.includes(method as AllocationBasis) ? method : 'revenue') as AllocationBasis;
    const { period } = parseRange(f.from, f.to, 3);
    const [trips, orders] = await Promise.all([
      this.loadTrips(period, f, companyId),
      this.loadOrderRows(period, f, companyId),
    ]);
    const tripById: Record<string, TripRowLite> = {};
    for (const t of trips) tripById[t.id] = t;
    const byTrip: Record<string, any[]> = {};
    const standalone: any[] = [];
    for (const o of orders) {
      if (o.trip_id && tripById[o.trip_id]) (byTrip[o.trip_id] ||= []).push(o);
      else standalone.push(o);
    }

    const rows: any[] = [];
    let unallocated = 0;
    let allocatedTotal = 0;
    for (const [tripId, list] of Object.entries(byTrip)) {
      const trip = tripById[tripId];
      const cost = round2(tripDirectCost(trip));
      const result = allocateAmount(cost, list.map(o => ({
        id: o.id, weight: o.weight, pallets: o.pallets, volume: o.volume,
        ldm: o.ldm, revenue: o.price, km: o.km,
      })), basis);
      unallocated = round2(unallocated + result.unallocated);
      allocatedTotal = round2(allocatedTotal + result.allocated);
      for (const order of list) {
        const line = result.allocations.find(a => a.id === order.id);
        const revenue = round2(num(order.price));
        // A missing basis value is NOT a zero cost: the order simply cannot be
        // costed on this basis, so its profit stays unknown instead of showing
        // the full revenue as profit.
        const costed = !!line && line.basisValue !== null;
        const allocatedCost = costed ? line!.amount : null;
        rows.push({
          id: order.id, orderNumber: order.order_number, client: order.client_name || '—',
          tripId, date: order.created_at, revenue,
          allocatedCost, profit: allocatedCost === null ? null : round2(revenue - allocatedCost),
          margin: allocatedCost !== null && revenue > 0 ? round2(((revenue - allocatedCost) / revenue) * 100) : null,
          basis, basisValue: line ? line.basisValue : null,
          basisMissing: !costed,
          country: order.destination_country || order.origin_country || null,
          status: order.status, source: 'trip_cost_model',
        });
      }
    }
    for (const order of standalone) {
      rows.push({
        id: order.id, orderNumber: order.order_number, client: order.client_name || '—',
        tripId: null, date: order.created_at, revenue: round2(num(order.price)),
        allocatedCost: null, profit: null, margin: null, basis, basisValue: null,
        basisMissing: true, country: order.destination_country || order.origin_country || null,
        status: order.status, source: 'no_trip',
      });
    }

    const revenue = round2(rows.reduce((s, r) => s + num(r.revenue), 0));
    const costedRows = rows.filter(r => r.allocatedCost !== null);
    const costedRevenue = round2(costedRows.reduce((s, r) => s + num(r.revenue), 0));
    const costedProfit = round2(costedRows.reduce((s, r) => s + num(r.profit), 0));
    return {
      meta: { modelVersion: COST_MODEL_VERSION, period, basis, allocationMethods: ALLOCATION_BASES },
      summary: {
        orders: rows.length,
        withoutTrip: standalone.length,
        revenue,
        allocatedCost: allocatedTotal,
        unallocated,
        // Profit is stated only for orders whose cost could be allocated.
        costedOrders: costedRows.length,
        costedRevenue,
        profit: costedProfit,
        margin: costedRevenue > 0 ? round2((costedProfit / costedRevenue) * 100) : null,
        missingBasis: rows.filter(r => r.basisMissing).length,
      },
      rows: rows.sort((a, b) => num(b.revenue) - num(a.revenue)),
    };
  }

  private async loadTrailers(companyId?: string | null): Promise<any[]> {
    const params: any[] = [];
    const where = `1=1${this.companyClause('t', companyId, params)}`;
    return this.dataSource.query(
      `SELECT t.id, t."plateNumber" AS plate, t.type, t.status, t."apkExpiry" AS apk_expiry,
         COALESCE(t."maxWeightKg"::float, 0) AS max_weight,
         t."purchasePrice"::float AS purchase_price,
         t."residualValue"::float AS residual_value,
         t."depreciationMonths"::int AS depreciation_months,
         t."leasingMonthly"::float AS leasing_monthly,
         t."insuranceMonthly"::float AS insurance_monthly,
         t."apkCostAnnual"::float AS apk_cost_annual,
         t."tireCostPerKm"::float AS tire_per_km,
         t."maintenanceCostPerKm"::float AS maintenance_per_km,
         t."parkingMonthly"::float AS parking_monthly,
         t."fridgeCostPerDay"::float AS fridge_cost_per_day
       FROM trailers t WHERE ${where} ORDER BY t."plateNumber"`,
      params,
    );
  }

  /** Maps a truck row to the central cost-model input (one mapping, all uses). */
  private truckProfileInput(truck: any) {
    return {
      costPerKm: truck.cost_per_km,
      maintenanceCostPerKm: truck.maintenance_per_km,
      fixedCostPerDay: truck.fixed_per_day,
      fuelConsumption: truck.fuel_consumption,
      fuelPricePerLiter: truck.fuel_price,
      purchasePrice: truck.purchase_price,
      residualValue: truck.residual_value,
      depreciationMonths: truck.depreciation_months,
      leasingMonthly: truck.leasing_monthly,
      leasingInterestMonthly: truck.leasing_interest_monthly,
      insuranceMonthly: truck.insurance_monthly,
      roadTaxAnnual: truck.road_tax_annual,
      apkCostAnnual: truck.apk_cost_annual,
      otherFixedMonthly: truck.other_fixed_monthly,
      parkingMonthly: truck.parking_monthly,
      washingMonthly: truck.washing_monthly,
      tireCostPerKm: truck.tire_per_km,
      repairCostPerKm: truck.repair_per_km,
      adBlueConsumptionL100: truck.adblue_l100,
      adBluePricePerLiter: truck.adblue_price,
    };
  }

  /** Maps a trailer row to the central cost-model input (one mapping, all uses). */
  private trailerProfileInput(trailer: any) {
    return {
      purchasePrice: trailer.purchase_price,
      residualValue: trailer.residual_value,
      depreciationMonths: trailer.depreciation_months,
      leasingMonthly: trailer.leasing_monthly,
      insuranceMonthly: trailer.insurance_monthly,
      apkCostAnnual: trailer.apk_cost_annual,
      parkingMonthly: trailer.parking_monthly,
      tireCostPerKm: trailer.tire_per_km,
      maintenanceCostPerKm: trailer.maintenance_per_km,
      fridgeCostPerDay: trailer.fridge_cost_per_day,
    };
  }

  private async loadDrivers(companyId?: string | null): Promise<any[]> {
    void companyId; // drivers have no company column in the legacy schema
    return this.dataSource.query(
      `SELECT d.id, u.name, d.status, d."payMode" AS pay_mode, d."payRate"::float AS pay_rate,
         d."costPerDay"::float AS cost_per_day, d."costPerHour"::float AS cost_per_hour
       FROM drivers d LEFT JOIN users u ON u.id = d."userId" ORDER BY u.name`,
    );
  }

  private async loadMaintenance(period: PeriodRange, companyId?: string | null): Promise<any[]> {
    const params: any[] = [period.from.toISOString(), period.to.toISOString()];
    const where = `COALESCE(m."completedDate", m."scheduledDate") BETWEEN $1 AND $2` +
      this.companyClause('t', companyId, params);
    return this.dataSource.query(
      `SELECT m.id, m."truckId" AS truck_id, m.status, m."scheduledDate" AS scheduled_date,
              m."completedDate" AS completed_date,
              COALESCE(m.cost::float, 0) AS cost,
              COALESCE(m."partsCost"::float, 0) AS parts_cost,
              COALESCE(m."laborCost"::float, 0) AS labor_cost
       FROM maintenance m LEFT JOIN trucks t ON t.id = m."truckId"
       WHERE ${where}`,
      params,
    );
  }

  private async loadInvoices(clientId?: string | null): Promise<any[]> {
    const params: any[] = [];
    let where = `1=1`;
    if (clientId) { params.push(clientId); where += ` AND i."clientId" = $${params.length}`; }
    const rows = await this.dataSource.query(
      `SELECT i.id, i."invoiceNumber" AS invoice_number, i.status, i.issue_date, i.due_date,
              i."clientId" AS client_id, c.name AS client_name,
              COALESCE(i.total, i.amount, 0)::float AS total,
              COALESCE((SELECT SUM(p.amount::float) FROM payments p WHERE p."invoiceId" = i.id), 0) AS paid
       FROM invoices i LEFT JOIN clients c ON c.id = i."clientId"
       WHERE ${where}`,
      params,
    );
    const ids = rows.map((r: any) => r.id);
    let pays: any[] = [];
    if (ids.length) {
      pays = await this.dataSource.query(
        `SELECT p.id, p.date, p.amount::float AS amount, p.method, p.status, p.reference, p."invoiceId" AS invoice_id
         FROM payments p WHERE p."invoiceId" = ANY($1)`,
        [ids],
      );
    }
    const byInvoice: Record<string, any[]> = {};
    for (const p of pays) (byInvoice[p.invoice_id] ||= []).push(p);
    for (const r of rows) r.payments = byInvoice[r.id] || [];
    return rows;
  }

  private async loadExpenses(period: PeriodRange): Promise<any[]> {
    return this.dataSource.query(
      `SELECT e.id, e.date, e.category, COALESCE(e.amount::float, 0) AS amount,
              e.description, e.currency
       FROM expenses e WHERE e.date BETWEEN $1 AND $2 ORDER BY e.date DESC`,
      [period.from, period.to],
    );
  }

  private async loadSettlements(): Promise<any[]> {
    return this.dataSource.query(
      `SELECT s.id, s."driverId" AS driver_id, s."driverName" AS driver_name, s.status,
              s.month, s.year, COALESCE(s."netPay"::float, 0) AS net_pay,
              COALESCE(s."grossPay"::float, 0) AS gross_pay
       FROM settlements s`,
    );
  }

  private async loadPayrolls(): Promise<any[]> {
    try {
      return await this.dataSource.query(
        `SELECT p.id, p."userId" AS user_id, p.month, p.year, p.status,
                COALESCE(p."grossSalary"::float, 0) AS gross_salary,
                COALESCE(p."totalNetToPay"::float, 0) AS net_pay
         FROM payrolls p`,
      );
    } catch {
      // Payroll tables are optional in older deployments.
      return [];
    }
  }

  private async loadClientOrders(period: PeriodRange, clientId?: string | null): Promise<any[]> {
    const ts = await resolveCreatedAtExpr(this.dataSource, 'orders', 'o');
    const params: any[] = [period.from.toISOString(), period.to.toISOString()];
    let where = `${ts} BETWEEN $1 AND $2 AND lower(o.status::text) <> 'cancelled'`;
    if (clientId) { params.push(clientId); where += ` AND o."clientId" = $${params.length}`; }
    return this.dataSource.query(
      `SELECT o.id, o."orderNumber" AS order_number, o."clientId" AS client_id,
              COALESCE(o.price::float, 0) AS price, o."tripId" AS trip_id, o.status,
              o.origin_country, o.destination_country
       FROM orders o WHERE ${where}`,
      params,
    );
  }

  // =========================================================================
  // Overview — the numbers a manager must be able to explain
  // =========================================================================
  async getFleetCosts(f: FinanceFilters, companyId?: string | null) {
    const { period } = parseRange(f.from, f.to, 3);
    const periodDays = daysInPeriod(period.from, period.to);
    const [allTrips, trucks, trailers, drivers, maintenance, expenses] = await Promise.all([
      this.loadTrips(period, f, companyId),
      this.loadTrucks(companyId),
      this.loadTrailers(companyId),
      this.loadDrivers(companyId),
      this.loadMaintenance(period, companyId),
      this.loadExpenses(period),
    ]);
    const trips = allTrips;

    const maintenanceByTruck: Record<string, number> = {};
    for (const m of maintenance) {
      if (String(m.status).toLowerCase() === 'cancelled') continue;
      const amount = num(m.cost) || round2(num(m.parts_cost) + num(m.labor_cost));
      maintenanceByTruck[m.truck_id] = round2((maintenanceByTruck[m.truck_id] || 0) + amount);
    }

    // ---- trucks ----
    const truckRows = trucks.map(truck => {
      const profile = truckCostProfile(this.truckProfileInput(truck));
      const own = trips.filter(t => t.truckId === truck.id);
      let revenue = 0, cost = 0, km = 0, emptyKm = 0, tripsCount = 0;
      const days = new Set<string>();
      const productive = new Set<string>();
      for (const t of own) {
        const dist = tripDistance(t as any);
        revenue += tripRevenue(t as any);
        cost += tripDirectCost(t as any);
        km += dist;
        tripsCount += 1;
        if (num(t.order_count) === 0) emptyKm += dist;
        const day = isoDay(t.actualDeparture || t.created_at);
        if (day) days.add(day);
        if (day && num(t.order_count) > 0) productive.add(day);
      }
      const sheet = periodCostSheet(
        { operatingCost: cost, documentedCost: maintenanceByTruck[truck.id] || 0, ownershipCost: 0, km, trips: tripsCount, revenue },
        periodDays,
      );
      const ownershipCost = profile.fixed.totalMonthly !== null
        ? round2(profile.fixed.totalMonthly * (periodDays / DAYS_PER_MONTH))
        : null;
      return {
        id: truck.id,
        plate: truck.plate,
        brand: truck.brand,
        model: truck.model,
        status: truck.status,
        km: round2(km),
        emptyKm: round2(emptyKm),
        emptyKmPercent: km > 0 ? round2((emptyKm / km) * 100) : null,
        trips: tripsCount,
        revenue: round2(revenue),
        operatingCost: round2(cost),
        profit: round2(revenue - cost),
        ...sheet,
        costRatePerKm: profile.ratePerKm,
        costRateSource: profile.rateSource,
        rateIncludesFixedCost: profile.rateIncludesFixedCost,
        fuelCostPerKm: profile.fuelCostPerKm,
        adBlueCostPerKm: profile.variable.adBluePerKm,
        tireCostPerKm: profile.variable.tirePerKm,
        maintenanceCostPerKm: profile.maintenanceCostPerKm,
        repairCostPerKm: profile.variable.repairPerKm,
        fixedCost: profile.fixed,
        variableCost: profile.variable,
        ownershipCostPerPeriod: ownershipCost,
        ownershipCostIncludedInRate: profile.rateIncludesFixedCost,
        documentedMaintenanceCost: round2(maintenanceByTruck[truck.id] || 0),
        activeDays: days.size,
        productiveDays: productive.size,
        idleDays: Math.max(0, periodDays - days.size),
        utilizationPercent: periodDays > 0 ? round2((days.size / periodDays) * 100) : null,
        missingFields: profile.missingFields,
      };
    });

    // ---- trailers ----
    const trailerRows = trailers.map(tr => {
      const own = trips.filter(t => t.trailerId === tr.id);
      let revenue = 0, km = 0;
      for (const t of own) { revenue += tripRevenue(t as any); km += tripDistance(t as any); }
      const apkExpired = tr.apk_expiry ? isoDaysBetween(new Date(tr.apk_expiry), new Date()) > 0 : null;
      const profile = trailerCostProfile({
        purchasePrice: tr.purchase_price,
        residualValue: tr.residual_value,
        depreciationMonths: tr.depreciation_months,
        leasingMonthly: tr.leasing_monthly,
        insuranceMonthly: tr.insurance_monthly,
        apkCostAnnual: tr.apk_cost_annual,
        tireCostPerKm: tr.tire_per_km,
        maintenanceCostPerKm: tr.maintenance_per_km,
        parkingMonthly: tr.parking_monthly,
        fridgeCostPerDay: tr.fridge_cost_per_day,
      });
      const activeDays = new Set(own.map(t => isoDay(t.actualDeparture || t.created_at)).filter(Boolean)).size;
      const fixedForPeriod = profile.fixed.totalMonthly !== null
        ? round2(profile.fixed.totalMonthly * (activeDays / DAYS_PER_MONTH))
        : null;
      const variableCost = profile.variable.totalPerKm !== null
        ? round2(profile.variable.totalPerKm * km)
        : null;
      const fridgeCost = profile.fridgeCostPerDay !== null
        ? round2(profile.fridgeCostPerDay * activeDays)
        : null;
      const known = [fixedForPeriod, variableCost, fridgeCost].filter((v): v is number => v !== null);
      const totalCost = known.length > 0 ? round2(known.reduce((s, v) => s + v, 0)) : null;
      return {
        id: tr.id,
        plate: tr.plate,
        type: tr.type,
        status: tr.status,
        km: round2(km),
        trips: own.length,
        revenue: round2(revenue),
        revenuePerKm: km > 0 ? round2(revenue / km) : null,
        utilizationPercent: periodDays > 0
          ? round2((new Set(own.map(t => isoDay(t.created_at)).filter(Boolean)).size / periodDays) * 100)
          : null,
        apkExpiry: tr.apk_expiry,
        apkExpired,
        activeDays,
        fixedCostForPeriod: fixedForPeriod,
        variableCostForPeriod: variableCost,
        fridgeCostForPeriod: fridgeCost,
        totalCostForPeriod: totalCost,
        profit: totalCost === null ? null : round2(revenue - totalCost),
        costPerKm: totalCost !== null && km > 0 ? round2(totalCost / km) : null,
        fixed: profile.fixed,
        variable: profile.variable,
        fridgeCostPerDay: profile.fridgeCostPerDay,
        missingFields: profile.missingFields,
      };
    });

    // ---- drivers ----
    const driverRows = drivers.map(driver => {
      const own = trips.filter(t => t.driverId === driver.id);
      let revenue = 0, km = 0, hours = 0, days = 0;
      for (const t of own) {
        revenue += tripRevenue(t as any);
        km += tripDistance(t as any);
        hours += tripHours(t);
        days += tripDays(t);
      }
      const cost = driverCost(
        {
          payMode: driver.pay_mode, payRate: driver.pay_rate,
          costPerDay: driver.cost_per_day, costPerHour: driver.cost_per_hour,
        },
        { km, revenue, tripDays: days, hours },
      );
      return {
        id: driver.id,
        name: driver.name || '—',
        status: driver.status,
        km: round2(km),
        trips: own.length,
        days,
        hours: round2(hours),
        revenue: round2(revenue),
        driverCost: cost.cost,
        costBasis: cost.basis,
        costFormula: cost.formula,
        costPerKm: cost.cost !== null && km > 0 ? round2(cost.cost / km) : null,
        costPerDay: cost.cost !== null && days > 0 ? round2(cost.cost / days) : null,
        costPerHour: cost.cost !== null && hours > 0 ? round2(cost.cost / hours) : null,
        profit: cost.cost === null ? null : round2(revenue - cost.cost),
        margin: cost.cost === null ? null : marginFromPrice(cost.cost, revenue),
        missingFields: cost.missingFields,
      };
    });

    // ---- fleet comparison ----
    const withKm = truckRows.filter(t => t.km > 0 && t.costPerKm !== null);
    const fleetCostPerKm = withKm.length
      ? round2(withKm.reduce((s, t) => s + num(t.costPerKm), 0) / withKm.length)
      : null;
    for (const t of truckRows) {
      (t as any).vsFleetCostPerKm = fleetCostPerKm !== null && t.costPerKm !== null
        ? round2(t.costPerKm - fleetCostPerKm)
        : null;
    }

    const overheadTotal = round2(expenses.reduce((s, e) => s + num(e.amount), 0));
    const basis = {
      km: truckRows.reduce((s, t) => s + t.km, 0),
      trips: truckRows.reduce((s, t) => s + t.trips, 0),
      revenue: truckRows.reduce((s, t) => s + t.revenue, 0),
    };
    const rates = overheadRates(overheadTotal, basis);

    return {
      meta: {
        modelVersion: COST_MODEL_VERSION,
        period: { from: period.from, to: period.to, days: periodDays },
      },
      trucks: truckRows,
      trailers: trailerRows,
      drivers: driverRows,
      fleet: {
        costPerKm: fleetCostPerKm,
        trucks: truckRows.length,
        totalKm: round2(basis.km),
        totalRevenue: round2(basis.revenue),
        totalOperatingCost: round2(truckRows.reduce((s, t) => s + t.operatingCost, 0)),
        incompleteTrucks: truckRows.filter(t => t.missingFields.includes('costPerKm')).length,
        incompleteDrivers: driverRows.filter(d => d.missingFields.length > 0).length,
      },
      overhead: {
        total: overheadTotal,
        basis,
        rates,
        byMethod: (['per_km', 'per_trip', 'per_revenue'] as OverheadAllocationMethod[]).map(method => ({
          method,
          rate: overheadRateFor(method, rates),
          truckAllocations: truckRows.map(t => ({
            id: t.id,
            plate: t.plate,
            amount: overheadRateFor(method, rates) === null ? null : round2(
              overheadRateFor(method, rates)! * (method === 'per_trip' ? t.trips : method === 'per_revenue' ? t.revenue : t.km),
            ),
          })),
        })),
      },
    };
  }

  // =========================================================================
  // Estimated vs actual
  // =========================================================================
  async getEstimatedVsActual(f: FinanceFilters, companyId?: string | null) {
    const { period } = parseRange(f.from, f.to, 3);
    const trips = await this.loadTrips(period, f, companyId);
    const rows = trips
      .filter(t => COMPLETED.has(String(t.status).toLowerCase()))
      .map(t => {
        const estimated = num(t.estimated_cost) > 0 ? round2(num(t.estimated_cost)) : null;
        const actual = num(t.manual_cost) > 0 ? round2(num(t.manual_cost)) : null;
        const difference = estimated !== null && actual !== null ? round2(actual - estimated) : null;
        const differencePercent = difference !== null && estimated
          ? round2((difference / estimated) * 100)
          : null;
        return {
          id: t.id,
          tripNumber: t.trip_number,
          date: t.created_at,
          km: round2(tripDistance(t as any)),
          revenue: tripRevenue(t as any),
          estimatedCost: estimated,
          actualCost: actual,
          difference,
          differencePercent,
          status: estimated === null || actual === null
            ? 'incomplete'
            : Math.abs(differencePercent ?? 0) > 25 ? 'variance' : 'reconciled',
          hasBreakdown: !!t.estimated_breakdown,
          documents: t.costs.filter(c => !!c.receiptUrl).length,
        };
      });

    const complete = rows.filter(r => r.estimatedCost !== null && r.actualCost !== null);
    return {
      meta: { modelVersion: COST_MODEL_VERSION, period },
      rows,
      summary: {
        trips: rows.length,
        reconciled: rows.filter(r => r.status === 'reconciled').length,
        variance: rows.filter(r => r.status === 'variance').length,
        incomplete: rows.filter(r => r.status === 'incomplete').length,
        estimatedTotal: round2(complete.reduce((s, r) => s + num(r.estimatedCost), 0)),
        actualTotal: round2(complete.reduce((s, r) => s + num(r.actualCost), 0)),
        differenceTotal: round2(complete.reduce((s, r) => s + num(r.difference), 0)),
      },
      definition: {
        estimated: 'CostEngine estimate stored on the trip (trip.estimatedCost)',
        actual: 'Confirmed trip_costs rows with a document (trip_costs.amount)',
        note: 'A trip without documented costs is "incomplete", never €0.',
      },
    };
  }

  // =========================================================================
  // Customer profitability (revenue is not profitability)
  // =========================================================================
  async getReconciliation(f: FinanceFilters, companyId?: string | null) {
    const { period } = parseRange(f.from, f.to, 3);
    const [trips, expenses, invoices, trucks, drivers, trailers, maintenance] = await Promise.all([
      this.loadTrips(period, f, companyId),
      this.loadExpenses(period),
      this.loadInvoices(f.clientId),
      this.loadTrucks(companyId),
      this.loadDrivers(companyId),
      this.loadTrailers(companyId),
      this.loadMaintenance(period, companyId),
    ]);

    const issues: any[] = [];
    const push = (i: any) => issues.push(i);
    const today = new Date();

    for (const t of trips) {
      const status = String(t.status).toLowerCase();
      if (CANCELLED.has(status)) continue;
      const revenue = tripRevenue(t as any);
      const km = tripDistance(t as any);

      if (COMPLETED.has(status) && revenue <= 0) {
        push({
          code: 'TRIP_WITHOUT_REVENUE', severity: 'high', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: null,
          params: { trip: t.trip_number || t.id, km: round2(km) },
        });
      }
      if (COMPLETED.has(status) && num(t.estimated_cost) <= 0) {
        push({
          code: 'TRIP_WITHOUT_ESTIMATE', severity: 'medium', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: null,
          params: { trip: t.trip_number || t.id },
        });
      }
      if (COMPLETED.has(status) && num(t.manual_cost) <= 0) {
        push({
          code: 'TRIP_WITHOUT_ACTUAL_COSTS', severity: 'medium', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: null,
          params: { trip: t.trip_number || t.id },
        });
      }
      if (km <= 0 && !CANCELLED.has(status)) {
        push({
          code: 'TRIP_DISTANCE_MISSING', severity: 'medium', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: null,
          params: { trip: t.trip_number || t.id },
        });
      }
      if (km > 3000) {
        push({
          code: 'TRIP_DISTANCE_UNUSUAL', severity: 'low', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: round2(km),
          params: { trip: t.trip_number || t.id, km: round2(km) },
        });
      }
      if (COMPLETED.has(status) && ['not_calculated', 'unavailable', ''].includes(String(t.toll_status || '').toLowerCase())) {
        push({
          code: 'TOLL_UNAVAILABLE', severity: 'low', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: null,
          params: { trip: t.trip_number || t.id },
        });
      }
      if (revenue > 0 && tripProfit(t as any) < 0) {
        push({
          code: 'NEGATIVE_MARGIN', severity: 'high', entity: 'trip', entityId: t.id,
          reference: t.trip_number, amount: round2(tripProfit(t as any)),
          params: { trip: t.trip_number || t.id, loss: round2(tripProfit(t as any)) },
        });
      }
      const estimated = num(t.estimated_cost);
      const actual = num(t.manual_cost);
      if (estimated > 0 && actual > 0) {
        const diffPct = round2(((actual - estimated) / estimated) * 100);
        if (Math.abs(diffPct) > 25) {
          push({
            code: 'ESTIMATE_VARIANCE', severity: 'medium', entity: 'trip', entityId: t.id,
            reference: t.trip_number, amount: round2(actual - estimated),
            params: { trip: t.trip_number || t.id, percent: diffPct },
          });
        }
      }
      for (const c of t.costs) {
        const type = String(c.type || c.category || '').toLowerCase();
        if (type === 'fuel' && (num(c.amount) <= 0 || num(c.amount) > 2000)) {
          push({
            code: 'FUEL_AMOUNT_SUSPICIOUS', severity: 'medium', entity: 'trip_cost', entityId: c.id || t.id,
            reference: t.trip_number, amount: round2(num(c.amount)),
            params: { trip: t.trip_number || t.id, amount: round2(num(c.amount)) },
          });
        }
      }
    }

    // Duplicate expense detection (same day + amount + category)
    const seen: Record<string, any[]> = {};
    for (const e of expenses) {
      const key = `${e.date}-${num(e.amount)}-${e.category}`;
      (seen[key] ||= []).push(e);
    }
    for (const group of Object.values(seen)) {
      if (group.length > 1) {
        push({
          code: 'DUPLICATE_EXPENSE', severity: 'high', entity: 'expense', entityId: group[0].id,
          reference: null, amount: round2(num(group[0].amount)),
          params: { count: group.length, amount: round2(num(group[0].amount)), date: isoDay(group[0].date) },
        });
      }
    }

    // Duplicate invoice numbers
    const invSeen: Record<string, number> = {};
    for (const inv of invoices) {
      const key = String(inv.invoice_number || '');
      if (key) invSeen[key] = (invSeen[key] || 0) + 1;
    }
    for (const [number, count] of Object.entries(invSeen)) {
      if (count > 1) {
        push({
          code: 'DUPLICATE_INVOICE', severity: 'high', entity: 'invoice', entityId: null,
          reference: number, amount: null, params: { invoice: number, count },
        });
      }
    }

    // Overdue receivables
    for (const inv of invoices) {
      if (String(inv.status).toLowerCase() === 'cancelled') continue;
      const remaining = Math.max(0, num(inv.total) - num(inv.paid));
      if (remaining <= 0) continue;
      const daysLate = inv.due_date ? isoDaysBetween(new Date(inv.due_date), today) : 0;
      if (daysLate > 0) {
        push({
          code: 'OVERDUE_RECEIVABLE', severity: 'high', entity: 'invoice', entityId: inv.id,
          reference: inv.invoice_number, amount: round2(remaining),
          params: { invoice: inv.invoice_number, days: daysLate, amount: round2(remaining) },
        });
      }
    }

    // Vehicle / driver master data
    for (const truck of trucks) {
      if (num(truck.cost_per_km) <= 0) {
        push({
          code: 'TRUCK_COST_RATE_MISSING', severity: 'medium', entity: 'truck', entityId: truck.id,
          reference: truck.plate, amount: null, params: { plate: truck.plate },
        });
      }
    }
    for (const d of drivers) {
      const mode = String(d.pay_mode || '').toLowerCase();
      const hasProfile = (['per_km', 'percent'].includes(mode) && num(d.pay_rate) > 0) ||
        num(d.cost_per_day) > 0 || num(d.cost_per_hour) > 0;
      if (!hasProfile) {
        push({
          code: 'DRIVER_COST_PROFILE_MISSING', severity: 'medium', entity: 'driver', entityId: d.id,
          reference: d.name, amount: null, params: { driver: d.name || '—' },
        });
      }
    }
    for (const tr of trailers) {
      if (tr.apk_expiry && isoDaysBetween(new Date(tr.apk_expiry), today) > 0) {
        push({
          code: 'TRAILER_APK_EXPIRED', severity: 'high', entity: 'trailer', entityId: tr.id,
          reference: tr.plate, amount: null, params: { plate: tr.plate },
        });
      }
    }
    for (const m of maintenance) {
      if (String(m.status).toLowerCase() !== 'done' && m.scheduled_date && new Date(m.scheduled_date) < today) {
        push({
          code: 'MAINTENANCE_OVERDUE', severity: 'medium', entity: 'maintenance', entityId: m.id,
          reference: m.truck_id, amount: round2(num(m.cost)), params: { id: m.id },
        });
      }
    }

    const bySeverity = { high: 0, medium: 0, low: 0 };
    for (const i of issues) (bySeverity as any)[i.severity] += 1;

    return {
      meta: { modelVersion: COST_MODEL_VERSION, period, generatedAt: new Date() },
      issues,
      summary: {
        total: issues.length,
        bySeverity,
        byCode: issues.reduce((acc: Record<string, number>, i) => {
          acc[i.code] = (acc[i.code] || 0) + 1;
          return acc;
        }, {}),
      },
      states: ['estimated', 'actual', 'partially_reconciled', 'reconciled', 'disputed'],
    };
  }

  // =========================================================================
  // Cash-flow forecast (30 / 60 / 90 days)
  // =========================================================================
  async getForecast(f: FinanceFilters, companyId?: string | null) {
    const { period } = parseRange(f.from, f.to, 3);
    const [invoices, settlements, payrolls, expenses, trucks, trips] = await Promise.all([
      this.loadInvoices(f.clientId),
      this.loadSettlements(),
      this.loadPayrolls(),
      this.loadExpenses(period),
      this.loadTrucks(companyId),
      this.loadTrips(period, f, companyId),
    ]);

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const bucketOf = (date: Date): 0 | 1 | 2 => {
      const days = isoDaysBetween(today, date);
      if (days <= 30) return 0;
      if (days <= 60) return 1;
      return 2;
    };

    const incoming = [0, 0, 0];
    const overdueIncoming = [0, 0, 0];
    for (const inv of invoices) {
      if (String(inv.status).toLowerCase() === 'cancelled') continue;
      const remaining = Math.max(0, num(inv.total) - num(inv.paid));
      if (remaining <= 0) continue;
      if (!inv.due_date) {
        incoming[0] += remaining;
        continue;
      }
      const due = new Date(inv.due_date);
      if (isoDaysBetween(due, today) > 0) {
        overdueIncoming[0] += remaining;
        incoming[0] += remaining;
      } else {
        const b = bucketOf(due);
        incoming[b] += remaining;
        if (b === 0) overdueIncoming[0] += 0;
      }
    }

    // Recurring obligations
    const unpaidSettlements = settlements
      .filter(s => String(s.status).toLowerCase() !== 'paid')
      .reduce((s, x) => s + num(x.net_pay), 0);
    const monthlyPayroll = (() => {
      if (!payrolls.length) return null;
      const latest = payrolls.reduce((best: any, p: any) => {
        const key = num(p.year) * 100 + num(p.month);
        const bestKey = best ? num(best.year) * 100 + num(best.month) : -1;
        return key > bestKey ? p : best;
      }, null);
      const month = latest ? payrolls.filter(p => p.month === latest.month && p.year === latest.year) : [];
      return month.length ? round2(month.reduce((s: number, p: any) => s + num(p.gross_salary), 0)) : null;
    })();
    const monthlyFixedTrucks = (() => {
      const rates = trucks.map(t => num(t.fixed_per_day)).filter(v => v > 0);
      if (!rates.length || rates.length !== trucks.length) return null;
      return round2(rates.reduce((s, v) => s + v, 0) * 30.44);
    })();
    const periodDays = daysInPeriod(period.from, period.to);
    const monthlyExpenses = periodDays > 0
      ? toMonthly(expenses.reduce((s, e) => s + num(e.amount), 0), periodDays)
      : null;

    // Every bucket carries the same run-rate; unpaid settlements are due now,
    // so they are already inside `recurring` and are not added a second time.
    const recurring = round2(
      num(unpaidSettlements) + num(monthlyPayroll) + num(monthlyFixedTrucks) + num(monthlyExpenses),
    );
    const outgoing = [0, 0, 0].map(() => recurring);

    let cumulative = 0;
    const buckets = [0, 1, 2].map(i => {
      const net = round2(incoming[i] - outgoing[i]);
      cumulative = round2(cumulative + net);
      return {
        key: i === 0 ? 'd30' : i === 1 ? 'd60' : 'd90',
        days: i === 0 ? 30 : i === 1 ? 60 : 90,
        incoming: round2(incoming[i]),
        overdueIncluded: round2(overdueIncoming[i]),
        outgoing: round2(outgoing[i]),
        net,
        cumulative,
      };
    });

    const assumptions = [
      { key: 'ar_due_dates', value: 'invoice due_date', source: 'invoices' },
      { key: 'unpaid_settlements', value: round2(unpaidSettlements), source: 'settlements' },
      { key: 'monthly_payroll', value: monthlyPayroll, source: 'payrolls' },
      { key: 'monthly_truck_fixed', value: monthlyFixedTrucks, source: 'trucks.fixedCostPerDay' },
      { key: 'monthly_expenses_run_rate', value: monthlyExpenses, source: 'expenses' },
      { key: 'collection_assumption', value: 'invoices are collected on their due date', source: 'model' },
      { key: 'period_trips', value: trips.length, source: 'trips' },
    ];

    return {
      meta: { modelVersion: COST_MODEL_VERSION, generatedAt: new Date(), isEstimate: true },
      openingBalance: null,
      buckets,
      assumptions,
      missing: [
        { key: 'openingBalance', reason: 'no_bank_integration' },
        ...(monthlyPayroll === null ? [{ key: 'monthlyPayroll', reason: 'no_payroll_rows' }] : []),
        ...(monthlyFixedTrucks === null ? [{ key: 'monthlyTruckFixed', reason: 'truck_fixed_cost_incomplete' }] : []),
      ],
    };
  }

  // =========================================================================
  // Break-even (single truck) — accepted assumptions are always echoed back
  // =========================================================================
  async breakEven(body: any, companyId?: string | null) {
    const { period } = parseRange(undefined, undefined, 3);
    const [trips, trucks, drivers, expenses] = await Promise.all([
      this.loadTrips(period, {}, companyId),
      this.loadTrucks(companyId),
      this.loadDrivers(companyId),
      this.loadExpenses(period),
    ]);
    const days = daysInPeriod(period.from, period.to);
    const truck = body?.truckId ? trucks.find(t => t.id === body.truckId) : trucks[0];
    const profile = truckCostProfile(truck ? this.truckProfileInput(truck) : null);

    const ownTrips = truck ? trips.filter(t => t.truckId === truck.id) : [];
    const km = ownTrips.reduce((s, t) => s + tripDistance(t as any), 0);
    const revenue = ownTrips.reduce((s, t) => s + tripRevenue(t as any), 0);
    const driver = body?.driverId ? drivers.find(d => d.id === body.driverId) : drivers[0];
    const driverTripDays = ownTrips.reduce((s, t) => s + tripDays(t), 0);
    const driverMonthly = driver
      ? num(driver.cost_per_day) > 0
        ? round2(num(driver.cost_per_day) * 21.67)
        : num(driver.pay_rate) > 0
          ? round2(num(driver.pay_rate) * (km / Math.max(1, days) * 30.44))
          : 0
      : 0;
    const overheadPerTruck = trucks.length
      ? round2(expenses.reduce((s, e) => s + num(e.amount), 0) / trucks.length)
      : 0;

    const variable = round2(num(profile.fuelCostPerKm) + num(profile.maintenanceCostPerKm));
    const input: BreakEvenInput = {
      fixedMonthly: body?.fixedMonthly ?? (profile.fixedCostPerDay !== null ? round2(profile.fixedCostPerDay * 30.44) : 0),
      driverMonthly: body?.driverMonthly ?? driverMonthly,
      overheadMonthly: body?.overheadMonthly ?? overheadPerTruck,
      variableCostPerKm: body?.variableCostPerKm ?? variable,
      revenuePerKm: body?.revenuePerKm ?? (km > 0 ? round2(revenue / km) : 0),
      avgTripKm: body?.avgTripKm ?? (ownTrips.length > 0 ? round2(km / ownTrips.length) : 0),
      minPricePerTrip: body?.minPricePerTrip ?? null,
    };

    const result = computeBreakEven(input);

    return {
      meta: { modelVersion: COST_MODEL_VERSION, period, truckId: truck?.id || null, requestedDays: driverTripDays },
      truck: truck ? { id: truck.id, plate: truck.plate } : null,
      input,
      result,
      scenario: {
        targetMarginPercent: num(body?.targetMarginPercent) || 20,
        recommendedPricePerTrip: result.minPricePerTrip !== null
          ? sellingPriceForMargin(
            round2(result.monthlyCost / Math.max(1, result.breakEvenTrips || 1)),
            num(body?.targetMarginPercent) || 20,
          )
          : null,
      },
      assumptionsUsed: Object.entries(input).map(([key, value]) => ({ key, value })),
    };
  }

  // =========================================================================
  // Fleet expansion — uses real fleet averages as editable starting values
  // =========================================================================
  async expansion(body: any, companyId?: string | null) {
    const { period } = parseRange(undefined, undefined, 3);
    const [trips, trucks, expenses] = await Promise.all([
      this.loadTrips(period, {}, companyId),
      this.loadTrucks(companyId),
      this.loadExpenses(period),
    ]);
    const days = daysInPeriod(period.from, period.to);
    const revenue = trips.reduce((s, t) => s + tripRevenue(t as any), 0);
    const km = trips.reduce((s, t) => s + tripDistance(t as any), 0);
    const truckCount = Math.max(1, trucks.length);
    const perTruckRevenue = toMonthly(revenue / truckCount, days);
    const perTruckKm = toMonthly(km / truckCount, days);
    const overheadPerTruck = toMonthly(expenses.reduce((s, e) => s + num(e.amount), 0) / truckCount, days);
    const avgRate = km > 0 ? round2(trips.reduce((s, t) => s + tripDirectCost(t as any), 0) / km) : null;

    const defaults = {
      revenuePerTruckMonth: perTruckRevenue,
      kmPerTruckMonth: perTruckKm,
      variableCostPerKm: avgRate,
      monthlyOverheadPerTruck: overheadPerTruck,
    };

    const requested = Array.isArray(body?.scenarios) && body.scenarios.length
      ? body.scenarios
      : [1, 3, 5, 7, 10].map(n => ({
        trucks: n, drivers: n,
        revenuePerTruckMonth: body?.revenuePerTruckMonth ?? perTruckRevenue,
        kmPerTruckMonth: body?.kmPerTruckMonth ?? perTruckKm,
        variableCostPerKm: body?.variableCostPerKm ?? avgRate,
        monthlyOverheadPerTruck: body?.monthlyOverheadPerTruck ?? overheadPerTruck,
        monthlyDriverCost: body?.monthlyDriverCost ?? 4500,
        monthlyFinancePerTruck: body?.monthlyFinancePerTruck ?? null,
        monthlyFixedPerTruck: body?.monthlyFixedPerTruck ?? null,
        purchasePricePerTruck: body?.purchasePricePerTruck ?? null,
      }));

    const scenarios = requested.map((s: any) => {
      const result = expansionScenario({
        trucks: s.trucks, drivers: s.drivers ?? s.trucks,
        purchasePricePerTruck: s.purchasePricePerTruck,
        monthlyFinancePerTruck: s.monthlyFinancePerTruck,
        monthlyFixedPerTruck: s.monthlyFixedPerTruck,
        monthlyDriverCost: s.monthlyDriverCost,
        monthlyOverheadPerTruck: s.monthlyOverheadPerTruck,
        revenuePerTruckMonth: s.revenuePerTruckMonth,
        variableCostPerKm: s.variableCostPerKm,
        kmPerTruckMonth: s.kmPerTruckMonth,
      });
      return { input: s, result };
    });

    return {
      meta: { modelVersion: COST_MODEL_VERSION, period, isEstimate: true },
      defaults,
      currentFleet: { trucks: trucks.length, trips: trips.length, km: round2(km), revenue: round2(revenue) },
      scenarios,
      assumptions: [
        { key: 'revenuePerTruckMonth', source: 'current fleet average (last 3 months)' },
        { key: 'kmPerTruckMonth', source: 'current fleet average (last 3 months)' },
        { key: 'variableCostPerKm', source: 'current fleet operating cost per km' },
        { key: 'monthlyOverheadPerTruck', source: 'period expenses / trucks' },
      ],
    };
  }

  // =========================================================================
  // Quotation cost estimate — the single source used by the Orders calculator
  // =========================================================================
  /**
   * Cost estimate for a planned trip, before a price is agreed.
   *
   * Uses the same model as the rest of the application:
   *   • a configured €/km is the all-in vehicle cost (fuel, maintenance and
   *     fixed ownership already inside it, reported as components only);
   *   • without that rate the vehicle cost is fuel + maintenance + fixed days,
   *     and a missing component makes the estimate incomplete instead of zero;
   *   • the driver cost comes from the driver profile only.
   * Missing inputs are returned in `missingFields`; `costComplete` is false.
   */
  async costEstimate(body: any, companyId?: string | null) {
    const distanceKm = num(body?.distanceKm);
    const targetMargin = body?.targetMarginPercent === undefined
      ? 20
      : num(body.targetMarginPercent);

    let truck: any = null;
    let truckAssumed = false;
    const fleet = await this.loadTrucks(companyId);
    if (body?.truckId) {
      truck = fleet.find(r => r.id === body.truckId) || null;
    } else if (fleet.length === 1) {
      // A one-truck company has no ambiguity; using its real profile is more
      // honest than pricing with a generic default rate.
      truck = fleet[0];
      truckAssumed = true;
    }
    const profile = truckCostProfile(truck ? this.truckProfileInput(truck) : null);

    const missingFields: string[] = [];
    const estimatedFields: string[] = [];
    if (!(distanceKm > 0)) missingFields.push('distanceKm');
    if (!truck) missingFields.push('truckId');

    const fuelCost = profile.fuelCostPerKm !== null && distanceKm > 0
      ? round2(distanceKm * profile.fuelCostPerKm)
      : null;
    const maintenanceCost = profile.maintenanceCostPerKm !== null && distanceKm > 0
      ? round2(distanceKm * profile.maintenanceCostPerKm)
      : null;
    const tripDays = body?.tripDays !== undefined && num(body.tripDays) > 0
      ? Math.ceil(num(body.tripDays))
      : (distanceKm > 0 ? Math.max(1, Math.ceil(distanceKm / 500)) : null);
    if (body?.tripDays === undefined && tripDays !== null) estimatedFields.push('tripDays');
    const fixedCost = profile.fixedCostPerDay !== null && tripDays !== null
      ? round2(profile.fixedCostPerDay * tripDays)
      : null;

    let vehicleCost: number | null;
    if (profile.rateIncludesFixedCost && distanceKm > 0) {
      vehicleCost = round2(distanceKm * profile.ratePerKm);
    } else if (distanceKm > 0) {
      const parts = [fuelCost, maintenanceCost, fixedCost];
      vehicleCost = parts.every(p => p !== null)
        ? round2(parts.reduce((s, p) => s + num(p), 0))
        : null;
    } else {
      vehicleCost = null;
    }
    const tollCost = body?.tollCost === undefined || body?.tollCost === null
      ? null
      : round2(num(body.tollCost));
    if (tollCost === null) {
      estimatedFields.push('tollCost');
      missingFields.push('tollCost');
    }

    let driver: DriverCostLine | null = null;
    if (body?.driverId) {
      const drivers = await this.loadDrivers(companyId);
      const d = drivers.find(r => r.id === body.driverId);
      if (d) {
        const hasPayConfig = Boolean(d.pay_mode) || num(d.cost_per_day) > 0 || num(d.cost_per_hour) > 0;
        if (hasPayConfig) {
          const baseRevenue = num(body?.revenue);
          const result = driverCost(
            {
              payMode: d.pay_mode, payRate: d.pay_rate,
              costPerDay: d.cost_per_day, costPerHour: d.cost_per_hour,
            },
            {
              km: distanceKm,
              revenue: baseRevenue,
              tripDays: tripDays || 0,
              hours: body?.hours !== undefined ? num(body.hours) : 0,
            },
          );
          driver = { value: result.cost, basis: result.basis, formula: result.formula, missingFields: result.missingFields };
          if (result.cost === null) missingFields.push(...result.missingFields.map(f => `driver.${f}`));
        } else {
          // No pay fields on the driver record: fall back to the dated employer
          // cost rule (CAO / contract). The monthly employer cost is allocated
          // by calendar time over the trip days — an explicit method, not a guess.
          const rules: any[] = await this.dataSource.query(
            `SELECT * FROM driver_cost_rules r
             WHERE (r."companyId" IS NULL OR r."companyId" = $1::uuid)
               AND (r."driverId" = $2::uuid OR r."driverId" IS NULL)
               AND r."validFrom" <= CURRENT_DATE AND (r."validTo" IS NULL OR r."validTo" >= CURRENT_DATE)
             ORDER BY (r."driverId" IS NOT NULL) DESC, r."validFrom" DESC
             LIMIT 1`,
            [companyId || null, d.id],
          );
          if (rules.length) {
            const employer = driverEmployerCost(rules[0], {
              km: distanceKm,
              trips: 1,
              workDays: tripDays || undefined,
              perDiemDays: tripDays || undefined,
            });
            const value = employer.totalMonthly !== null && tripDays
              ? round2((employer.totalMonthly / DAYS_PER_MONTH) * tripDays)
              : null;
            driver = {
              value,
              basis: 'driver_rule' as any,
              formula: `monthly employer cost / ${DAYS_PER_MONTH} days × ${tripDays ?? 0} trip days`,
              missingFields: employer.missingFields,
            };
            if (value === null) missingFields.push(...employer.missingFields.map(f => `driver.${f}`));
          } else {
            missingFields.push('driverId');
          }
        }
      } else {
        missingFields.push('driverId');
      }
    } else {
      missingFields.push('driverId');
    }

    // ---- trailer (a separate asset, never inside the truck's €/km) --------
    let trailerCost: number | null = null;
    const trailerLines: Array<{ key: string; amount: number | null; basis?: string }> = [];
    if (body?.trailerId) {
      const trailers = await this.loadTrailers(companyId);
      const selected = trailers.find((r) => r.id === body.trailerId);
      if (!selected) {
        missingFields.push('trailerId');
      } else {
        const trailerProfile = trailerCostProfile(this.trailerProfileInput(selected));
        const variableComplete = trailerProfile.variable.missingFields.length === 0;
        const variable = variableComplete && distanceKm > 0 && trailerProfile.variable.totalPerKm !== null
          ? round2(distanceKm * trailerProfile.variable.totalPerKm)
          : null;
        const fixed = trailerProfile.fixed.perDay !== null && tripDays !== null
          ? round2(trailerProfile.fixed.perDay * tripDays)
          : null;
        const fridge = body?.fridge === true
          ? (trailerProfile.fridgeCostPerDay !== null && tripDays !== null
            ? round2(trailerProfile.fridgeCostPerDay * tripDays)
            : null)
          : 0;
        if (variable === null) missingFields.push('trailer.tireCostPerKm/maintenanceCostPerKm');
        if (fixed === null) missingFields.push('trailer.fixedCostPerDay');
        if (fridge === null) missingFields.push('trailer.fridgeCostPerDay');
        trailerLines.push(
          { key: 'trailer_variable', amount: variable, basis: `${round2(distanceKm)} km × ${trailerProfile.variable.totalPerKm ?? '—'} €/km` },
          { key: 'trailer_fixed', amount: fixed, basis: `${tripDays ?? 0} days × ${trailerProfile.fixed.perDay ?? '—'} €/day` },
        );
        if (fridge !== null && fridge > 0) {
          trailerLines.push({ key: 'trailer_fridge', amount: fridge, basis: `${tripDays ?? 0} days × ${trailerProfile.fridgeCostPerDay} €/day` });
        }
        trailerCost = variable !== null && fixed !== null && fridge !== null
          ? round2(variable + fixed + fridge)
          : null;
      }
    }

    // ---- overhead (opt-in: allocated from recorded expenses over a period) -
    let overheadCost: number | null = null;
    let overhead: any = null;
    const overheadRequested = body?.includeOverhead === true || body?.overheadMethod !== undefined;
    if (overheadRequested) {
      const allowed = ['per_km', 'per_trip', 'per_revenue'];
      const method = allowed.includes(body?.overheadMethod) ? body.overheadMethod : 'per_km';
      const periodDays = Math.min(366, Math.max(1, Math.round(num(body?.overheadPeriodDays) || 30)));
      const periodTo = new Date();
      periodTo.setHours(23, 59, 59, 999);
      const periodFrom = new Date(periodTo);
      periodFrom.setDate(periodFrom.getDate() - (periodDays - 1));
      periodFrom.setHours(0, 0, 0, 0);
      const [overheadExpenses, periodTrips] = await Promise.all([
        this.loadExpenses({ from: periodFrom, to: periodTo }),
        this.loadTrips({ from: periodFrom, to: periodTo }, {}, companyId),
      ]);
      const overheadTotal = round2(overheadExpenses.reduce((s: number, e: any) => s + num(e.amount), 0));
      const basis = {
        km: round2(periodTrips.reduce((s: number, t: any) => s + num(t.distance), 0)),
        trips: periodTrips.length,
        revenue: round2(periodTrips.reduce((s: number, t: any) => s + num(t.revenue ?? t.revenue_amount), 0)),
      };
      const rates = overheadRates(overheadTotal, basis, method);
      const rate = overheadRateFor(method, rates);
      const revenueBase = num(body?.revenue);
      const appliedBasis = method === 'per_trip'
        ? 1
        : method === 'per_revenue'
          ? (revenueBase > 0 ? revenueBase : null)
          : distanceKm;
      if (overheadTotal <= 0) missingFields.push('overhead.total');
      if (rate === null || appliedBasis === null || !(appliedBasis > 0)) {
        missingFields.push(method === 'per_revenue' ? 'overhead.revenue' : method === 'per_trip' ? 'overhead.basis.trips' : 'overhead.basis.km');
      } else {
        overheadCost = round2(rate * appliedBasis);
      }
      if (body?.overheadPeriodDays === undefined) estimatedFields.push('overheadPeriod');
      overhead = {
        method,
        periodDays,
        total: overheadTotal,
        basis,
        rate,
        amount: overheadCost,
      };
    }

    const total = vehicleCost === null
      ? null
      : round2(vehicleCost + num(tollCost) + num(driver?.value) + num(trailerCost) + num(overheadCost));
    const costComplete = total !== null && tollCost !== null && driver !== null && driver.value !== null
      && (!body?.trailerId || trailerCost !== null)
      && (!overheadRequested || overheadCost !== null);

    // Explicit cost lines: every component is visible, and `counted` tells
    // whether its amount is already part of the total (a component inside an
    // all-in €/km is shown for transparency but never added twice).
    const costLines = [
      {
        key: 'vehicle',
        amount: vehicleCost,
        counted: profile.rateIncludesFixedCost && vehicleCost !== null,
        basis: profile.rateIncludesFixedCost
          ? `${round2(distanceKm)} km × ${profile.ratePerKm} €/km (all-in)`
          : 'fuel + maintenance + fixed days',
      },
      {
        key: 'fuel',
        amount: fuelCost,
        counted: !profile.rateIncludesFixedCost && fuelCost !== null,
        includedIn: profile.rateIncludesFixedCost ? 'vehicle' : null,
        basis: `${round2(distanceKm)} km × ${profile.fuelCostPerKm ?? '—'} €/km`,
      },
      {
        key: 'maintenance',
        amount: maintenanceCost,
        counted: !profile.rateIncludesFixedCost && maintenanceCost !== null,
        includedIn: profile.rateIncludesFixedCost ? 'vehicle' : null,
        basis: `${round2(distanceKm)} km × ${profile.maintenanceCostPerKm ?? '—'} €/km`,
      },
      {
        key: 'fixed',
        amount: fixedCost,
        counted: !profile.rateIncludesFixedCost && fixedCost !== null,
        includedIn: profile.rateIncludesFixedCost ? 'vehicle' : null,
        basis: `${tripDays ?? 0} days × ${profile.fixedCostPerDay ?? '—'} €/day`,
      },
      { key: 'tolls', amount: tollCost, counted: tollCost !== null },
      { key: 'driver', amount: driver?.value ?? null, counted: (driver?.value ?? null) !== null, basis: driver?.formula || null },
      ...trailerLines.map((line) => ({ ...line, counted: trailerCost !== null, includedIn: null })),
      { key: 'overhead', amount: overheadCost, counted: overheadCost !== null, includedIn: null, basis: overhead ? `rate ${overhead.rate} × basis (${overhead.method})` : null },
    ];

    const costQuality: 'complete' | 'partial' | 'unavailable' = total === null
      ? 'unavailable'
      : costComplete ? 'complete' : 'partial';

    return {
      meta: { modelVersion: COST_MODEL_VERSION, generatedAt: new Date() },
      distanceKm: round2(distanceKm),
      truck: truck ? { id: truck.id, plate: truck.plate, assumed: truckAssumed } : null,
      components: {
        fuel: { value: fuelCost, includedInRate: profile.rateIncludesFixedCost && fuelCost !== null },
        maintenance: { value: maintenanceCost, includedInRate: profile.rateIncludesFixedCost && maintenanceCost !== null },
        fixed: { value: fixedCost, includedInRate: profile.rateIncludesFixedCost && fixedCost !== null },
        vehicle: { value: vehicleCost, ratePerKm: profile.ratePerKm, rateSource: profile.rateSource },
        tolls: { value: tollCost },
        driver: driver || { value: null, basis: 'unavailable', formula: '', missingFields: ['driverId'] },
      },
      trailer: body?.trailerId ? { id: body.trailerId, cost: trailerCost } : null,
      overhead,
      total,
      costComplete,
      costQuality,
      lines: costLines,
      costPerKm: total !== null && distanceKm > 0 ? round2(total / distanceKm) : null,
      minPrice: costComplete ? total : null,
      recommendedPrice: total !== null ? sellingPriceForMargin(total, targetMargin) : null,
      targetMarginPercent: targetMargin,
      marginAtPrice: total !== null && num(body?.price) > 0 ? marginFromPrice(total, num(body.price)) : null,
      estimatedFields,
      missingFields,
    };
  }

  // =========================================================================
  // Reports list — what Financials can export (all from real data)
  // =========================================================================
  reports(): { key: string; dataset: string }[] {
    return [
      { key: 'overview', dataset: 'finance/overview' },
      { key: 'fleet_costs', dataset: 'finance/fleet-costs' },
      { key: 'estimated_vs_actual', dataset: 'finance/estimated-vs-actual' },
      { key: 'customer_profitability', dataset: 'finance/customers' },
      { key: 'country_profitability', dataset: 'finance/countries' },
      { key: 'reconciliation', dataset: 'finance/reconciliation' },
      { key: 'forecast', dataset: 'finance/forecast' },
    ];
  }
}
