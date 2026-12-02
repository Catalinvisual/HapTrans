import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';
import {
  Wallet, PiggyBank, LoaderCircle, AlertTriangle, ArrowUpRight, FileText, Landmark, Banknote, CalendarClock, Receipt, FileSpreadsheet,
  LayoutDashboard, Truck, ChartPie, ShieldCheck, TrendingUp, BadgeEuro, X
} from 'lucide-react';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { fmtMoney, fmtNumber, fmtPercent } from '../lib/format';
import AnalyticsToolbar, { computeRange } from '../components/analytics/AnalyticsToolbar';
import type { Granularity } from '../components/analytics/AnalyticsToolbar';
import KpiCard from '../components/analytics/KpiCard';
import ReportTable from '../components/analytics/ReportTable';
import type { ReportColumn } from '../components/analytics/ReportTable';
import EmptyState from '../components/analytics/EmptyState';
import ReportsPanel from '../components/analytics/ReportsPanel';
import FleetCostsPanel from '../components/finance/FleetCostsPanel';
import ProfitabilityPanel from '../components/finance/ProfitabilityPanel';
import PayablesPanel from '../components/finance/PayablesPanel';
import ReconciliationPanel from '../components/finance/ReconciliationPanel';
import ForecastPanel from '../components/finance/ForecastPanel';
import GovernancePanel from '../components/finance/GovernancePanel';
import DriverCostPanel from '../components/finance/DriverCostPanel';
import RatesPanel from '../components/finance/RatesPanel';
import { COMMON, COST_CATEGORIES, RATES, useCompactT } from '../lib/financeExtraI18n';

const BUCKET_LABELS: Record<string, string> = {
  current: 'agingBucketcurrent',
  '1-30': 'agingBucket1-30',
  '31-60': 'agingBucket31-60',
  '61-90': 'agingBucket61-90',
  '90+': 'agingBucket90+',
};

const CAT_COLORS: Record<string, string> = {
  fuel: '#EF4444',
  toll: '#F59E0B',
  maintenance: '#3B82F6',
  driver: '#7C3AED',
  salary: '#8B5CF6',
  accounting: '#14B8A6',
  admin: '#6366F1',
  depreciation: '#EC4899',
  insurance: '#06B6D4',
  carrier: '#F97316',
  other: '#94A3B8',
};

// Every category keeps its own colour, so a driver cost never shares the grey
// "other" slice and the pie stays readable with more than eight categories.
const FALLBACK_CAT_COLORS = ['#0EA5E9', '#84CC16', '#F43F5E', '#A855F7', '#22D3EE', '#FB923C', '#4ADE80', '#E879F9'];

function costColor(cat: string): string {
  const key = String(cat || '').toLowerCase();
  if (CAT_COLORS[key]) return CAT_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) % 9973;
  return FALLBACK_CAT_COLORS[hash % FALLBACK_CAT_COLORS.length];
}

