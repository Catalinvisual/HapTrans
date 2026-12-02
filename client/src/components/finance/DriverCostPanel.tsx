import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Euro, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { fmtMoney } from '../../lib/format';
import ReportTable from '../analytics/ReportTable';
import { FinanceCard, Metric, PanelState, type FinancePanelProps } from './shared';
import { MISSING_FIELDS, translateMissing, useCompactT } from '../../lib/financeExtraI18n';

const input = 'w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] text-text outline-none focus:border-primary/50';
const btn = 'rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50';

const emptyRule = {
  label: '', driverId: '', validFrom: new Date().toISOString().slice(0, 10), validTo: '',
  currency: 'EUR', grossMonthly: '', employerSocialPct: '', pensionPct: '',
  holidayAllowancePct: '', overtimeMultiplier: '', perDiemPerDay: '', otherMonthly: '', source: '',
};

/**
 * Employer cost of a driver, from dated rules (CAO / contract). The browser
 * only displays what /finance/driver-cost computes on the server.
 */
export default function DriverCostPanel({ from, to }: FinancePanelProps) {
  const { t } = useTranslation();
  const tm = useCompactT(MISSING_FIELDS);
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [rule, setRule] = useState<any>({ ...emptyRule });
  const [driverId, setDriverId] = useState('');
  const [usage, setUsage] = useState({ workDays: '', hours: '', perDiemDays: '', overtimeHours: '', km: '' });
  const [result, setResult] = useState<any>(null);
  const [computing, setComputing] = useState(false);

  const load = () => {
    setLoading(true);
    api.get('/finance/driver-cost-rules')
      .then(r => setRules(r.data || []))
      .catch(() => setRules([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const save = async () => {
    try {
      const num = (v: any) => (v === '' ? null : Number(v));
      await api.post('/finance/driver-cost-rules', {
        ...rule,
        driverId: rule.driverId || null,
        validTo: rule.validTo || null,
        grossMonthly: num(rule.grossMonthly),
        employerSocialPct: num(rule.employerSocialPct),
        pensionPct: num(rule.pensionPct),
        holidayAllowancePct: num(rule.holidayAllowancePct),
        overtimeMultiplier: num(rule.overtimeMultiplier),
        perDiemPerDay: num(rule.perDiemPerDay),
        otherMonthly: num(rule.otherMonthly),
      });
      setRule({ ...emptyRule });
      toast.success(t('fc_gov_saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || t('fc_gov_no_data'));
    }
  };

  const remove = async (id: string) => {
    try {
      await api.delete(`/finance/driver-cost-rules/${id}`);
      load();
    } catch {
      toast.error(t('fc_gov_no_data'));
    }
  };

  const compute = async () => {
    if (!driverId) return;
    setComputing(true);
    try {
      const params = new URLSearchParams({ driverId, date: from });
      Object.entries(usage).forEach(([k, v]) => { if (v !== '') params.set(k, v); });
      const res = await api.get(`/finance/driver-cost?${params.toString()}`);
      setResult(res.data);
    } catch {
      setResult(null);
    } finally {
      setComputing(false);
    }
  };

  const cost = result?.cost;

  return (
    <div className="space-y-6">
      <FinanceCard
        title={<span className="flex items-center gap-2"><Euro className="h-4 w-4 text-primary" />{t('fc_driver_compute')}</span>}
        subtitle={`${from} → ${to}`}
        accent="bg-gradient-to-r from-primary to-orange-400"
      >
        <div className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{t('fc_driver_driver')}
            <input className={input} value={driverId} onChange={e => setDriverId(e.target.value)} placeholder="UUID" />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{t('fc_driver_days')}
            <input className={input} type="number" value={usage.workDays} onChange={e => setUsage({ ...usage, workDays: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{t('fc_driver_hours')}
            <input className={input} type="number" value={usage.hours} onChange={e => setUsage({ ...usage, hours: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{t('fc_driver_km')}
            <input className={input} type="number" value={usage.km} onChange={e => setUsage({ ...usage, km: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{t('fc_driver_overtime')}
            <input className={input} type="number" value={usage.overtimeHours} onChange={e => setUsage({ ...usage, overtimeHours: e.target.value })} />
          </label>
        </div>
        <div className="flex justify-end border-t border-border/60 p-4">
          <button className={btn} disabled={!driverId || computing} onClick={compute}>{t('fc_driver_compute')}</button>
        </div>
        {result && !result.available && (
          <p className="px-4 pb-4 text-[11px] font-semibold text-error">{t('fc_driver_missing')}: {translateMissing(tm, result.missingFields)}</p>
        )}
        {cost && (
          <>
            <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-3 xl:grid-cols-6">
              <Metric label={t('fc_driver_gross')} value={cost.grossMonthly === null ? '—' : fmtMoney(cost.grossMonthly)} />
              <Metric label={t('fc_driver_total')} value={cost.totalMonthly === null ? '—' : fmtMoney(cost.totalMonthly)} tone="success" />
              <Metric label={t('fc_driver_per_day')} value={cost.costPerWorkday === null ? '—' : fmtMoney(cost.costPerWorkday)} />
              <Metric label={t('fc_driver_per_hour')} value={cost.costPerHour === null ? '—' : fmtMoney(cost.costPerHour)} />
              <Metric label={t('fc_driver_per_km')} value={cost.costPerKm === null ? '—' : fmtMoney(cost.costPerKm)} />
              <Metric label={t('fc_driver_missing')} value={translateMissing(tm, cost.missingFields)} />
            </div>
            <p className="px-4 pb-4 text-[11px] font-semibold text-text-secondary">{cost.formula}</p>
          </>
        )}
      </FinanceCard>

      <FinanceCard title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-emerald-500" />{t('fc_driver_rules')}</span>} accent="bg-gradient-to-r from-emerald-500 to-teal-400">
        <div className="grid gap-3 border-b border-border/60 p-4 sm:grid-cols-3 lg:grid-cols-4">
          {([
            ['label', t('fc_driver_label')], ['driverId', t('fc_driver_driver')],
            ['validFrom', t('fc_driver_from')], ['validTo', t('fc_driver_to')],
            ['grossMonthly', t('fc_driver_gross')], ['employerSocialPct', t('fc_driver_social')],
            ['pensionPct', t('fc_driver_pension')], ['holidayAllowancePct', t('fc_driver_holiday')],
            ['overtimeMultiplier', t('fc_driver_overtime_mult')], ['perDiemPerDay', t('fc_driver_perdiem')],
            ['otherMonthly', t('fc_driver_other')], ['source', t('fc_driver_source')],
          ] as const).map(([key, label]) => (
            <label key={key} className="text-[11px] font-bold text-text-secondary">
              {label}
              <input
                className={input}
                type={key === 'validFrom' || key === 'validTo' ? 'date' : key === 'label' || key === 'driverId' || key === 'source' ? 'text' : 'number'}
                value={(rule as any)[key]}
                onChange={e => setRule({ ...rule, [key]: e.target.value })}
              />
            </label>
          ))}
          <div className="flex items-end">
            <button className={btn} disabled={!rule.label || !rule.validFrom} onClick={save}>{t('fc_driver_add')}</button>
          </div>
        </div>
        <PanelState loading={loading} error={null} empty={!loading && rules.length === 0} />
        {rules.length > 0 && (
          <ReportTable
            dense
            maxHeight={360}
            columns={[
              { key: 'label', label: t('fc_driver_label') },
              { key: 'validFrom', label: t('fc_driver_from'), type: 'date' },
              { key: 'validTo', label: t('fc_driver_to'), type: 'date' },
              { key: 'currency', label: t('fc_driver_currency') },
              { key: 'grossMonthly', label: t('fc_driver_gross'), align: 'right', type: 'currency' },
              { key: 'employerSocialPct', label: t('fc_driver_social'), align: 'right', type: 'percent' },
              { key: 'pensionPct', label: t('fc_driver_pension'), align: 'right', type: 'percent' },
              { key: 'holidayAllowancePct', label: t('fc_driver_holiday'), align: 'right', type: 'percent' },
              { key: 'perDiemPerDay', label: t('fc_driver_perdiem'), align: 'right', type: 'currency' },
              {
                key: 'actions', label: '', render: (_v: any, row: any) => (
                  <button className="text-error hover:opacity-80" onClick={() => remove(row.id)} aria-label="delete">
                    <Trash2 className="h-4 w-4" />
                  </button>
                ),
              },
            ]}
            rows={rules}
          />
        )}
      </FinanceCard>
    </div>
  );
}
