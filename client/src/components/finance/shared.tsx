import { ReactNode, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoaderCircle, AlertTriangle } from 'lucide-react';
import api from '../../lib/api';

export interface FinancePanelProps {
  from: string;
  to: string;
}

/**
 * Loads one finance endpoint for the selected period. The backend is the only
 * authority for the numbers; this hook never post-processes money.
 */
export function useFinanceData<T>(path: string, { from, to }: FinancePanelProps) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ from, to });
    api.get(`${path}?${params.toString()}`)
      .then(res => setData(res.data))
      .catch(() => setError('error'))
      .finally(() => setLoading(false));
  }, [path, from, to]);

  useEffect(() => { load(); }, [load]);

  return { data, loading, error, reload: load };
}

export function FinanceCard({
  title, subtitle, children, actions, accent = 'bg-primary',
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  accent?: string;
}) {
  return (
    <section className="card !p-0 overflow-hidden border border-border/60">
      <div className="relative">
        <div className={`absolute inset-x-0 top-0 h-1 ${accent}`} />
        <div className="flex flex-col gap-2 border-b border-border/60 bg-surface/30 p-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-text">{title}</h3>
            {subtitle && <p className="mt-0.5 text-[11px] font-medium text-text-secondary">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function PanelState({ loading, error, empty }: { loading: boolean; error: string | null; empty?: boolean }) {
  const { t } = useTranslation();
  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-text-secondary">
        <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
        {t('fc_loading')}
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <AlertTriangle className="h-5 w-5 text-error" />
        <p className="text-sm font-semibold text-error">{t('fc_error')}</p>
      </div>
    );
  }
  if (empty) {
    return (
      <div className="flex flex-col items-center gap-1 py-10 text-center">
        <p className="text-sm font-bold text-text-secondary">{t('fc_no_data')}</p>
        <p className="text-xs text-text-muted">{t('fc_no_data_hint')}</p>
      </div>
    );
  }
  return null;
}

/** Small metric tile used inside a panel (not a KPI trend card). */
export function Metric({ label, value, hint, tone }: {
  label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: 'success' | 'error' | 'default';
}) {
  const color = tone === 'success' ? 'text-emerald-600 dark:text-emerald-400'
    : tone === 'error' ? 'text-error' : 'text-text';
  return (
    <div className="rounded-xl border border-border bg-surface/50 px-3 py-2">
      <p className="text-[10px] font-black uppercase tracking-wider text-text-secondary">{label}</p>
      <p className={`mt-0.5 text-sm font-black ${color}`}>{value}</p>
      {hint && <p className="text-[10px] font-medium text-text-muted">{hint}</p>}
    </div>
  );
}