export default function FinancialPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<any>(null);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [tab, setTab] = useState<'overview' | 'costs' | 'payables' | 'profitability' | 'reconciliation' | 'forecast' | 'governance' | 'driver' | 'rates'>('overview');
  const tc = useCompactT(COMMON);
  const tr2 = useCompactT(RATES);
  const tcat = useCompactT(COST_CATEGORIES);

  // Drill-down: the documents behind one aggregate of the overview charts.
  const [drill, setDrill] = useState<{ kind: 'orders' | 'expenses'; title: string; from: string; to: string; category?: string } | null>(null);
  const [drillRows, setDrillRows] = useState<any[]>([]);
  const [drillLoading, setDrillLoading] = useState(false);

  const now = new Date();
  const [rangeType, setRangeType] = useState('last_12_months');
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [customFrom, setCustomFrom] = useState(now.toISOString().slice(0, 10));
  const [customTo, setCustomTo] = useState(now.toISOString().slice(0, 10));

  const load = (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    const r = computeRange(rangeType, customFrom, customTo);
    const params = new URLSearchParams({ from: r.from, to: r.to, granularity });
    api.get(`/analytics/financial?${params.toString()}`)
      .then(res => setData(res.data))
      .catch(() => toast.error(t('an_fin_load_error')))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  };

  useEffect(() => { load(); }, [rangeType, customFrom, customTo, granularity]);

  useEffect(() => {
    if (!drill) return;
    let alive = true;
    setDrillLoading(true);
    setDrillRows([]);
    const request = drill.kind === 'orders'
      ? api.get(`/finance/order-profitability?from=${drill.from}&to=${drill.to}&method=revenue`)
        .then(r => r.data?.rows || [])
      : api.get('/expenses').then(r => (Array.isArray(r.data) ? r.data : []).filter((e: any) => {
        const day = String(e.date || '').slice(0, 10);
        if (day < drill.from || day > drill.to) return false;
        return !drill.category || String(e.category || '').toLowerCase() === drill.category.toLowerCase();
      }));
    request
      .then((rows: any[]) => { if (alive) setDrillRows(rows); })
      .catch(() => { if (alive) setDrillRows([]); })
      .finally(() => { if (alive) setDrillLoading(false); });
    return () => { alive = false; };
  }, [drill]);

  // One company-level payload (`/analytics/financial`) feeds the overview and
  // the profitability tab. The dedicated /finance endpoints are used only for
  // the deep sheets that payload does not contain (cost sheets, reconciliation,
  // forecast, break-even).
  const activeRange = computeRange(rangeType, customFrom, customTo);

  const k = data?.kpis || {};
  const tr = data?.trends || {};
  const series = data?.series || [];
  const costBreakdown = data?.costBreakdown || [];
  const recv = data?.receivables || {};
  const pay = data?.payables || {};
  const cash = data?.cashflow || {};
  const prof = data?.profitability || {};

  const customerCols: ReportColumn[] = [
    { key: 'name', label: t('an_customer') },
    { key: 'orders', label: t('an_orders'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('an_revenue'), align: 'right', type: 'currency' },
    { key: 'profit', label: t('an_profit'), align: 'right', type: 'currency' },
    { key: 'margin', label: t('an_margin'), align: 'right', type: 'percent' },
    { key: 'otif', label: t('an_otif'), align: 'right', type: 'percent' },
  ];
  const routeCols: ReportColumn[] = [
    { key: 'route', label: t('an_route') },
    { key: 'trips', label: t('an_trips'), align: 'right', type: 'number' },
    { key: 'km', label: t('an_km'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('an_revenue'), align: 'right', type: 'currency' },
    { key: 'profit', label: t('an_profit'), align: 'right', type: 'currency' },
    { key: 'margin', label: t('an_margin'), align: 'right', type: 'percent' },
  ];
  const vehicleCols: ReportColumn[] = [
    { key: 'name', label: t('an_vehicle') },
    { key: 'trips', label: t('an_trips'), align: 'right', type: 'number' },
    { key: 'km', label: t('an_km'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('an_revenue'), align: 'right', type: 'currency' },
    { key: 'profit', label: t('an_profit'), align: 'right', type: 'currency' },
    { key: 'margin', label: t('an_margin'), align: 'right', type: 'percent' },
  ];
  const carrierCols: ReportColumn[] = [
    { key: 'name', label: t('an_carrier') },
    { key: 'trips', label: t('an_trips'), align: 'right', type: 'number' },
    { key: 'carrierCost', label: t('an_carrier_cost'), align: 'right', type: 'currency' },
    { key: 'revenue', label: t('an_revenue'), align: 'right', type: 'currency' },
    { key: 'marginImpact', label: t('an_margin'), align: 'right', type: 'percent' },
  ];
  const driverCols: ReportColumn[] = [
    { key: 'name', label: t('an_driver') },
    { key: 'trips', label: t('an_trips'), align: 'right', type: 'number' },
    { key: 'km', label: t('an_km'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('an_revenue'), align: 'right', type: 'currency' },
    { key: 'profit', label: t('an_profit'), align: 'right', type: 'currency' },
    { key: 'margin', label: t('an_margin'), align: 'right', type: 'percent' },
  ];
  const invoiceCols: ReportColumn[] = [
    { key: 'invoiceNumber', label: t('an_invoice') },
    { key: 'client', label: t('an_customer') },
    { key: 'dueDate', label: t('an_due_date'), type: 'date' },
    { key: 'outstanding', label: t('an_outstanding'), align: 'right', type: 'currency' },
    { key: 'daysOverdue', label: t('an_days_overdue'), align: 'right', type: 'number' },
  ];

  // useMemo must be declared before any conditional returns (Rules of Hooks)
  const cashflowSummary = useMemo(() => [
    { label: t('an_cash_opening'), value: cash.openingBalance ?? 0 },
    { label: t('an_cash_received'), value: cash.actualIncoming ?? 0 },
    { label: t('an_cash_paid'), value: cash.actualOutgoing ?? 0 },
    { label: t('an_cash_expected_in'), value: cash.expectedIncoming ?? 0 },
    { label: t('an_cash_expected_out'), value: cash.expectedOutgoing ?? 0 },
    { label: t('an_cash_closing'), value: cash.projectedBalance ?? 0 },
  ], [cash, t]);

  const maxBucket = Math.max(...(recv.buckets || []).map((b: any) => b.amount || 0), 1);

  /** Turns a series bucket key (YYYY-MM or YYYY-MM-DD) into a drill range. */
  const rangeForBucket = (key: string) => {
    if (/^\d{4}-\d{2}$/.test(key)) {
      const [y, m] = key.split('-').map(Number);
      return { from: `${key}-01`, to: new Date(y, m, 0).toISOString().slice(0, 10) };
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return { from: key, to: key };
    return null;
  };

  const openMonthDrill = (entry: any) => {
    const row = entry?.payload || entry;
    if (!row || typeof row.key !== 'string') return;
    const range = rangeForBucket(row.key);
    if (!range) return;
    const monthLabel = new Date(`${row.key.slice(0, 7)}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    setDrill({ kind: 'orders', title: `${t('an_revenue')} · ${monthLabel}`, ...range });
  };

  const openCategoryDrill = (entry: any) => {
    const row = entry?.payload || entry;
    if (!row?.category) return;
    const label = tcat(String(row.category).toLowerCase());
    setDrill({ kind: 'expenses', title: `${t('an_cost_breakdown')} · ${label}`, ...activeRange, category: String(row.category) });
  };

  if (loading && !data) return (
    <div className="flex items-center justify-center h-screen -mt-20">
      <div className="flex flex-col items-center gap-4">
        <LoaderCircle className="w-10 h-10 text-primary animate-spin" />
        <span className="text-sm font-medium text-text-secondary animate-pulse">{t('loading')}</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card shadow-card">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-primary/70" />
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-500/[0.08] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-primary/[0.06] blur-3xl" />

        <div className="relative p-5 md:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25">
                <Landmark className="h-6 w-6" />
                <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-card bg-success" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="bg-gradient-to-r from-emerald-500 to-teal-600 bg-clip-text text-2xl font-black tracking-tight text-transparent md:text-[28px]">
                    {t('financial')}
                  </h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                    <span className={`h-1.5 w-1.5 rounded-full bg-emerald-500 ${refreshing ? 'animate-pulse' : ''}`} />
                    {t('dbd_live')}
                  </span>
                </div>
                <p className="mt-1.5 max-w-2xl text-sm font-medium text-text-secondary">
                  {t('fin_subtitle')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setReportsOpen(true)}
              className="group inline-flex h-11 w-full shrink-0 items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-primary to-orange-500 px-4 text-sm font-bold text-white shadow-lg shadow-primary/25 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/30 active:translate-y-0 sm:w-auto"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15">
                <FileSpreadsheet className="h-4 w-4" />
              </span>
              {t('rp_export_label')}
              <ArrowUpRight className="h-4 w-4 text-white/75 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </button>
          </div>

          <div className="mt-5 border-t border-border/60 pt-4">
            <AnalyticsToolbar
              variant="embedded"
              rangeType={rangeType} onRangeType={setRangeType}
              customFrom={customFrom} customTo={customTo}
              onCustomFrom={setCustomFrom} onCustomTo={setCustomTo}
              granularity={granularity} onGranularity={setGranularity}
              onRefresh={() => load(true)} refreshing={refreshing}
            />
          </div>
        </div>
      </section>

      <ReportsPanel open={reportsOpen} onClose={() => setReportsOpen(false)} />

      <div className="flex flex-wrap gap-2">
        {([
          ['overview', LayoutDashboard, 'fc_tab_overview'],
          ['costs', Truck, 'fc_tab_costs'],
          ['payables', Receipt, 'fc_ap_title'],
          ['profitability', ChartPie, 'fc_tab_profitability'],
          ['reconciliation', ShieldCheck, 'fc_tab_reconciliation'],
          ['forecast', TrendingUp, 'fc_tab_forecast'],
          ['driver', Banknote, 'fc_tab_driver_cost'],
          ['governance', Landmark, 'fc_tab_governance'],
          ['rates', BadgeEuro, 'tab_rates'],
        ] as const).map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-[12px] font-bold transition-colors ${
              tab === key ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-card text-text-secondary hover:text-text'
            }`}
          >
            <Icon className="h-4 w-4" />
            {key === 'rates' ? tr2('tab_rates') : t(label)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
      {data?.kpis && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard icon={PiggyBank} label={t('fc_gross_contribution')} value={fmtMoney(k.grossContribution || 0)} accent="bg-blue-500 text-blue-500" />
          <KpiCard icon={Wallet} label={t('fc_operating_profit')} value={fmtMoney(k.operatingProfit || 0)} accent="bg-emerald-500 text-emerald-500" />
          <KpiCard icon={FileText} label={t('fc_ar')} value={fmtMoney(k.accountsReceivable || 0)} sub={`${t('fc_overdue')}: ${fmtMoney(k.overdueReceivables || 0)}`} accent="bg-amber-500 text-amber-500" />
          <KpiCard icon={Receipt} label={t('fc_ap')} value={k.accountsPayable === null || k.accountsPayable === undefined ? '—' : fmtMoney(k.accountsPayable)} accent="bg-purple-500 text-purple-500" />
        </div>
      )}

      {data?.unavailable?.length > 0 && (
        <div className="card !p-4">
          <p className="text-[10px] font-black uppercase tracking-wider text-text-secondary">{t('fc_unavailable_reason')}</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-text-secondary">
            {data.unavailable.map((u: any) => (
              <span key={u.key}>
                <span className="text-text">
                  {t(u.key === 'netProfit' ? 'fc_net_profit' : u.key === 'cashBalance' ? 'fc_cash_balance' : u.key === 'overduePayables' ? 'fc_ap' : 'fc_ebitda')}
                </span>: {t('fc_reason_' + u.reason)}
              </span>
            ))}
            {(data.unavailable.some((u: any) => u.key === 'netProfit' || u.key === 'cashBalance')) && (
              <button
                type="button"
                onClick={() => setTab('governance')}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/15"
              >
                {tc('configure_governance')}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-4">
        <KpiCard icon={Wallet} label={t('an_revenue')} value={fmtMoney(k.revenue || 0)} trend={tr.revenue} accent="bg-emerald-500 text-emerald-500" />
        <KpiCard icon={Banknote} label={t('an_transport_cost')} value={fmtMoney(k.transportCost || 0)} trend={tr.transportCost} invert accent="bg-error text-error" />
        <KpiCard icon={PiggyBank} label={t('fc_gross_contribution')} value={fmtMoney(k.grossContribution || 0)} trend={tr.grossProfit} accent="bg-blue-500 text-blue-500" />
        <KpiCard icon={Receipt} label={t('fc_operating_profit')} value={fmtMoney(k.operatingProfit || 0)} accent="bg-indigo-500 text-indigo-500" />
        <KpiCard icon={Landmark} label={t('an_op_expenses')} value={fmtMoney(k.operatingExpenses || 0)} trend={tr.operatingExpenses} invert accent="bg-warning text-warning" />
        <KpiCard icon={Wallet} label={t('an_total_cost')} value={fmtMoney(k.totalCost || 0)} trend={tr.totalCost} invert accent="bg-purple-500 text-purple-500" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card !p-5 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-blue-500" />
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-emerald-500" /> {t('fin_metric')}
            </h3>
            <span className="text-[10px] font-semibold text-text-muted">{tc('drill_hint')}</span>
          </div>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6B7280' }} dy={10} />
                <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => fmtNumber(v)} />
                <RechartsTooltip
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)', fontSize: 13 }}
                  labelStyle={{ fontWeight: 'bold', color: '#111827', marginBottom: '8px' }}
                  formatter={(value: any, name: string) => [fmtMoney(value), name]}
                />
                <Bar yAxisId="left" name={t('an_revenue')} dataKey="revenue" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={40} cursor="pointer" onClick={openMonthDrill} />
                <Bar yAxisId="left" name={t('an_transport_cost')} dataKey="cost" fill="#EF4444" radius={[4, 4, 0, 0]} maxBarSize={40} opacity={0.8} cursor="pointer" onClick={openMonthDrill} />
                <Line yAxisId="left" type="monotone" name={t('an_gross_profit')} dataKey="profit" stroke="#3B82F6" strokeWidth={4} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6, className: 'cursor-pointer' }} onClick={openMonthDrill} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card !p-5 relative overflow-hidden flex flex-col">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-orange-400 to-error" />
          <h3 className="text-sm font-bold text-text mb-3">{t('an_cost_breakdown')}</h3>
          <div className="mb-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-2 py-1.5">
              <p className="text-[9px] font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400">{t('an_revenue')}</p>
              <p className="mt-0.5 text-[13px] font-black text-emerald-600 dark:text-emerald-400">{fmtMoney(k.revenue || 0)}</p>
            </div>
            <div className="rounded-xl border border-border bg-surface/50 px-2 py-1.5">
              <p className="text-[9px] font-black uppercase tracking-wide text-text-secondary">{t('an_total_cost')}</p>
              <p className="mt-0.5 text-[13px] font-black text-text">{fmtMoney(k.totalCost || 0)}</p>
            </div>
            <div className={`rounded-xl border px-2 py-1.5 ${
              Number(k.grossContribution || 0) >= 0
                ? 'border-emerald-500/25 bg-emerald-500/[0.07]'
                : 'border-error/30 bg-error/[0.07]'
            }`}>
              <p className={`text-[9px] font-black uppercase tracking-wide ${
                Number(k.grossContribution || 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-error'
              }`}>{t('fc_gross_contribution')}</p>
              <p className={`mt-0.5 text-[13px] font-black ${
                Number(k.grossContribution || 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-error'
              }`}>{fmtMoney(k.grossContribution || 0)}</p>
              <p className="text-[9px] font-bold text-text-secondary">{fmtPercent(k.grossMargin || 0)}</p>
            </div>
          </div>
          {costBreakdown.length > 0 ? (
            <>
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={costBreakdown} dataKey="amount" nameKey="category" cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={4} cursor="pointer" onClick={openCategoryDrill}>
                      {costBreakdown.map((e: any) => <Cell key={e.category} fill={costColor(e.category)} />)}
                    </Pie>
                    <RechartsTooltip
                      formatter={(value: any) => fmtMoney(value)}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full mt-3 space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                {costBreakdown.map((e: any) => (
                  <div
                    key={e.category}
                    onClick={() => openCategoryDrill(e)}
                    className="flex cursor-pointer items-center justify-between rounded-md px-1 py-0.5 text-xs hover:bg-primary/5"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: costColor(e.category) }} />
                      <span className="font-semibold text-text capitalize">{tcat(String(e.category).toLowerCase())}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-text-secondary">{fmtPercent(e.percent ?? 0)}</span>
                      <span className="font-bold">{fmtMoney(e.amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className={`mt-3 flex items-center justify-between rounded-xl border px-2.5 py-2 ${
                Number(k.grossContribution || 0) >= 0
                  ? 'border-emerald-500/30 bg-emerald-500/10'
                  : 'border-error/30 bg-error/[0.07]'
              }`}>
                <div className="flex items-center gap-2">
                  <div className={`h-2.5 w-2.5 rounded-full ${Number(k.grossContribution || 0) >= 0 ? 'bg-emerald-500' : 'bg-error'}`} />
                  <span className={`text-xs font-bold ${Number(k.grossContribution || 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-error'}`}>
                    {t('fc_gross_contribution')}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold text-text-secondary">{fmtPercent(k.grossMargin || 0)}</span>
                  <span className={`text-xs font-black ${Number(k.grossContribution || 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-error'}`}>
                    {fmtMoney(k.grossContribution || 0)}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <EmptyState icon={FileText} title={t('an_no_cost_data')} message={t('an_no_cost_data_msg')} />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card !p-0 overflow-hidden border border-purple-500/10">
          <div className="p-4 border-b border-purple-500/10 bg-purple-500/5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-purple-500" /> {t('an_receivables')}
            </h3>
            <span className="text-xs font-bold text-error">{fmtNumber(recv.overdueCount || 0)} {t('an_overdue')}</span>
          </div>
          <div className="p-5">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-xs font-bold text-text-secondary uppercase">{t('an_total_outstanding')}</p>
                <p className="text-2xl font-black text-text mt-1">{fmtMoney(recv.totalOutstanding || 0)}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-error uppercase">{t('an_overdue')}</p>
                <p className="text-xl font-bold text-error mt-1">{fmtMoney(recv.overdueAmount || 0)}</p>
              </div>
            </div>
            <div className="space-y-4">
              {(recv.buckets || []).map((b: any) => {
                if (!b.amount) return null;
                const overdue = b.label !== 'current';
                const pct = ((b.amount || 0) / maxBucket) * 100;
                return (
                  <div key={b.label}>
                    <div className="flex justify-between text-xs mb-1.5 font-bold">
                      <span className={`${overdue ? 'text-error' : 'text-success uppercase'}`}>{t(BUCKET_LABELS[b.label] || 'rb_unknown', b.label)}</span>
                      <span className="text-text">{fmtMoney(b.amount)} ({fmtNumber(b.count)})</span>
                    </div>
                    <div className="w-full h-2 bg-surface-hover rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${overdue ? (b.label === '90+' ? 'bg-red-600' : 'bg-error') : 'bg-success'}`} style={{ width: `${Math.max(1, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
              {(!recv.buckets || recv.buckets.every((b: any) => !b.amount)) && (
                <div className="text-center py-6">
                  <p className="text-sm font-bold text-success">{t('an_no_outstanding')}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="card !p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <Landmark className="w-4 h-4 text-cyan-500" /> {t('an_cashflow')}
            </h3>
            <span className="text-[11px] text-text-secondary">{t('an_cash_note')}</span>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-4">
            {cashflowSummary.map(cs => (
              <div key={cs.label} className="bg-surface/60 border border-border rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-secondary truncate">{cs.label}</div>
                <div className="text-sm font-black text-text mt-1">{fmtMoney(cs.value)}</div>
              </div>
            ))}
          </div>
          {cash.projection?.length > 0 && (
            <ReportTable
              columns={[
                { key: 'period', label: t('an_period') },
                { key: 'expectedIncoming', label: t('an_cash_expected_in'), align: 'right', type: 'currency' },
                { key: 'expectedOutgoing', label: t('an_cash_expected_out'), align: 'right', type: 'currency' },
              ]}
              rows={cash.projection}
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 border-b border-border/50 bg-surface/30 flex items-center justify-between">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-emerald-500" /> {t('an_profit_by_customer')}
            </h3>
          </div>
          <div>
            <ReportTable columns={customerCols} rows={(prof.customers || []).slice(0, 30)} />
          </div>
        </div>
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 border-b border-border/50 bg-surface/30">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-emerald-500" /> {t('an_profit_by_route')}
            </h3>
          </div>
          <div>
            <ReportTable columns={routeCols} rows={(prof.routes || []).slice(0, 30)} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 border-b border-border/50 bg-surface/30">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-500" /> {t('an_profit_by_vehicle')}
            </h3>
          </div>
          <div>
            <ReportTable columns={vehicleCols} rows={(prof.vehicles || []).slice(0, 20)} />
          </div>
        </div>
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 border-b border-border/50 bg-surface/30">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <Receipt className="w-4 h-4 text-orange-500" /> {t('an_profit_by_carrier')}
            </h3>
          </div>
          <div>
            <ReportTable columns={carrierCols} rows={(prof.carriers || []).slice(0, 20)} />
          </div>
        </div>
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 border-b border-border/50 bg-surface/30">
            <h3 className="text-sm font-bold text-text flex items-center gap-2">
              <Wallet className="w-4 h-4 text-indigo-500" /> {t('an_profit_by_driver')}
            </h3>
          </div>
          <div>
            <ReportTable columns={driverCols} rows={(prof.drivers || []).slice(0, 20)} />
          </div>
        </div>
      </div>

      <div className="card !p-0 overflow-hidden">
        <div className="p-4 border-b border-border/50 bg-surface/30 flex items-center justify-between">
          <h3 className="text-sm font-bold text-text flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-error" /> {t('an_receivables_open_invoices')}
          </h3>
          <span className="text-xs font-bold text-text-secondary">{fmtNumber((recv.openInvoices || []).length)}</span>
        </div>
        <div>
          <ReportTable columns={invoiceCols} rows={recv.openInvoices || []} />
        </div>
      </div>

      <div className="card !p-0 overflow-hidden">
        <div className="p-4 border-b border-border/50 bg-surface/30">
          <h3 className="text-sm font-bold text-text flex items-center gap-2">
            <Landmark className="w-4 h-4 text-cyan-500" /> {t('an_payables')} — {fmtMoney(pay.total || 0)}
          </h3>
        </div>
        <div>
          <ReportTable
            columns={[
              { key: 'description', label: t('an_payable_desc') },
              { key: 'tripId', label: t('an_trip_id'), align: 'right' },
              { key: 'date', label: t('an_date'), type: 'date' },
              { key: 'status', label: t('an_status') },
              { key: 'amount', label: t('an_amount'), align: 'right', type: 'currency' },
            ]}
            rows={pay.items || []}
          />
        </div>
      </div>
        </>
      )}

      {tab === 'costs' && <FleetCostsPanel from={activeRange.from} to={activeRange.to} />}
      {tab === 'payables' && <PayablesPanel from={activeRange.from} to={activeRange.to} />}
      {tab === 'profitability' && <ProfitabilityPanel from={activeRange.from} to={activeRange.to} data={data} />}
      {tab === 'reconciliation' && <ReconciliationPanel from={activeRange.from} to={activeRange.to} />}
      {tab === 'forecast' && <ForecastPanel from={activeRange.from} to={activeRange.to} />}
      {tab === 'driver' && <DriverCostPanel from={activeRange.from} to={activeRange.to} />}
      {tab === 'governance' && <GovernancePanel from={activeRange.from} to={activeRange.to} />}
      {tab === 'rates' && <RatesPanel from={activeRange.from} to={activeRange.to} />}

      {drill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDrill(null)}>
          <div className="card max-h-[82vh] w-full max-w-4xl overflow-hidden !p-0" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-border bg-card p-4">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-text">{drill.title}</h3>
                <p className="mt-1 text-[11px] font-semibold text-text-secondary">
                  {drill.from} → {drill.to} · {drill.kind === 'orders' ? tc('drill_orders') : tc('drill_documents')}: {drillRows.length}
                </p>
              </div>
              <button className="text-text-secondary hover:text-text" onClick={() => setDrill(null)} aria-label={tc('close')}>
                <X className="h-5 w-5" />
              </button>
            </div>
            {drillLoading && (
              <p className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-text-secondary">
                <LoaderCircle className="h-4 w-4 animate-spin text-primary" /> {t('loading')}
              </p>
            )}
            {!drillLoading && drillRows.length === 0 && (
              <p className="p-8 text-center text-sm font-semibold text-text-secondary">{tc('no_rows')}</p>
            )}
            {drillRows.length > 0 && (
              <ReportTable
                dense
                maxHeight={520}
                columns={drill.kind === 'orders' ? [
                  { key: 'orderNumber', label: tc('order') },
                  { key: 'client', label: t('an_customer') },
                  { key: 'date', label: tc('date'), type: 'date' },
                  { key: 'revenue', label: t('an_revenue'), align: 'right', type: 'currency' },
                  { key: 'allocatedCost', label: tc('cost'), align: 'right', type: 'currency' },
                  { key: 'profit', label: t('an_profit'), align: 'right', type: 'currency' },
                  { key: 'margin', label: t('an_margin'), align: 'right', type: 'percent' },
                ] : [
                  { key: 'date', label: tc('date'), type: 'date' },
                  { key: 'description', label: tc('description') },
                  { key: 'supplierName', label: t('expenseSupplier', 'Furnizor') },
                  { key: 'vatAmount', label: t('expenseVat', 'TVA'), align: 'right', type: 'currency' },
                  { key: 'amount', label: tc('amount'), align: 'right', type: 'currency' },
                ]}
                rows={drillRows}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}