import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import ReportTable from '../analytics/ReportTable';
import type { ReportColumn } from '../analytics/ReportTable';
import { fmtNumber } from '../../lib/format';
import { FinanceCard, Metric, PanelState, useFinanceData, type FinancePanelProps } from './shared';

const SEVERITY_ICON: Record<string, any> = {
  high: AlertCircle,
  medium: AlertTriangle,
  low: Info,
};

export default function ReconciliationPanel({ from, to }: FinancePanelProps) {
  const { t } = useTranslation();
  const { data, loading, error } = useFinanceData<any>('/finance/reconciliation', { from, to });

  const rows = useMemo(() => (data?.issues || []).map((i: any) => {
    const key = `fc_rec_${i.code}`;
    const label = t(key, i.params || {});
    return {
      ...i,
      severityLabel: t(i.severity === 'high' ? 'fc_severity_high' : i.severity === 'medium' ? 'fc_severity_medium' : 'fc_severity_low'),
      entityLabel: i.entity || '—',
      referenceLabel: i.reference || '—',
      message: label === key ? i.code : label,
      amount: i.amount,
    };
  }), [data, t]);

  const summary = data?.summary || {};
  const bySeverity = summary.bySeverity || {};

  const columns: ReportColumn[] = [
    { key: 'severityLabel', label: t('fc_issue') },
    { key: 'message', label: t('fc_reference') },
    { key: 'entityLabel', label: t('fc_entity') },
    { key: 'referenceLabel', label: t('fc_trip') },
    { key: 'amount', label: t('fc_amount'), align: 'right', type: 'currency' },
  ];

  return (
    <div className="space-y-6">
      <FinanceCard
        title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" />{t('fc_rec_title')}</span>}
        subtitle={t('fc_rec_hint')}
        accent="bg-gradient-to-r from-emerald-500 to-teal-400"
      >
        <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
          <Metric label={t('fc_issues')} value={fmtNumber(summary.total || 0)} />
          <Metric label={t('fc_severity_high')} value={fmtNumber(bySeverity.high || 0)} tone={(bySeverity.high || 0) > 0 ? 'error' : 'success'} />
          <Metric label={t('fc_severity_medium')} value={fmtNumber(bySeverity.medium || 0)} />
          <Metric label={t('fc_severity_low')} value={fmtNumber(bySeverity.low || 0)} />
        </div>

        {data?.states?.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-4 py-2.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-text-secondary">{t('fc_issue_states')}:</span>
            {data.states.map((s: string) => (
              <span key={s} className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-bold text-text-secondary">
                {t(
                  s === 'estimated' ? 'fc_state_estimated'
                    : s === 'actual' ? 'fc_state_actual'
                      : s === 'partially_reconciled' ? 'fc_state_partial'
                        : s === 'reconciled' ? 'fc_state_reconciled' : 'fc_state_disputed',
                )}
              </span>
            ))}
          </div>
        )}

        <PanelState loading={loading} error={error} />

        {!loading && !error && rows.length === 0 && (
          <div className="flex flex-col items-center gap-1.5 py-10 text-center">
            <ShieldCheck className="h-6 w-6 text-emerald-500" />
            <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">{t('fc_no_issues')}</p>
          </div>
        )}

        {rows.length > 0 && (
          <div className="divide-y divide-border/40">
            {rows.map((r, idx) => {
              const Icon = SEVERITY_ICON[r.severity] || Info;
              return (
                <div key={`${r.code}-${r.entityId || idx}`} className="flex items-start gap-3 px-4 py-2.5">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${
                    r.severity === 'high' ? 'text-error' : r.severity === 'medium' ? 'text-warning' : 'text-text-secondary'
                  }`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-text">{r.message}</p>
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                      {r.severityLabel} · {r.entityLabel} {r.referenceLabel !== '—' ? `· ${r.referenceLabel}` : ''}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </FinanceCard>

      {rows.length > 0 && (
        <FinanceCard title={t('fc_issues')} accent="bg-gradient-to-r from-error to-orange-400">
          <ReportTable columns={columns} rows={rows} />
        </FinanceCard>
      )}
    </div>
  );
}
