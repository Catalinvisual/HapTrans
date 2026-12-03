// ---------------------------------------------------------------------------
// Fleet cost per kilometre.
//
// One helper, used by every flow that needs the average configured all-in cost
// of the fleet (the public calculator, the authenticated price endpoint and the
// quote pricing path). `null` means no truck has a configured rate — never an
// invented default.
// ---------------------------------------------------------------------------

import { truckCostProfile } from '../finance/cost-model';

type Queryable = { query: (sql: string, params?: any[]) => Promise<any> };

export async function averageFleetCostPerKm(em: Queryable): Promise<number | null> {
  try {
    const rows: any[] = await em.query('SELECT "costPerKm"::float AS cost_per_km FROM trucks');
    const rates = rows
      .map((row) => truckCostProfile({ costPerKm: row.cost_per_km }))
      .filter((profile) => profile.rateSource === 'configured')
      .map((profile) => profile.ratePerKm);
    if (!rates.length) return null;
    return Math.round((rates.reduce((sum, rate) => sum + rate, 0) / rates.length) * 100) / 100;
  } catch {
    return null;
  }
}
