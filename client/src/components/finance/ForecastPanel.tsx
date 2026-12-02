import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { TrendingUp, Target, Rocket, Play, LoaderCircle } from 'lucide-react';
import api from '../../lib/api';
import ReportTable from '../analytics/ReportTable';
import { fmtMoney, fmtNumber } from '../../lib/format';
import { FinanceCard, Metric, PanelState, useFinanceData, type FinancePanelProps } from './shared';
import { COMMON, MISSING_FIELDS, translateMissing, useCompactT } from '../../lib/financeExtraI18n';

export default function ForecastPanel({ from, to }: FinancePanelProps) {
  const { t } = useTranslation();
  const tc = useCompactT(COMMON);
  const tm = useCompactT(MISSING_FIELDS);
  const forecast = useFinanceData<any>('/finance/forecast', { from, to });
  const [beRunAt, setBeRunAt] = useState<Date | null>(null);
  const [exRunAt, setExRunAt] = useState<Date | null>(null);

  const [margin, setMargin] = useState(20);
  const [breakEven, setBreakEven] = useState<any>(null);
  const [beLoading, setBeLoading] = useState(false);
  const [beError, setBeError] = useState(false);

  const [assumptions, setAssumptions] = useState<any>({
    revenuePerTruckMonth: '', kmPerTruckMonth: '', variableCostPerKm: '',
    monthlyDriverCost: '', monthlyFinancePerTruck: '', purchasePricePerTruck: '',
  });
  const [expansion, setExpansion] = useState<any>(null);
  const [exLoading, setExLoading] = useState(false);
  const [exError, setExError] = useState(false);

  // Fill the expansion assumptions from the live fleet once, never overwriting
  // a value the user already typed.
  useEffect(() => {
    const defaults = expansion?.defaults;
    if (!defaults) return;
    setAssumptions((prev: any) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(defaults)) {
        if ((next[k] === '' || next[k] === null || next[k] === undefined) && v !== null) next[k] = String(v);
      }
      return next;
    });
  }, [expansion]);

  const runBreakEven = () => {
    setBeLoading(true);
    setBeError(false);
    api.post('/finance/break-even', { targetMarginPercent: Number(margin) })
      .then(res => { setBreakEven(res.data); setBeRunAt(new Date()); })
      .catch(() => setBeError(true))
      .finally(() => setBeLoading(false));
  };

  const runExpansion = () => {
    setExLoading(true);
    setExError(false);
    const body: any = {};
    for (const [k, v] of Object.entries(assumptions)) {
      body[k] = v === '' ? null : Number(v);
    }
    api.post('/finance/expansion', body)
      .then(res => {
        setExpansion(res.data);
        setExRunAt(new Date());
        toast.success(`${tc('scenarios_ready')}: ${(res.data?.scenarios || []).length}`);
      })
      .catch(() => setExError(true))
      .finally(() => setExLoading(false));
  };

  // Make sure defaults exist on first paint so the fleet averages can be shown.
  useEffect(() => {
    if (expansion) return;
    api.post('/finance/expansion', {})
      .then(res => setExpansion(res.data))
      .catch(() => setExError(true));
  }, [expansion]);

  const buckets = forecast.data?.buckets || [];
  const assumptionsUsed = forecast.data?.assumptions || [];

  const be = breakEven?.result;
  const beRows = useMemo(() => be ? [
    { key: t('fc_monthly_cost'), value: fmtMoney(be.monthlyCost) },
    { key: t('fc_contribution_per_km'), value: be.contributionPerKm === null ? '—' : fmtMoney(be.contributionPerKm) },
    { key: t('fc_break_even_km'), value: be.breakEvenKm === null ? '—' : fmtNumber(be.breakEvenKm) },
    { key: t('fc_break_even_trips'), value: be.breakEvenTrips === null ? '—' : fmtNumber(be.breakEvenTrips) },
    { key: t('fc_break_even_revenue'), value: be.breakEvenRevenue === null ? '—' : fmtMoney(be.breakEvenRevenue) },
    { key: t('fc_min_price_trip'), value: be.minPricePerTrip === null ? '—' : fmtMoney(be.minPricePerTrip) },
    { key: t('fc_recommended_price'), value: breakEven?.scenario?.recommendedPricePerTrip == null ? '—' : fmtMoney(breakEven.scenario.recommendedPricePerTrip) },
  ] : [], [be, breakEven, t]);

  const scenarioRows = (expansion?.scenarios || []).map((s: any) => ({
    trucks: s.result.trucks,
    drivers: s.result.drivers,
    monthlyRevenue: s.result.monthlyRevenue,
    monthlyCost: s.result.monthlyCost,
    monthlyProfit: s.result.monthlyProfit,
    margin: s.result.margin,
    initialCapital: s.result.initialCapital,
    paybackMonths: s.result.paybackMonths,
    missing: translateMissing(tm, s.result.missingFields),
  }));

  const field = (key: string, label: string) => (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-black uppercase tracking-wider text-text-secondary">{label}</span>
      <input
        type="number"
        value={assumptions[key]}
        onChange={e => setAssumptions((p: any) => ({ ...p, [key]: e.target.value }))}
        className="h-9 rounded-lg border border-border bg-card px-2 text-sm font-semibold text-text outline-none focus:border-primary"
      />
    </label>
  );

  return (
    <div className="space-y-6">
      <FinanceCard
        title={<span className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-cyan-500" />{t('fc_forecast_title')}</span>}
        subtitle={t('fc_forecast_hint')}
        accent="bg-gradient-to-r from-cyan-500 to-sky-400"
      >
        <PanelState loading={forecast.loading} error={forecast.error} />
        {buckets.length > 0 && (
          <>
            <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
              {buckets.map((b: any) => (
                <div key={b.key} className="rounded-xl border border-border bg-surface/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-text-secondary">
                      {t(b.key === 'd30' ? 'fc_d30' : b.key === 'd60' ? 'fc_d60' : 'fc_d90')}
                    </span>
                    <span className={`text-xs font-black ${b.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-error'}`}>
                      {fmtMoney(b.net)}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-[11px] font-semibold text-text-secondary">
                    <div className="flex justify-between"><span>{t('fc_incoming')}</span><span className="text-text">{fmtMoney(b.incoming)}</span></div>
                    <div className="flex justify-between"><span>{t('fc_outgoing')}</span><span className="text-text">{fmtMoney(b.outgoing)}</span></div>
                    <div className="flex justify-between"><span>{t('fc_cumulative')}</span><span className="text-text">{fmtMoney(b.cumulative)}</span></div>
                    {b.overdueIncluded > 0 && (
                      <div className="flex justify-between"><span>{t('fc_overdue_included')}</span><span className="text-error">{fmtMoney(b.overdueIncluded)}</span></div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {assumptionsUsed.length > 0 && (
              <div className="border-t border-border/60 px-4 py-3">
                <p className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">{t('fc_assumptions')}</p>
                <div className="grid gap-x-8 gap-y-1 md:grid-cols-2">
                  {assumptionsUsed.map((a: any) => (
                    <div key={a.key} className="flex items-baseline justify-between gap-4 border-b border-border/40 py-1 text-[11px] font-medium text-text-secondary">
                      <span className="min-w-0">{tm(a.key)}</span>
                      <span className="shrink-0 text-right text-text">
                        {typeof a.value === 'number'
                          ? (a.key === 'period_trips' ? fmtNumber(a.value) : fmtMoney(a.value))
                          : (a.value === null || a.value === undefined ? '—' : tm(String(a.value)))}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] font-semibold text-text-muted">{t('fc_estimate_note')}</p>
              </div>
            )}
          </>
        )}
      </FinanceCard>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Target className="h-4 w-4 text-primary" />{t('fc_break_even')}</span>}
        subtitle={t('fc_break_even_hint')}
        accent="bg-gradient-to-r from-primary to-orange-400"
        actions={
          <div className="flex items-end gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-text-secondary">{t('fc_target_margin')}</span>
              <input
                type="number"
                value={margin}
                onChange={e => setMargin(Number(e.target.value))}
                className="h-8 w-20 rounded-lg border border-border bg-card px-2 text-xs font-semibold text-text outline-none focus:border-primary"
              />
            </label>
            <button
              type="button"
              onClick={runBreakEven}
              disabled={beLoading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-bold text-white disabled:opacity-60"
            >
              {beLoading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {tc('calculate')}
            </button>
          </div>
        }
      >
        {beError && <p className="px-4 py-3 text-xs font-semibold text-error">{t('fc_error')}</p>}
        {!be && !beError && <p className="px-4 py-4 text-xs font-medium text-text-secondary">{t('fc_no_data_hint')}</p>}
        {be && (
          <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
            {beRows.map(r => <Metric key={r.key} label={r.key} value={r.value} />)}
          </div>
        )}
        {be?.missingFields?.length > 0 && (
          <p className="px-4 pb-3 text-[11px] font-semibold text-warning">
            {t('fc_missing_fields')}: {translateMissing(tm, be.missingFields)}
          </p>
        )}
        {beRunAt && (
          <p className="border-t border-border/60 px-4 py-2 text-[10px] font-semibold text-text-muted">
            {tc('last_run')}: {beRunAt.toLocaleTimeString()}
          </p>
        )}
      </FinanceCard>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Rocket className="h-4 w-4 text-emerald-500" />{t('fc_expansion')}</span>}
        subtitle={t('fc_expansion_hint')}
        accent="bg-gradient-to-r from-emerald-500 to-teal-400"
        actions={
          <button
            type="button"
            onClick={runExpansion}
            disabled={exLoading}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white disabled:opacity-60"
          >
            {exLoading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {t('fc_run')}
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3 border-b border-border/60 p-4 md:grid-cols-3 xl:grid-cols-6">
          {field('revenuePerTruckMonth', t('fc_revenue_per_truck_month'))}
          {field('kmPerTruckMonth', t('fc_km_per_truck_month'))}
          {field('variableCostPerKm', t('fc_variable_cost_per_km'))}
          {field('monthlyDriverCost', t('fc_monthly_driver_cost'))}
          {field('monthlyFinancePerTruck', t('fc_monthly_finance_per_truck'))}
          {field('purchasePricePerTruck', t('fc_purchase_price'))}
        </div>
        {expansion?.defaults && (
          <p className="border-b border-border/60 px-4 py-2 text-[10px] font-semibold text-text-muted">
            {t('fc_defaults')}: {t('fc_revenue_per_truck_month')} {expansion.defaults.revenuePerTruckMonth == null ? '—' : fmtMoney(expansion.defaults.revenuePerTruckMonth)} · {t('fc_km_per_truck_month')} {fmtNumber(expansion.defaults.kmPerTruckMonth || 0)}
            {exRunAt && <span className="ml-2">· {tc('last_run')}: {exRunAt.toLocaleTimeString()}</span>}
          </p>
        )}
        {exError && <p className="px-4 py-3 text-xs font-semibold text-error">{t('fc_error')}</p>}
        {scenarioRows.length > 0 && (
          <ReportTable
            dense
            maxHeight={360}
            columns={[
              { key: 'trucks', label: t('fc_scenario_trucks'), align: 'right', type: 'number' },
              { key: 'drivers', label: t('fc_driver'), align: 'right', type: 'number' },
              { key: 'monthlyRevenue', label: t('fc_monthly_revenue'), align: 'right', type: 'currency' },
              { key: 'monthlyCost', label: t('fc_monthly_cost'), align: 'right', type: 'currency' },
              { key: 'monthlyProfit', label: t('fc_monthly_profit'), align: 'right', type: 'currency' },
              { key: 'margin', label: t('fc_margin'), align: 'right', type: 'percent' },
              { key: 'initialCapital', label: t('fc_initial_capital'), align: 'right', type: 'currency' },
              { key: 'paybackMonths', label: t('fc_payback_months'), align: 'right', type: 'number' },
              { key: 'missing', label: t('fc_missing_fields') },
            ]}
            rows={scenarioRows}
          />
        )}
        <p className="px-4 py-2 text-[10px] font-semibold text-text-muted">{t('fc_estimate_note')}</p>
      </FinanceCard>
    </div>
  );
}
