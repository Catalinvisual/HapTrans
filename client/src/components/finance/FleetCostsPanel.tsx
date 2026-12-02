import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Truck, Container, UserRound, Layers, AlertTriangle } from 'lucide-react';
import ReportTable from '../analytics/ReportTable';
import type { ReportColumn } from '../analytics/ReportTable';
import { fmtMoney, fmtNumber } from '../../lib/format';
import { FinanceCard, Metric, PanelState, useFinanceData, type FinancePanelProps } from './shared';
import { COMMON, MISSING_FIELDS, translateMissing, useCompactT } from '../../lib/financeExtraI18n';

type Method = 'per_km' | 'per_trip' | 'per_revenue';

export default function FleetCostsPanel({ from, to }: FinancePanelProps) {
  const { t } = useTranslation();
  const tc = useCompactT(COMMON);
  const tm = useCompactT(MISSING_FIELDS);
  const { data, loading, error } = useFinanceData<any>('/finance/fleet-costs', { from, to });
  const [method, setMethod] = useState<Method>('per_km');

  const fleet = data?.fleet || {};
  const overhead = data?.overhead || {};

  const trucks = useMemo(() => (data?.trucks || []).map((r: any) => ({
    ...r,
    missingLabel: translateMissing(tm, r.missingFields),
    rateLabel: r.costRateSource === 'configured' ? t('fc_rate_configured') : t('fc_rate_default'),
    fixedMonthly: r.fixed?.totalMonthly ?? null,
    variablePerKm: r.variable?.totalPerKm ?? null,
    ownershipLabel: t(
      r.fixed?.ownership === 'leasing' ? 'fc_ownership_leasing'
        : r.fixed?.ownership === 'owned' ? 'fc_ownership_owned' : 'fc_ownership_unknown',
    ),
  })), [data, t]);

  const trailers = useMemo(() => (data?.trailers || []).map((r: any) => ({
    ...r,
    missingLabel: translateMissing(tm, r.missingFields),
  })), [data, tm]);
  const drivers = useMemo(() => (data?.drivers || []).map((r: any) => ({
    ...r,
    missingLabel: translateMissing(tm, r.missingFields),
  })), [data, tm]);

  const allocation = (overhead.byMethod || []).find((m: any) => m.method === method) || { truckAllocations: [] };

  // A long list of missing fields made the table wider than its container and
  // pushed the money columns off-screen. The full list stays in the tooltip.
  const missingCell = (value: any, row: any) => {
    if (!value || value === '—') return <span className="text-text-muted">—</span>;
    return (
      <span
        title={row?.missingLabel || value}
        className="inline-block max-w-[112px] truncate align-bottom text-[11px] font-semibold text-warning"
      >
        {value}
      </span>
    );
  };

  const truckCols: ReportColumn[] = [
    { key: 'plate', label: t('fc_truck') },
    { key: 'km', label: t('fc_km'), align: 'right', type: 'number', hideBelow: 'lg' },
    { key: 'trips', label: t('fc_trips'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
    { key: 'operatingCost', label: t('fc_cost'), align: 'right', type: 'currency' },
    { key: 'costPerKm', label: t('fc_cost_per_km'), align: 'right', type: 'currency', hideBelow: 'lg' },
    { key: 'costPerTrip', label: t('fc_cost_per_trip'), align: 'right', type: 'currency', hideBelow: 'xl' },
    { key: 'costPerDay', label: t('fc_cost_per_day'), align: 'right', type: 'currency', hideBelow: 'xl' },
    { key: 'costPerMonth', label: t('fc_cost_per_month'), align: 'right', type: 'currency', hideBelow: '2xl' },
    { key: 'fixedMonthly', label: t('fc_fixed_monthly'), align: 'right', type: 'currency', hideBelow: '2xl' },
    { key: 'variablePerKm', label: t('fc_variable_per_km'), align: 'right', type: 'currency', hideBelow: 'xl' },
    { key: 'ownershipLabel', label: t('fc_ownership'), hideBelow: '2xl' },
    { key: 'margin', label: t('fc_margin'), align: 'right', type: 'percent', hideBelow: 'lg' },
    { key: 'utilizationPercent', label: t('fc_utilization'), align: 'right', type: 'percent', hideBelow: 'xl' },
    { key: 'missingLabel', label: t('fc_missing_fields'), width: '112px', render: missingCell },
  ];

  const trailerCols: ReportColumn[] = [
    { key: 'plate', label: t('fc_trailer') },
    { key: 'type', label: tc('asset_type') },
    { key: 'km', label: t('fc_km'), align: 'right', type: 'number', hideBelow: 'lg' },
    { key: 'trips', label: t('fc_trips'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
    { key: 'revenuePerKm', label: t('fc_revenue_per_km'), align: 'right', type: 'currency', hideBelow: 'xl' },
    { key: 'totalCostForPeriod', label: t('fc_cost'), align: 'right', type: 'currency' },
    { key: 'costPerKm', label: t('fc_cost_per_km'), align: 'right', type: 'currency', hideBelow: 'lg' },
    { key: 'profit', label: t('fc_profit'), align: 'right', type: 'currency' },
    { key: 'utilizationPercent', label: t('fc_utilization'), align: 'right', type: 'percent', hideBelow: 'xl' },
    { key: 'missingLabel', label: t('fc_missing_fields'), width: '112px', render: missingCell },
  ];

  const driverCols: ReportColumn[] = [
    { key: 'name', label: t('fc_driver') },
    { key: 'km', label: t('fc_km'), align: 'right', type: 'number', hideBelow: 'lg' },
    { key: 'trips', label: t('fc_trips'), align: 'right', type: 'number' },
    { key: 'days', label: t('fc_productive_days'), align: 'right', type: 'number', hideBelow: 'xl' },
    { key: 'driverCost', label: t('fc_cost'), align: 'right', type: 'currency' },
    { key: 'costPerKm', label: t('fc_cost_per_km'), align: 'right', type: 'currency', hideBelow: 'lg' },
    { key: 'costPerDay', label: t('fc_cost_per_day'), align: 'right', type: 'currency' },
    { key: 'costPerHour', label: t('fc_cost_per_hour'), align: 'right', type: 'currency', hideBelow: 'xl' },
    { key: 'profit', label: t('fc_profit'), align: 'right', type: 'currency', hideBelow: 'xl' },
    { key: 'missingLabel', label: t('fc_missing_fields'), width: '112px', render: missingCell },
  ];

  if (loading || error) {
    return <div className="card"><PanelState loading={loading} error={error} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Metric label={t('fc_cost_per_km')} value={fleet.costPerKm === null ? '—' : fmtNumber(fleet.costPerKm)} hint={t('fc_average')} />
        <Metric label={t('fc_truck_costs')} value={fmtMoney(fleet.totalOperatingCost || 0)} />
        <Metric label={t('fc_revenue')} value={fmtMoney(fleet.totalRevenue || 0)} />
        <Metric label={t('fc_km')} value={fmtNumber(fleet.totalKm || 0)} />
        <Metric label={t('fc_profile_incomplete')} value={fmtNumber(fleet.incompleteTrucks || 0)} tone={fleet.incompleteTrucks ? 'error' : 'success'} />
        <Metric label={t('fc_overhead_total')} value={fmtMoney(overhead.total || 0)} />
      </div>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Truck className="h-4 w-4 text-primary" />{t('fc_truck_costs')}</span>}
        subtitle={`${t('fc_cost_basis')}: ${t('fc_cost_per_km')} × ${t('fc_km')} + ${t('fc_cost')} ${t('fc_per_trip')}`}
        accent="bg-gradient-to-r from-primary to-orange-400"
      >
        {trucks.length > 0
          ? <ReportTable dense columns={truckCols} rows={trucks} />
          : <PanelState loading={false} error={null} empty />}
      </FinanceCard>

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
        <FinanceCard
          title={<span className="flex items-center gap-2"><Layers className="h-4 w-4 text-indigo-500" />{t('fc_overhead_allocation')}</span>}
          subtitle={`${t('fc_overhead_total')}: ${fmtMoney(overhead.total || 0)}`}
          accent="bg-gradient-to-r from-indigo-500 to-violet-400"
          actions={
            <div className="flex flex-wrap gap-1">
              {(['per_km', 'per_trip', 'per_revenue'] as Method[]).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    method === m ? 'bg-primary text-white' : 'bg-surface border border-border text-text-secondary hover:text-text'
                  }`}
                >
                  {t(m === 'per_km' ? 'fc_overhead_by_km' : m === 'per_trip' ? 'fc_overhead_by_trip' : 'fc_overhead_by_revenue')}
                </button>
              ))}
            </div>
          }
        >
          {(allocation.truckAllocations || []).length > 0
            ? <ReportTable
              dense
              maxHeight={320}
              columns={[
                { key: 'plate', label: t('fc_truck') },
                { key: 'amount', label: t('fc_overhead_allocated'), align: 'right', type: 'currency' },
              ]}
              rows={allocation.truckAllocations || []}
            />
            : <PanelState loading={false} error={null} empty />}
        </FinanceCard>

        <FinanceCard
          title={<span className="flex items-center gap-2"><UserRound className="h-4 w-4 text-emerald-500" />{t('fc_driver_costs')}</span>}
          accent="bg-gradient-to-r from-emerald-500 to-teal-400"
        >
          {drivers.length > 0
            ? <ReportTable dense maxHeight={320} columns={driverCols} rows={drivers} />
            : <PanelState loading={false} error={null} empty />}
        </FinanceCard>
      </div>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Container className="h-4 w-4 text-cyan-500" />{t('fc_trailer_costs')}</span>}
        accent="bg-gradient-to-r from-cyan-500 to-sky-400"
      >
        <div className="flex items-start gap-2 border-b border-border/60 bg-warning/10 px-4 py-2.5 text-[11px] font-semibold text-text-secondary">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          {t('fc_trailer_cost_unavailable')}
        </div>
        {trailers.length > 0
          ? <ReportTable dense columns={trailerCols} rows={trailers} />
          : <PanelState loading={false} error={null} empty />}
      </FinanceCard>

      <p className="text-[11px] font-medium text-text-muted">
        {t('fc_model')}: {data?.meta?.modelVersion} · {t('fc_estimate_note')}
      </p>
    </div>
  );
}
