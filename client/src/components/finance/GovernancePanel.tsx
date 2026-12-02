import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banknote, CalendarCheck, History, Lock, Settings2, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import ReportTable from '../analytics/ReportTable';
import CustomSelect from '../CustomSelect';
import { COMMON, useCompactT } from '../../lib/financeExtraI18n';
import { FinanceCard, Metric, PanelState, type FinancePanelProps } from './shared';

const input = 'w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] text-text outline-none focus:border-primary/50';
const btn = 'rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50';
const btnGhost = 'rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] font-bold text-text-secondary hover:text-text';

/**
 * Financial governance: closing periods, the audit trail, post-closing
 * adjustments and the company settings that make net profit and cash balance
 * computable. Nothing here recomputes money in the browser.
 */
export default function GovernancePanel({ from, to }: FinancePanelProps) {
  const { t } = useTranslation();
  const tc = useCompactT(COMMON);
  const [periods, setPeriods] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [cash, setCash] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ from, to, note: '' });
  const [adj, setAdj] = useState({ amount: '', category: 'other', reason: '', tripId: '' });
  const [fin, setFin] = useState({ taxRatePct: '', openingCashBalance: '', openingCashDate: '' });
  const [reopenFor, setReopenFor] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/finance/periods'),
      api.get('/finance/audit?limit=100'),
      api.get('/finance/adjustments'),
      api.get('/finance/settings'),
      api.get('/finance/cash-position'),
    ]).then(([p, a, ad, s, c]) => {
      setPeriods(p.data || []);
      setAudit(a.data || []);
      setAdjustments(ad.data || []);
      setSettings(s.data);
      setCash(c.data);
      setFin({
        taxRatePct: s.data?.taxRatePct ?? '',
        openingCashBalance: s.data?.openingCashBalance ?? '',
        openingCashDate: s.data?.openingCashDate ? String(s.data.openingCashDate).slice(0, 10) : '',
      });
    }).catch(() => toast.error(t('fc_gov_no_data')))
      .finally(() => setLoading(false));
  };

  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const closePeriod = async () => {
    try {
      await api.post('/finance/periods/close', form);
      toast.success(t('fc_gov_saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || t('fc_gov_no_data'));
    }
  };

  const reopen = async (id: string) => {
    try {
      await api.post(`/finance/periods/${id}/reopen`, { reason: reopenReason });
      setReopenFor(null);
      setReopenReason('');
      toast.success(t('fc_gov_saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || t('fc_gov_no_data'));
    }
  };

  const addAdjustment = async () => {
    try {
      await api.post('/finance/adjustments', {
        ...adj,
        amount: Number(adj.amount),
        tripId: adj.tripId || null,
      });
      setAdj({ amount: '', category: 'other', reason: '', tripId: '' });
      toast.success(t('fc_gov_saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || t('fc_gov_no_data'));
    }
  };

  const saveSettings = async () => {
    try {
      await api.put('/finance/settings', {
        taxRatePct: fin.taxRatePct === '' ? null : Number(fin.taxRatePct),
        openingCashBalance: fin.openingCashBalance === '' ? null : Number(fin.openingCashBalance),
        openingCashDate: fin.openingCashDate || null,
      });
      toast.success(t('fc_gov_saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || t('fc_gov_no_data'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <FinanceCard title={<span className="flex items-center gap-2"><Settings2 className="h-4 w-4 text-primary" />{t('fc_gov_settings')}</span>} subtitle={t('fc_gov_tax_hint')}>
          <div className="grid gap-3 p-4 sm:grid-cols-3">
            <label className="text-[11px] font-bold text-text-secondary">
              {t('fc_gov_tax_rate')}
              <input className={input} type="number" step="0.01" value={fin.taxRatePct}
                onChange={e => setFin({ ...fin, taxRatePct: e.target.value })} />
            </label>
            <label className="text-[11px] font-bold text-text-secondary">
              {t('fc_gov_opening_cash')}
              <input className={input} type="number" step="0.01" value={fin.openingCashBalance}
                onChange={e => setFin({ ...fin, openingCashBalance: e.target.value })} />
            </label>
            <label className="text-[11px] font-bold text-text-secondary">
              {t('fc_gov_opening_date')}
              <input className={input} type="date" value={fin.openingCashDate}
                onChange={e => setFin({ ...fin, openingCashDate: e.target.value })} />
            </label>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border/60 p-4">
            <span className="text-[11px] font-semibold text-text-secondary">
              {cash?.available ? `${t('fc_gov_cash')}: ${Number(cash.balance).toFixed(2)} ${cash.currency}` : t('fc_gov_cash_unavailable')}
            </span>
            <button className={btn} onClick={saveSettings}>{t('fc_gov_save')}</button>
          </div>
        </FinanceCard>

        <FinanceCard title={<span className="flex items-center gap-2"><Banknote className="h-4 w-4 text-emerald-500" />{t('fc_gov_cash')}</span>} subtitle={t('fc_gov_cash_source')}>
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
            <Metric label={t('fc_gov_opening_cash')} value={cash?.opening != null ? Number(cash.opening).toFixed(2) : '—'} />
            <Metric label={t('fc_gov_inflow')} value={cash?.inflow != null ? Number(cash.inflow).toFixed(2) : '—'} tone="success" />
            <Metric label={t('fc_gov_outflow')} value={cash?.outflow != null ? Number(cash.outflow).toFixed(2) : '—'} tone="error" />
            <Metric label={t('fc_gov_cash')} value={cash?.available ? `${Number(cash.balance).toFixed(2)} ${cash.currency}` : '—'} />
          </div>
          {!cash?.available && !loading && (
            <p className="px-4 pb-4 text-[11px] font-semibold text-text-secondary">{t('fc_gov_cash_unavailable')}</p>
          )}
        </FinanceCard>
      </div>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Lock className="h-4 w-4 text-amber-500" />{t('fc_gov_periods')}</span>}
        accent="bg-gradient-to-r from-amber-500 to-orange-400"
      >
        <div className="grid gap-3 border-b border-border/60 p-4 sm:grid-cols-4">
          <label className="text-[11px] font-bold text-text-secondary">{t('fc_gov_from')}
            <input className={input} type="date" value={form.from} onChange={e => setForm({ ...form, from: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{t('fc_gov_to')}
            <input className={input} type="date" value={form.to} onChange={e => setForm({ ...form, to: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{t('fc_gov_note')}
            <div className="flex gap-2">
              <input className={input} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
              <button className={btn} onClick={closePeriod}>{t('fc_gov_close')}</button>
            </div>
          </label>
        </div>
        <PanelState loading={loading} error={null} empty={!loading && periods.length === 0} />
        {periods.length > 0 && (
          <ReportTable
            dense
            maxHeight={320}
            columns={[
              { key: 'periodStart', label: t('fc_gov_from'), type: 'date' },
              { key: 'periodEnd', label: t('fc_gov_to'), type: 'date' },
              { key: 'status', label: t('fc_gov_status'), render: (v: any) => t(v === 'closed' ? 'fc_gov_status_closed' : 'fc_gov_status_open') },
              { key: 'closedByName', label: t('fc_gov_closed_by') },
              { key: 'adjustmentsCount', label: t('fc_gov_adjustments'), align: 'right', type: 'number' },
              { key: 'adjustmentsTotal', label: t('fc_gov_amount'), align: 'right', type: 'currency' },
              {
                key: 'actions', label: '', render: (_v: any, row: any) => row.status === 'closed' ? (
                  <div className="flex flex-col gap-1">
                    <button className={btnGhost} onClick={() => setReopenFor(reopenFor === row.id ? null : row.id)}>{t('fc_gov_reopen')}</button>
                    {reopenFor === row.id && (
                      <div className="flex gap-1">
                        <input className={input} placeholder={t('fc_gov_reason')} value={reopenReason} onChange={e => setReopenReason(e.target.value)} />
                        <button className={btn} onClick={() => reopen(row.id)}>OK</button>
                      </div>
                    )}
                  </div>
                ) : null,
              },
            ]}
            rows={periods}
          />
        )}
      </FinanceCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <FinanceCard title={<span className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4 text-primary" />{t('fc_gov_adjustments')}</span>}>
          <div className="grid gap-3 border-b border-border/60 p-4 sm:grid-cols-2">
            <label className="text-[11px] font-bold text-text-secondary">{t('fc_gov_amount')}
              <input className={input} type="number" step="0.01" value={adj.amount} onChange={e => setAdj({ ...adj, amount: e.target.value })} />
            </label>
            <label className="text-[11px] font-bold text-text-secondary">{t('fc_gov_category')}
              <CustomSelect
                value={adj.category}
                onChange={val => setAdj({ ...adj, category: val })}
                options={(['other', 'revenue', 'cost', 'accrual', 'correction'] as const).map(c => ({
                  value: c,
                  label: tc(`adj_${c}`),
                }))}
              />
            </label>
            <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{t('fc_gov_reason_required')}
              <div className="flex gap-2">
                <input className={input} value={adj.reason} onChange={e => setAdj({ ...adj, reason: e.target.value })} />
                <button className={btn} disabled={!adj.amount || adj.reason.trim().length < 5} onClick={addAdjustment}>{t('fc_gov_add')}</button>
              </div>
            </label>
          </div>
          {adjustments.length > 0 ? (
            <ReportTable
              dense
              maxHeight={320}
              columns={[
                { key: 'createdAt', label: t('fc_gov_date'), type: 'date' },
                { key: 'amount', label: t('fc_gov_amount'), align: 'right', type: 'currency' },
                { key: 'category', label: t('fc_gov_category') },
                { key: 'reason', label: t('fc_gov_reason') },
                { key: 'createdByName', label: t('fc_gov_actor') },
              ]}
              rows={adjustments}
            />
          ) : <PanelState loading={loading} error={null} empty={!loading} />}
        </FinanceCard>

        <FinanceCard title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-cyan-500" />{t('fc_gov_audit')}</span>} accent="bg-gradient-to-r from-cyan-500 to-sky-400">
          {audit.length > 0 ? (
            <ReportTable
              dense
              maxHeight={320}
              columns={[
                { key: 'createdAt', label: t('fc_gov_date'), type: 'date' },
                { key: 'entity', label: t('fc_gov_entity') },
                { key: 'action', label: t('fc_gov_action') },
                { key: 'actorName', label: t('fc_gov_actor') },
                { key: 'reason', label: t('fc_gov_reason') },
              ]}
              rows={audit}
            />
          ) : <PanelState loading={loading} error={null} empty={!loading} />}
        </FinanceCard>
      </div>

      <div className="flex items-center gap-2 text-[11px] font-semibold text-text-secondary">
        <CalendarCheck className="h-4 w-4 text-primary" />
        {t('fc_gov_period_hint')} · {from} → {to}
      </div>
    </div>
  );
}
