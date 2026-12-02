import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeEuro, Landmark, Route, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import ReportTable from '../analytics/ReportTable';
import CustomSelect from '../CustomSelect';
import { fmtMoney, fmtNumber } from '../../lib/format';
import { FinanceCard, Metric, PanelState, type FinancePanelProps } from './shared';
import { MISSING_FIELDS, RATES, translateMissing, useCompactT } from '../../lib/financeExtraI18n';

const input = 'w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] text-text outline-none focus:border-primary/50';
const btn = 'rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50';
const CURRENCIES = ['EUR', 'RON', 'USD', 'GBP', 'PLN', 'HUF'];

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Dated VAT rates, FX rates and official road-charging tariffs. Everything is
 * entered by hand from its source; nothing here estimates or back-fills a rate.
 */
export default function RatesPanel({ from: _from, to: _to }: FinancePanelProps) {
  const { t } = useTranslation();
  const tc = useCompactT(RATES);
  const tm = useCompactT(MISSING_FIELDS);

  const [vatRules, setVatRules] = useState<any[]>([]);
  const [fxRules, setFxRules] = useState<any[]>([]);
  const [tollRules, setTollRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const [vat, setVat] = useState({
    country: 'RO', operationType: 'transport', rate: '', reverseCharge: false,
    deductiblePct: '', validFrom: today(), validTo: '', source: '', zeroRatedReason: '',
  });
  const [fx, setFx] = useState({ base: 'EUR', quote: 'RON', rate: '', validFrom: today(), source: '' });
  const [toll, setToll] = useState({
    country: 'DE', systemName: '', chargingBasis: 'distance', amountPerKm: '', amountPerDay: '',
    amount: '', currency: 'EUR', effectiveFrom: today(), officialUrl: '', operatorName: '', requirements: '',
  });

  const [convert, setConvert] = useState({ from: 'EUR', to: 'RON', amount: '', date: today() });
  const [convertResult, setConvertResult] = useState<any>(null);
  const [tollCheck, setTollCheck] = useState({ country: 'DE', date: today(), km: '', days: '' });
  const [tollResult, setTollResult] = useState<any>(null);

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/finance/vat-rules'),
      api.get('/finance/fx-rates'),
      api.get('/finance/toll-rules'),
    ]).then(([v, f, r]) => {
      setVatRules(v.data || []);
      setFxRules(f.data || []);
      setTollRules(r.data || []);
    }).catch(() => toast.error(tc('error')))
      .finally(() => setLoading(false));
  };

  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const num = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));

  const saveVat = async () => {
    setSaving('vat');
    try {
      await api.post('/finance/vat-rules', {
        ...vat,
        rate: num(vat.rate),
        deductiblePct: num(vat.deductiblePct),
        validTo: vat.validTo || null,
        zeroRatedReason: vat.zeroRatedReason || undefined,
      });
      toast.success(tc('saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || tc('error'));
    } finally {
      setSaving(null);
    }
  };

  const saveFx = async () => {
    setSaving('fx');
    try {
      await api.post('/finance/fx-rates', { ...fx, rate: num(fx.rate) });
      toast.success(tc('saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || tc('error'));
    } finally {
      setSaving(null);
    }
  };

  const saveToll = async () => {
    setSaving('toll');
    try {
      await api.post('/finance/toll-rules', {
        ...toll,
        amountPerKm: num(toll.amountPerKm),
        amountPerDay: num(toll.amountPerDay),
        amount: num(toll.amount),
        effectiveFrom: toll.effectiveFrom || null,
      });
      toast.success(tc('saved'));
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || tc('error'));
    } finally {
      setSaving(null);
    }
  };

  const runConvert = async () => {
    try {
      const params = new URLSearchParams({
        from: convert.from, to: convert.to, date: convert.date, amount: convert.amount || '0',
      });
      const res = await api.get(`/finance/fx-convert?${params.toString()}`);
      setConvertResult(res.data);
    } catch {
      setConvertResult(null);
      toast.error(tc('error'));
    }
  };

  const runTollCheck = async () => {
    try {
      const params = new URLSearchParams({ country: tollCheck.country, date: tollCheck.date });
      if (tollCheck.km !== '') params.set('km', tollCheck.km);
      if (tollCheck.days !== '') params.set('days', tollCheck.days);
      const res = await api.get(`/finance/toll?${params.toString()}`);
      setTollResult(res.data);
    } catch {
      setTollResult(null);
      toast.error(tc('error'));
    }
  };

  const tollBasisLabel = (value: any) => {
    const key = String(value || '').toLowerCase();
    if (key === 'distance') return tc('basis_distance');
    if (key === 'distance_time') return tc('basis_distance_time');
    if (key === 'time') return tc('basis_time');
    if (key === 'fixed') return tc('basis_fixed');
    if (key === 'network_concession') return tc('basis_network');
    if (key === 'none') return tc('basis_none');
    if (key === 'mixed') return tc('basis_mixed');
    return value || '—';
  };

  const tollTariffLabel = (row: any) => {
    const tariff = row.tariff || {};
    if (tariff.amountPerKm != null) return `${fmtMoney(tariff.amountPerKm)} / km`;
    if (tariff.amountPerDay != null) return `${fmtMoney(tariff.amountPerDay)} / min`;
    if (tariff.amount != null) return fmtMoney(tariff.amount);
    return tc('tariff_missing');
  };

  return (
    <div className="space-y-6">
      <p className="text-[11px] font-semibold text-text-secondary">{tc('rates_hint')}</p>

      {/* ------------------------------------------------------------------ VAT */}
      <FinanceCard
        title={<span className="flex items-center gap-2"><BadgeEuro className="h-4 w-4 text-primary" />{tc('vat_section')}</span>}
        subtitle={tc('vat_hint')}
        accent="bg-gradient-to-r from-primary to-orange-400"
      >
        <div className="grid gap-3 border-b border-border/60 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-text-secondary">{tc('country')}
            <input className={input} maxLength={2} value={vat.country}
              onChange={e => setVat({ ...vat, country: e.target.value.toUpperCase() })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('operation')}
            <CustomSelect
              value={vat.operationType}
              onChange={val => setVat({ ...vat, operationType: val })}
              options={[
                { value: 'transport', label: tc('op_transport') },
                { value: 'freight', label: tc('op_freight') },
                { value: 'other', label: tc('op_other') },
              ]}
            />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('rate_pct')}
            <input className={input} type="number" step="0.01" value={vat.rate}
              onChange={e => setVat({ ...vat, rate: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('deductible_pct')}
            <input className={input} type="number" step="0.01" value={vat.deductiblePct}
              onChange={e => setVat({ ...vat, deductiblePct: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('valid_from')}
            <input className={input} type="date" value={vat.validFrom}
              onChange={e => setVat({ ...vat, validFrom: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('valid_to')}
            <input className={input} type="date" value={vat.validTo}
              onChange={e => setVat({ ...vat, validTo: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 text-[11px] font-bold text-text-secondary">
            <input type="checkbox" checked={vat.reverseCharge}
              onChange={e => setVat({ ...vat, reverseCharge: e.target.checked })} />
            {tc('reverse_charge')}
          </label>
          {Number(vat.rate) === 0 && !vat.reverseCharge && (
            <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{tc('zero_reason')}
              <input className={input} value={vat.zeroRatedReason}
                onChange={e => setVat({ ...vat, zeroRatedReason: e.target.value })} />
            </label>
          )}
          <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{tc('source')}
            <input className={input} value={vat.source}
              onChange={e => setVat({ ...vat, source: e.target.value })} />
          </label>
          <div className="flex items-end">
            <button className={btn} onClick={saveVat}
              disabled={saving === 'vat' || vat.rate === '' || !vat.country || !vat.validFrom}>
              {tc('add')}
            </button>
          </div>
        </div>
        <PanelState loading={loading} error={null} empty={!loading && vatRules.length === 0} />
        {vatRules.length > 0 && (
          <ReportTable
            dense
            maxHeight={300}
            columns={[
              { key: 'country', label: tc('country') },
              { key: 'operationType', label: tc('operation') },
              { key: 'rate', label: tc('rate_pct'), align: 'right', type: 'number' },
              { key: 'reverseCharge', label: tc('reverse_charge'), render: (v: any) => (v ? '✓' : '—') },
              { key: 'deductiblePct', label: tc('deductible_pct'), align: 'right', type: 'percent' },
              { key: 'validFrom', label: tc('valid_from'), type: 'date' },
              { key: 'validTo', label: tc('valid_to'), type: 'date' },
              { key: 'source', label: tc('source') },
            ]}
            rows={vatRules}
          />
        )}
      </FinanceCard>

      {/* ------------------------------------------------------------------- FX */}
      <FinanceCard
        title={<span className="flex items-center gap-2"><Landmark className="h-4 w-4 text-cyan-500" />{tc('fx_section')}</span>}
        subtitle={tc('fx_hint')}
        accent="bg-gradient-to-r from-cyan-500 to-sky-400"
      >
        <div className="grid gap-3 border-b border-border/60 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-text-secondary">{tc('base')}
            <CustomSelect value={fx.base} onChange={val => setFx({ ...fx, base: val })}
              options={CURRENCIES.map(c => ({ value: c, label: c }))} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('quote_currency')}
            <CustomSelect value={fx.quote} onChange={val => setFx({ ...fx, quote: val })}
              options={CURRENCIES.map(c => ({ value: c, label: c }))} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('fx_rate')}
            <input className={input} type="number" step="0.000001" value={fx.rate}
              onChange={e => setFx({ ...fx, rate: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('valid_from')}
            <input className={input} type="date" value={fx.validFrom}
              onChange={e => setFx({ ...fx, validFrom: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{tc('source')}
            <input className={input} value={fx.source} onChange={e => setFx({ ...fx, source: e.target.value })} />
          </label>
          <div className="flex items-end">
            <button className={btn} onClick={saveFx} disabled={saving === 'fx' || fx.rate === '' || fx.base === fx.quote}>
              {tc('add')}
            </button>
          </div>
        </div>
        <PanelState loading={loading} error={null} empty={!loading && fxRules.length === 0} />
        {fxRules.length > 0 && (
          <ReportTable
            dense
            maxHeight={300}
            columns={[
              { key: 'base', label: tc('base') },
              { key: 'quote', label: tc('quote_currency') },
              { key: 'rate', label: tc('fx_rate'), align: 'right', type: 'number' },
              { key: 'validFrom', label: tc('valid_from'), type: 'date' },
              { key: 'source', label: tc('source') },
            ]}
            rows={fxRules}
          />
        )}

        <div className="grid gap-3 border-t border-border/60 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-text-secondary">{tc('base')}
            <CustomSelect value={convert.from} onChange={val => setConvert({ ...convert, from: val })}
              options={CURRENCIES.map(c => ({ value: c, label: c }))} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('quote_currency')}
            <CustomSelect value={convert.to} onChange={val => setConvert({ ...convert, to: val })}
              options={CURRENCIES.map(c => ({ value: c, label: c }))} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('amount')}
            <input className={input} type="number" step="0.01" value={convert.amount}
              onChange={e => setConvert({ ...convert, amount: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('date')}
            <input className={input} type="date" value={convert.date}
              onChange={e => setConvert({ ...convert, date: e.target.value })} />
          </label>
          <div className="flex items-end">
            <button className={`${btn} inline-flex items-center gap-1.5`} onClick={runConvert} disabled={convert.from === convert.to}>
              {tc('fx_check')} <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {convertResult && (
            <Metric
              label={tc('converted')}
              value={convertResult.available ? fmtMoney(convertResult.converted) : tc('unavailable')}
              hint={convertResult.available ? `1 ${convert.from} = ${fmtNumber(convertResult.rate, 4)} ${convert.to}` : undefined}
            />
          )}
        </div>
      </FinanceCard>

      {/* ----------------------------------------------------------------- TOLL */}
      <FinanceCard
        title={<span className="flex items-center gap-2"><Route className="h-4 w-4 text-indigo-500" />{tc('toll_section')}</span>}
        subtitle={tc('toll_hint')}
        accent="bg-gradient-to-r from-indigo-500 to-violet-400"
      >
        <div className="grid gap-3 border-b border-border/60 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-text-secondary">{tc('country')}
            <input className={input} maxLength={2} value={toll.country}
              onChange={e => setToll({ ...toll, country: e.target.value.toUpperCase() })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('system')}
            <input className={input} value={toll.systemName}
              onChange={e => setToll({ ...toll, systemName: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('basis')}
            <CustomSelect value={toll.chargingBasis} onChange={val => setToll({ ...toll, chargingBasis: val })}
              options={[
                { value: 'distance', label: tc('basis_distance') },
                { value: 'distance_time', label: tc('basis_distance_time') },
                { value: 'time', label: tc('basis_time') },
                { value: 'fixed', label: tc('basis_fixed') },
                { value: 'network_concession', label: tc('basis_network') },
                { value: 'mixed', label: tc('basis_mixed') },
                { value: 'none', label: tc('basis_none') },
              ]} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('operator')}
            <input className={input} value={toll.operatorName}
              onChange={e => setToll({ ...toll, operatorName: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('effective_from')}
            <input className={input} type="date" value={toll.effectiveFrom}
              onChange={e => setToll({ ...toll, effectiveFrom: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('currency')}
            <CustomSelect value={toll.currency} onChange={val => setToll({ ...toll, currency: val })}
              options={CURRENCIES.map(c => ({ value: c, label: c }))} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('amount_per_km')}
            <input className={input} type="number" step="0.0001" value={toll.amountPerKm}
              onChange={e => setToll({ ...toll, amountPerKm: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('amount_per_day')}
            <input className={input} type="number" step="0.01" value={toll.amountPerDay}
              onChange={e => setToll({ ...toll, amountPerDay: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('fixed_amount')}
            <input className={input} type="number" step="0.01" value={toll.amount}
              onChange={e => setToll({ ...toll, amount: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary sm:col-span-2">{tc('official_url')}
            <input className={input} value={toll.officialUrl}
              onChange={e => setToll({ ...toll, officialUrl: e.target.value })} />
          </label>
          <div className="flex items-end">
            <button className={btn} onClick={saveToll}
              disabled={saving === 'toll' || !toll.country || !toll.systemName || !toll.officialUrl}>
              {tc('add')}
            </button>
          </div>
        </div>

        <PanelState loading={loading} error={null} empty={!loading && tollRules.length === 0} />
        {tollRules.length > 0 && (
          <ReportTable
            dense
            maxHeight={320}
            columns={[
              { key: 'countryCode', label: tc('country') },
              { key: 'systemName', label: tc('system') },
              { key: 'chargingBasis', label: tc('basis'), render: (v: any) => tollBasisLabel(v) },
              { key: 'tariff', label: tc('estimated_amount'), render: (_v: any, row: any) => tollTariffLabel(row) },
              { key: 'operatorName', label: tc('operator') },
              { key: 'effectiveFrom', label: tc('effective_from'), type: 'date' },
              {
                key: 'officialUrl', label: tc('official_url'), render: (v: any) => (v
                  ? <a href={v} target="_blank" rel="noreferrer" className="text-primary hover:underline">↗</a>
                  : '—'),
              },
            ]}
            rows={tollRules}
          />
        )}
        <p className="border-t border-border/60 px-4 py-2 text-[10px] font-semibold text-text-muted">{tc('toll_list_hint')}</p>

        <div className="grid gap-3 border-t border-border/60 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-text-secondary">{tc('country')}
            <input className={input} maxLength={2} value={tollCheck.country}
              onChange={e => setTollCheck({ ...tollCheck, country: e.target.value.toUpperCase() })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('date')}
            <input className={input} type="date" value={tollCheck.date}
              onChange={e => setTollCheck({ ...tollCheck, date: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('km')}
            <input className={input} type="number" value={tollCheck.km}
              onChange={e => setTollCheck({ ...tollCheck, km: e.target.value })} />
          </label>
          <label className="text-[11px] font-bold text-text-secondary">{tc('days')}
            <input className={input} type="number" value={tollCheck.days}
              onChange={e => setTollCheck({ ...tollCheck, days: e.target.value })} />
          </label>
          <div className="flex items-end">
            <button className={btn} onClick={runTollCheck}>{tc('check_toll')}</button>
          </div>
          {tollResult && (
            <Metric
              label={tc('estimated_amount')}
              value={tollResult.available ? fmtMoney(tollResult.amount) : tc('unavailable')}
              hint={tollResult.available
                ? `${tollResult.system || ''}${tollResult.ratePerKm != null ? ` · ${fmtMoney(tollResult.ratePerKm)}/km` : ''}`
                : translateMissing(tm, tollResult.missingFields)}
            />
          )}
        </div>
      </FinanceCard>
    </div>
  );
}
