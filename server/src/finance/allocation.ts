// ---------------------------------------------------------------------------
// Multi-order cost allocation (pure, deterministic, no I/O)
//
// One trip can carry several orders. A shared cost must be split by a
// configurable, documented basis — never allocated twice, never silently
// dropped. The result always states:
//   · the original amount,
//   · the allocated amount per order,
//   · the basis used and its total,
//   · which orders lacked the basis value (so the UI can flag them),
//   · the unallocated remainder.
// ---------------------------------------------------------------------------

import { num, round2 } from '../analytics/analytics.utils';

export type AllocationBasis =
  | 'km'
  | 'weight'
  | 'pallets'
  | 'volume'
  | 'ldm'
  | 'time'
  | 'revenue'
  | 'manual';

export const ALLOCATION_BASES: AllocationBasis[] = [
  'km', 'weight', 'pallets', 'volume', 'ldm', 'time', 'revenue', 'manual',
];

export const ALLOCATION_LABEL_KEYS: Record<AllocationBasis, string> = {
  km: 'fc_basis_km',
  weight: 'fc_basis_weight',
  pallets: 'fc_basis_pallets',
  volume: 'fc_basis_volume',
  ldm: 'fc_basis_ldm',
  time: 'fc_basis_time',
  revenue: 'fc_basis_revenue',
  manual: 'fc_basis_manual',
};

export interface AllocationItem {
  id: string;
  km?: number | string | null;
  weight?: number | string | null;
  pallets?: number | string | null;
  volume?: number | string | null;
  ldm?: number | string | null;
  hours?: number | string | null;
  revenue?: number | string | null;
  manualShare?: number | string | null;
}

export interface AllocationLine {
  id: string;
  basisValue: number | null;
  /** Fraction of the total (0..1), rounded to 4 decimals. */
  share: number;
  amount: number;
}

export interface AllocationResult {
  basis: AllocationBasis;
  total: number;
  basisTotal: number;
  allocations: AllocationLine[];
  allocated: number;
  unallocated: number;
  /** Items that carry no usable value for the chosen basis. */
  missing: string[];
  complete: boolean;
}

function basisValue(item: AllocationItem, basis: AllocationBasis): number | null {
  const raw =
    basis === 'km' ? item.km
      : basis === 'weight' ? item.weight
        : basis === 'pallets' ? item.pallets
          : basis === 'volume' ? item.volume
            : basis === 'ldm' ? item.ldm
              : basis === 'time' ? item.hours
                : basis === 'revenue' ? item.revenue
                  : item.manualShare;
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

/**
 * Splits `total` across `items` using `basis`.
 *
 * Guarantees: Σ amounts === total (rounding remainder is placed on the largest
 * line), no line receives a negative amount, and items without a basis value
 * receive 0 and are listed in `missing`. When no item has a value the whole
 * amount is returned as `unallocated` — never spread evenly by guesswork.
 */
export function allocateAmount(
  total: number,
  items: AllocationItem[],
  basis: AllocationBasis,
): AllocationResult {
  const amount = round2(num(total));
  const values = (items || []).map(item => ({ id: item.id, value: basisValue(item, basis) }));
  const missing = values.filter(v => v.value === null).map(v => v.id);
  const basisTotal = round2(values.reduce((sum, v) => sum + (v.value ?? 0), 0));

  const zero = (): AllocationLine[] =>
    values.map(v => ({ id: v.id, basisValue: v.value, share: 0, amount: 0 }));

  if (!items || items.length === 0) {
    return { basis, total: amount, basisTotal: 0, allocations: [], allocated: 0, unallocated: amount, missing: [], complete: false };
  }
  if (!(amount > 0)) {
    return { basis, total: 0, basisTotal, allocations: zero(), allocated: 0, unallocated: 0, missing, complete: missing.length === 0 };
  }
  if (!(basisTotal > 0)) {
    return { basis, total: amount, basisTotal: 0, allocations: zero(), allocated: 0, unallocated: amount, missing, complete: false };
  }

  const allocations: AllocationLine[] = values.map(v => {
    if (v.value === null) return { id: v.id, basisValue: null, share: 0, amount: 0 };
    const share = v.value / basisTotal;
    return {
      id: v.id,
      basisValue: v.value,
      share: Math.round(share * 10000) / 10000,
      amount: round2(amount * share),
    };
  });

  const drift = round2(amount - round2(allocations.reduce((s, a) => s + a.amount, 0)));
  if (drift !== 0) {
    let largest = 0;
    for (let i = 1; i < allocations.length; i++) {
      if (allocations[i].amount > allocations[largest].amount) largest = i;
    }
    allocations[largest].amount = round2(allocations[largest].amount + drift);
  }

  const allocated = round2(allocations.reduce((s, a) => s + a.amount, 0));
  return {
    basis,
    total: amount,
    basisTotal,
    allocations,
    allocated,
    unallocated: round2(amount - allocated),
    missing,
    complete: missing.length === 0,
  };
}
