import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Receipt, Plus, AlertTriangle, CheckCircle2 } from 'lucide-react';
import api from '../../lib/api';
import { fmtMoney, fmtNumber } from '../../lib/format';
import { FinanceCard, Metric, PanelState, useFinanceData, type FinancePanelProps } from './shared';

type Form = {
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  totalAmount: string;
  vatAmount: string;
  notes: string;
};

const emptyForm = (today: string): Form => ({
  supplierName: '',
  invoiceNumber: '',
  invoiceDate: today,
  dueDate: '',
  totalAmount: '',
  vatAmount: '',
  notes: '',
});

export default function PayablesPanel({ from, to }: FinancePanelProps) {
  const { t } = useTranslation();
  const { data, loading, error, reload } = useFinanceData<any>('/finance/payables', { from, to });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm(to));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const summary = data?.summary || {};
  const buckets = summary.buckets || {};
  const invoices = data?.invoices || [];
  const suppliers = data?.suppliers || [];

  const net = useMemo(() => {
    const total = Number(form.totalAmount || 0);
    const vat = Number(form.vatAmount || 0);
    return Math.max(0, Math.round((total - vat) * 100) / 100);
  }, [form.totalAmount, form.vatAmount]);

  const set = (patch: Partial<Form>) => setForm(prev => ({ ...prev, ...patch }));

  const submit = async () => {
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/finance/payables', {
        supplierName: form.supplierName.trim(),
        invoiceNumber: form.invoiceNumber.trim(),
        invoiceDate: form.invoiceDate,
        dueDate: form.dueDate || null,
        totalAmount: Number(form.totalAmount || 0),
        vatAmount: Number(form.vatAmount || 0),
        notes: form.notes || null,
      });
      setShowForm(false);
      setForm(emptyForm(to));
      reload();
    } catch (err: any) {
      const status = err?.response?.status;
      const message = err?.response?.data?.message;
      setFormError(
        status === 409 ? t('fc_ap_duplicate')
          : typeof message === 'string' ? message : t('fc_ap_error'),
      );
    } finally {
      setSaving(false);
    }
  };

  const submitPayment = async (id: string) => {
    setPayError(null);
    try {
      await api.post(`/finance/payables/${id}/payments`, { amount: Number(payAmount || 0) });
      setPayFor(null);
      setPayAmount('');
      reload();
    } catch (err: any) {
      setPayError(typeof err?.response?.data?.message === 'string' ? err.response.data.message : t('fc_ap_error'));
    }
  };

  const statusLabel = (status: string) => t(
    status === 'paid' ? 'fc_ap_st_paid'
      : status === 'partial' ? 'fc_ap_st_partial'
        : status === 'overdue' ? 'fc_ap_st_overdue' : 'fc_ap_st_open',
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Metric label={t('fc_ap_invoices')} value={fmtNumber(summary.count || 0)} />
        <Metric label={t('fc_ap_total')} value={fmtMoney(summary.total || 0)} />
        <Metric label={t('fc_ap_outstanding')} value={fmtMoney(summary.outstanding || 0)} />
        <Metric label={t('fc_ap_overdue')} value={fmtMoney(summary.overdue || 0)} tone={(summary.overdue || 0) > 0 ? 'error' : 'success'} />
        <Metric label={t('fc_ap_missing_due')} value={fmtNumber(data?.meta?.missingDueDates || 0)} />
      </div>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Receipt className="h-4 w-4 text-purple-500" />{t('fc_ap_aging')}</span>}
        accent="bg-gradient-to-r from-purple-500 to-violet-400"
      >
        <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-3 xl:grid-cols-6">
          <Metric label={t('fc_ap_bucket_current')} value={fmtMoney(buckets.current || 0)} />
          <Metric label={t('fc_ap_bucket_30')} value={fmtMoney(buckets.d0_30 || 0)} />
          <Metric label={t('fc_ap_bucket_60')} value={fmtMoney(buckets.d31_60 || 0)} />
          <Metric label={t('fc_ap_bucket_90')} value={fmtMoney(buckets.d61_90 || 0)} />
          <Metric label={t('fc_ap_bucket_90plus')} value={fmtMoney(buckets.d90_plus || 0)} tone={(buckets.d90_plus || 0) > 0 ? 'error' : undefined} />
          <Metric label={t('fc_ap_bucket_none')} value={fmtMoney(buckets.no_due_date || 0)} />
        </div>
        {data?.meta?.note && <p className="px-4 pb-3 text-[11px] font-medium text-text-muted">{t('fc_ap_due_note')}</p>}
      </FinanceCard>

      <FinanceCard
        title={<span className="flex items-center gap-2"><Receipt className="h-4 w-4 text-primary" />{t('fc_ap_invoices')}</span>}
        accent="bg-gradient-to-r from-primary to-orange-400"
        actions={
          <button type="button" onClick={() => setShowForm(v => !v)} className="btn-primary flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold">
            <Plus className="h-3.5 w-3.5" />{t('fc_ap_add')}
          </button>
        }
      >
        {showForm && (
          <div className="grid grid-cols-1 gap-3 border-b border-border/60 p-4 md:grid-cols-3 xl:grid-cols-4">
            <div>
              <label className="label font-semibold">{t('fc_ap_supplier')}</label>
              <input className="input" value={form.supplierName} onChange={e => set({ supplierName: e.target.value })} />
            </div>
            <div>
              <label className="label font-semibold">{t('fc_ap_number')}</label>
              <input className="input" value={form.invoiceNumber} onChange={e => set({ invoiceNumber: e.target.value })} />
            </div>
            <div>
              <label className="label font-semibold">{t('fc_ap_issue')}</label>
              <input type="date" className="input" value={form.invoiceDate} onChange={e => set({ invoiceDate: e.target.value })} />
            </div>
            <div>
              <label className="label font-semibold">{t('fc_ap_due')}</label>
              <input type="date" className="input" value={form.dueDate} onChange={e => set({ dueDate: e.target.value })} />
            </div>
            <div>
              <label className="label font-semibold">{t('fc_ap_total')}</label>
              <input type="number" min="0" step="0.01" className="input" value={form.totalAmount} onChange={e => set({ totalAmount: e.target.value })} />
            </div>
            <div>
              <label className="label font-semibold">{t('fc_ap_vat')}</label>
              <input type="number" min="0" step="0.01" className="input" value={form.vatAmount} onChange={e => set({ vatAmount: e.target.value })} />
            </div>
            <div>
              <label className="label font-semibold">{t('fc_ap_net')}</label>
              <input className="input bg-surface/50" value={fmtMoney(net)} readOnly aria-readonly="true" />
            </div>
            <div className="flex items-end gap-2">
              <button type="button" onClick={submit} disabled={saving} className="btn-primary px-3 py-2 text-xs font-bold">
                {saving ? t('fc_ap_saving') : t('fc_ap_save')}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="btn-secondary px-3 py-2 text-xs font-bold">
                {t('cancel')}
              </button>
            </div>
            {formError && (
              <p className="md:col-span-3 xl:col-span-4 flex items-center gap-1.5 text-[11px] font-semibold text-error">
                <AlertTriangle className="h-3.5 w-3.5" />{formError}
              </p>
            )}
          </div>
        )}

        <PanelState loading={loading} error={error} />
        {!loading && !error && invoices.length === 0 && <PanelState loading={false} error={null} empty />}
        {invoices.length > 0 && (
          <div className="max-h-[420px] overflow-auto custom-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-card border-b border-border/60 text-[10px] uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-3 py-2">{t('fc_ap_supplier')}</th>
                  <th className="px-3 py-2">{t('fc_ap_number')}</th>
                  <th className="px-3 py-2">{t('fc_ap_issue')}</th>
                  <th className="px-3 py-2">{t('fc_ap_due')}</th>
                  <th className="px-3 py-2 text-right">{t('fc_ap_total')}</th>
                  <th className="px-3 py-2 text-right">{t('fc_ap_paid')}</th>
                  <th className="px-3 py-2 text-right">{t('fc_ap_outstanding')}</th>
                  <th className="px-3 py-2 text-right">{t('fc_ap_days_late')}</th>
                  <th className="px-3 py-2">{t('fc_ap_status')}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv: any) => (
                  <tr key={inv.id} className="border-b border-border/40 last:border-0">
                    <td className="px-3 py-2 font-semibold">{inv.supplierName}</td>
                    <td className="px-3 py-2">{inv.invoiceNumber}</td>
                    <td className="px-3 py-2">{String(inv.invoiceDate).slice(0, 10)}</td>
                    <td className="px-3 py-2">
                      {inv.dueDate ? String(inv.dueDate).slice(0, 10) : <span className="text-warning">{t('fc_ap_no_due')}</span>}
                    </td>
                    <td className="px-3 py-2 text-right">{fmtMoney(inv.totalAmount)}</td>
                    <td className="px-3 py-2 text-right">{fmtMoney(inv.paidAmount)}</td>
                    <td className="px-3 py-2 text-right font-bold">{fmtMoney(inv.outstanding)}</td>
                    <td className={`px-3 py-2 text-right font-bold ${inv.daysLate > 0 ? 'text-error' : 'text-text-secondary'}`}>
                      {inv.daysLate > 0 ? fmtNumber(inv.daysLate) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inv.status === 'paid' ? 'bg-emerald-500/10 text-emerald-600'
                          : inv.status === 'overdue' ? 'bg-error/10 text-error'
                            : inv.status === 'partial' ? 'bg-amber-500/10 text-amber-600'
                              : 'bg-surface text-text-secondary'
                      }`}>
                        {statusLabel(inv.status)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {inv.status !== 'paid' && inv.status !== 'cancelled' && (
                        payFor === inv.id ? (
                          <span className="flex items-center justify-end gap-1">
                            <input
                              type="number" min="0" step="0.01" className="input w-24 py-1 text-right"
                              value={payAmount} onChange={e => setPayAmount(e.target.value)}
                            />
                            <button type="button" className="btn-primary px-2 py-1 text-[10px] font-bold" onClick={() => submitPayment(inv.id)}>
                              <CheckCircle2 className="h-3 w-3" />
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="text-[10px] font-bold text-primary hover:underline"
                            onClick={() => { setPayFor(inv.id); setPayAmount(String(inv.outstanding)); setPayError(null); }}
                          >
                            {t('fc_ap_pay')}
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {payError && <p className="px-3 py-2 text-[11px] font-semibold text-error">{payError}</p>}
          </div>
        )}
      </FinanceCard>

      <FinanceCard
        title={t('fc_ap_suppliers')}
        accent="bg-gradient-to-r from-slate-500 to-slate-400"
      >
        {suppliers.length === 0
          ? <PanelState loading={false} error={null} empty />
          : (
            <div className="max-h-[320px] overflow-auto custom-scrollbar">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-card border-b border-border/60 text-[10px] uppercase tracking-wide text-text-secondary">
                  <tr>
                    <th className="px-3 py-2">{t('fc_ap_supplier')}</th>
                    <th className="px-3 py-2 text-right">{t('fc_ap_invoices')}</th>
                    <th className="px-3 py-2 text-right">{t('fc_ap_total')}</th>
                    <th className="px-3 py-2 text-right">{t('fc_ap_paid')}</th>
                    <th className="px-3 py-2 text-right">{t('fc_ap_outstanding')}</th>
                    <th className="px-3 py-2 text-right">{t('fc_ap_overdue')}</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s: any) => (
                    <tr key={s.supplierName} className="border-b border-border/40 last:border-0">
                      <td className="px-3 py-2 font-semibold">{s.supplierName}</td>
                      <td className="px-3 py-2 text-right">{fmtNumber(s.invoices)}</td>
                      <td className="px-3 py-2 text-right">{fmtMoney(s.total)}</td>
                      <td className="px-3 py-2 text-right">{fmtMoney(s.paid)}</td>
                      <td className="px-3 py-2 text-right font-bold">{fmtMoney(s.outstanding)}</td>
                      <td className={`px-3 py-2 text-right font-bold ${s.overdue > 0 ? 'text-error' : ''}`}>{fmtMoney(s.overdue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </FinanceCard>
    </div>
  );
}
