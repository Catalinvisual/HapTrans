import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Receipt, Users, Globe2, ArrowLeftRight, Package } from 'lucide-react';
import api from '../../lib/api';
import ReportTable from '../analytics/ReportTable';
import type { ReportColumn } from '../analytics/ReportTable';
import { fmtMoney, fmtNumber, fmtPercent } from '../../lib/format';
import { FinanceCard, Metric, PanelState, useFinanceData, type FinancePanelProps } from './shared';

interface Props extends FinancePanelProps {
  /** Company payload from /analytics/financial (single source for customers/countries). */
  data: any;
}

export default function ProfitabilityPanel({ from, to, data }: Props) {
  const { t } = useTranslation();
  const est = useFinanceData<any>('/finance/estimated-vs-actual', { from, to });
  const [basis, setBasis] = useState('revenue');
  const [orderData, setOrderData] = useState<any>(null);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [drill, setDrill] = useState<any>(null);

  useEffect(() => {
    let alive = true;
    setOrdersLoading(true);
    api.get(`/finance/order-profitability?from=${from}&to=${to}&method=${basis}`)
      .then(res => { if (alive) setOrderData(res.data); })
      .catch(() => { if (alive) setOrderData(null); })
      .finally(() => { if (alive) setOrdersLoading(false); });
    return () => { alive = false; };
  }, [from, to, basis]);

  const riskLabel = (risk: string) => t(
    risk === 'high' ? 'fc_risk_high' : risk === 'medium' ? 'fc_risk_medium'
      : risk === 'low' ? 'fc_risk_low' : 'fc_risk_unknown',
  );

  const estRows = useMemo(() => (est.data?.rows || []).map((r: any) => ({
    ...r,
    stateLabel: t(r.status === 'reconciled' ? 'fc_state_reconciled'
      : r.status === 'variance' ? 'fc_state_variance' : 'fc_state_incomplete'),
  })), [est.data, t]);

  const customerRows = useMemo(() => (data?.profitability?.customers || []).map((r: any) => ({
    ...r,
    profit: r.profit ?? r.revenue - r.cost,
    allocatedCost: r.allocatedCost ?? r.cost,
    riskLabel: riskLabel(r.creditRisk),
  })), [data, t]);

  const countryRows = data?.profitability?.countries || [];
  const orderRows = (orderData?.rows || []).map((r: any) => ({
    ...r,
    allocatedLabel: r.allocatedCost === null ? '—' : fmtMoney(r.allocatedCost),
    profitLabel: r.profit === null ? '—' : fmtMoney(r.profit),
    marginLabel: r.margin === null ? '—' : fmtPercent(r.margin),
    missingLabel: r.basisMissing ? t('fc_basis_missing') : '—',
  }));
  const bases = orderData?.meta?.allocationMethods || ['revenue', 'weight', 'pallets', 'volume', 'ldm', 'km', 'time', 'manual'];
  // Drill-down: the transactions behind an aggregate. Uses the order rows
  // already loaded for the selected allocation basis, so the detail always
  // matches the total shown in the table.
  const drillOrders = drill
    ? (orderData?.rows || []).filter((r: any) => (drill.id && r.clientId === drill.id) || r.client === drill.name)
    : [];

  const estCols: ReportColumn[] = [
    { key: 'tripNumber', label: t('fc_trip') },
    { key: 'date', label: t('fc_period'), type: 'date' },
    { key: 'km', label: t('fc_km'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
    { key: 'estimatedCost', label: t('fc_estimated'), align: 'right', type: 'currency' },
    { key: 'actualCost', label: t('fc_actual'), align: 'right', type: 'currency' },
    { key: 'difference', label: t('fc_difference'), align: 'right', type: 'currency' },
    { key: 'differencePercent', label: t('fc_difference_pct'), align: 'right', type: 'percent' },
    { key: 'stateLabel', label: t('fc_reconciled') },
    { key: 'documents', label: t('fc_documents'), align: 'right', type: 'number' },
  ];

  const customerCols: ReportColumn[] = [
    { key: 'name', label: t('fc_client') },
    { key: 'orders', label: t('fc_orders'), align: 'right', type: 'number' },
    { key: 'trips', label: t('fc_trips'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
    { key: 'allocatedCost', label: t('fc_cost'), align: 'right', type: 'currency' },
    { key: 'profit', label: t('fc_profit'), align: 'right', type: 'currency' },
    { key: 'margin', label: t('fc_margin'), align: 'right', type: 'percent' },
    { key: 'dso', label: t('fc_dso'), align: 'right', type: 'number' },
    { key: 'outstanding', label: t('fc_outstanding'), align: 'right', type: 'currency' },
    { key: 'overdue', label: t('fc_overdue'), align: 'right', type: 'currency' },
    { key: 'riskLabel', label: t('fc_credit_risk') },
  ];

  const countryCols: ReportColumn[] = [
    { key: 'country', label: t('fc_country') },
    { key: 'orders', label: t('fc_orders'), align: 'right', type: 'number' },
    { key: 'trips', label: t('fc_trips'), align: 'right', type: 'number' },
    { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
    { key: 'allocatedCost', label: t('fc_cost'), align: 'right', type: 'currency' },
    { key: 'profit', label: t('fc_profit'), align: 'right', type: 'currency' },
    { key: 'margin', label: t('fc_margin'), align: 'right', type: 'percent' },
  ];

  const estSummary = est.data?.summary || {};
  const profitable = customerRows.filter((c: any) => num(c.profit) > 0).length;
  const lossMaking = customerRows.filter((c: any) => num(c.profit) < 0).length;

  return (
    <div className="space-y-6">
      <FinanceCard
        title={<span className="flex items-center gap-2"><ArrowLeftRight className="h-4 w-4 text-primary" />{t('fc_est_vs_actual')}</span>}
        subtitle={`${t('fc_estimated')} · ${t('fc_actual')}`}
        accent="bg-gradient-to-r from-primary to-orange-400"
      >
        <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-3 xl:grid-cols-6">
          <Metric label={t('fc_trips')} value={fmtNumber(estSummary.trips || 0)} />
          <Metric label={t('fc_reconciled')} value={fmtNumber(estSummary.reconciled || 0)} tone="success" />
          <Metric label={t('fc_variance')} value={fmtNumber(estSummary.variance || 0)} tone="error" />
          <Metric label={t('fc_incomplete')} value={fmtNumber(estSummary.incomplete || 0)} />
          <Metric label={t('fc_estimated')} value={fmtMoney(estSummary.estimatedTotal || 0)} />
          <Metric label={t('fc_actual')} value={fmtMoney(estSummary.actualTotal || 0)} />
        </div>
        <PanelState loading={est.loading} error={est.error} />
        {!est.loading && !est.error && estRows.length === 0 && <PanelState loading={false} error={null} empty />}
        {estRows.length > 0 && <ReportTable dense maxHeight={340} columns={estCols} rows={estRows} />}
      </FinanceCard>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Package className="h-4 w-4 text-primary" />{t('fc_order_profitability')}</span>}
        subtitle={`${t('fc_basis')}: ${t('fc_unallocated')} ${fmtMoney(orderData?.summary?.unallocated || 0)}`}
        accent="bg-gradient-to-r from-primary to-orange-400"
        actions={
          <div className="flex flex-wrap gap-1">
            {bases.map((b: string) => (
              <button
                key={b}
                type="button"
                onClick={() => setBasis(b)}
                className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                  basis === b ? 'bg-primary text-white' : 'bg-surface border border-border text-text-secondary hover:text-text'
                }`}
              >
                {t('fc_basis_' + b)}
              </button>
            ))}
          </div>
        }
      >
        {orderRows.length > 0 ? (
          <ReportTable
            dense
            maxHeight={340}
            columns={[
              { key: 'orderNumber', label: t('fc_order') },
              { key: 'client', label: t('fc_client') },
              { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
              { key: 'allocatedLabel', label: t('fc_cost'), align: 'right' },
              { key: 'profitLabel', label: t('fc_profit'), align: 'right' },
              { key: 'marginLabel', label: t('fc_margin'), align: 'right' },
              { key: 'basisValue', label: t('fc_basis_value'), align: 'right', type: 'number' },
              { key: 'missingLabel', label: t('fc_basis') },
            ]}
            rows={orderRows}
          />
        ) : <PanelState loading={ordersLoading} error={null} empty={!ordersLoading} />}
      </FinanceCard>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-emerald-500" />{t('fc_customer_profitability')}</span>}
        subtitle={t('fc_allocation_method')}
        accent="bg-gradient-to-r from-emerald-500 to-teal-400"
        actions={
          <div className="flex gap-2 text-[11px] font-bold">
            <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-400">
              {t('fc_profitable_customers')}: {fmtNumber(profitable)}
            </span>
            <span className="rounded-full bg-error/10 px-2 py-1 text-error">
              {t('fc_loss_customers')}: {fmtNumber(lossMaking)}
            </span>
          </div>
        }
      >
        {customerRows.length > 0
          ? <ReportTable dense columns={customerCols} rows={customerRows} onRowClick={(row) => setDrill(row)} />
          : <PanelState loading={false} error={null} empty />}
      </FinanceCard>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Globe2 className="h-4 w-4 text-cyan-500" />{t('fc_country_profitability')}</span>}
        accent="bg-gradient-to-r from-cyan-500 to-sky-400"
      >
        {countryRows.length > 0
          ? <ReportTable dense maxHeight={340} columns={countryCols} rows={countryRows} />
          : <PanelState loading={false} error={null} empty />}
      </FinanceCard>

      {drill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDrill(null)}>
          <div className="card max-h-[80vh] w-full max-w-4xl overflow-auto !p-0" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-card p-4">
              <div>
                <h3 className="text-sm font-bold text-text">{drill.name}</h3>
                <p className="mt-1 text-[11px] font-semibold text-text-secondary">
                  {t('fc_orders')}: {fmtNumber(drillOrders.length)} · {t('fc_revenue')}: {fmtMoney(drill.revenue)} · {t('fc_profit')}: {fmtMoney(drill.profit)}
                </p>
              </div>
              <button className="text-xl leading-none text-text-secondary hover:text-text" onClick={() => setDrill(null)} aria-label="close">×</button>
            </div>
            {drillOrders.length > 0 ? (
              <ReportTable
                dense
                columns={[
                  { key: 'orderNumber', label: t('fc_order') },
                  { key: 'date', label: t('fc_period'), type: 'date' },
                  { key: 'revenue', label: t('fc_revenue'), align: 'right', type: 'currency' },
                  { key: 'allocatedLabel', label: t('fc_cost'), align: 'right' },
                  { key: 'profitLabel', label: t('fc_profit'), align: 'right' },
                  { key: 'marginLabel', label: t('fc_margin'), align: 'right' },
                  { key: 'missingLabel', label: t('fc_basis') },
                ]}
                rows={drillOrders.map((r: any) => ({
                  ...r,
                  allocatedLabel: r.allocatedCost === null ? '—' : fmtMoney(r.allocatedCost),
                  profitLabel: r.profit === null ? '—' : fmtMoney(r.profit),
                  marginLabel: r.margin === null ? '—' : fmtPercent(r.margin),
                  missingLabel: r.basisMissing ? t('fc_basis_missing') : '—',
                }))}
              />
            ) : <PanelState loading={ordersLoading} error={null} empty={!ordersLoading} />}
          </div>
        </div>
      )}
    </div>
  );
}

function num(v: any): number {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
}
