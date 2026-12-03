import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowRight, Banknote, Calculator, Clock, Fuel, Loader2, MapPin,
  Route as RouteIcon, Truck, UserRound, X,
} from 'lucide-react';
import api from '../../lib/api';
import { fmtMoney, fmtNumber } from '../../lib/format';
import { useDialogKeyboard } from '../../hooks/useDialogKeyboard';
import AddressAutocomplete from '../AddressAutocomplete';
import CustomSelect from '../CustomSelect';
import { MISSING_FIELDS, translateMissing, useCompactT } from '../../lib/financeExtraI18n';
import { useQuickCalcT } from '../../lib/quickCalcI18n';

export interface QuickCalcPrefill {
  pickupAddress: string;
  deliveryAddress: string;
  price: string;
  weightKg?: number;
  pallets?: number;
  adr?: boolean;
  notes?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onPrefill: (prefill: QuickCalcPrefill) => void;
}

interface CostEstimate {
  distanceKm: number;
  total: number | null;
  costComplete: boolean;
  costPerKm: number | null;
  missingFields: string[];
  components?: {
    fuel?: { value: number | null };
    vehicle?: { value: number | null };
    tolls?: { value: number | null };
    driver?: { value: number | null };
  };
  truck?: { plate?: string } | null;
}

interface ClientQuote {
  success?: boolean;
  recommendedPrice?: number;
  minEstimate?: number;
  maxEstimate?: number;
  marginPercent?: number;
}

interface CalcResult {
  distanceKm: number;
  durationText: string;
  tollCost: number | null;
  estimate: CostEstimate | null;
  quote: ClientQuote | null;
}

function moneyOrDash(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : fmtMoney(value);
}

function driverLabel(d: any): string {
  const first = String(d?.firstName || d?.user?.firstName || '').trim();
  const last = String(d?.lastName || d?.user?.lastName || '').trim();
  const full = `${first} ${last}`.trim();
  return full || String(d?.name || d?.user?.name || d?.email || '').trim() || d?.id;
}

export default function QuickQuoteCalculator({ isOpen, onClose, onPrefill }: Props) {
  const t = useQuickCalcT();
  const tm = useCompactT(MISSING_FIELDS);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(isOpen, dialogRef);

  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [pallets, setPallets] = useState('');
  // Optional manual distance: lets a dispatcher price a lane when the routing
  // provider is unavailable (tolls stay unknown, the cost is marked partial).
  const [manualDistance, setManualDistance] = useState('');
  const [manualToll, setManualToll] = useState('');
  // Margin used for the client price. Prefilled from the configured tariffs,
  // editable per calculation; the server applies it to the same pricing engine.
  const [marginPercent, setMarginPercent] = useState('');
  const [adr, setAdr] = useState(false);
  const [frigo, setFrigo] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [truckId, setTruckId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [trucks, setTrucks] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CalcResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    api.get('/trucks')
      .then((r) => setTrucks(Array.isArray(r.data) ? r.data : (r.data?.trucks || r.data?.data || [])))
      .catch(() => setTrucks([]));
    api.get('/drivers')
      .then((r) => setDrivers(Array.isArray(r.data) ? r.data : (r.data?.drivers || r.data?.data || [])))
      .catch(() => setDrivers([]));
    // Margin comes from the dated pricing rules (authenticated), not from the
    // public tariff, which no longer exposes internal margins.
    api.get('/pricing/rules')
      .then((r) => {
        const rule = (r.data?.rules || []).find((x: any) => x.key === 'default_margin_pct');
        const configured = Number(rule?.value);
        if (rule?.state === 'active' && Number.isFinite(configured)) setMarginPercent(String(configured));
      })
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const calculate = useCallback(async () => {
    const manualKm = Number(manualDistance);
    const hasManualDistance = manualKm > 0;
    if (!hasManualDistance && (!pickup.trim() || !dropoff.trim())) {
      setError(t('err_addresses'));
      return;
    }
    setLoading(true);
    setError('');
    setResult(null);
    try {
      let distanceKm = 0;
      let durationText = '';
      let tollCost: number | null = null;
      if (hasManualDistance) {
        distanceKm = manualKm;
      } else {
        const routeRes = await api.post('/routing/calculate', {
          originAddress: pickup.trim(),
          destAddress: dropoff.trim(),
          weightKg: Number(weightKg) > 0 ? Number(weightKg) : 40000,
          heightCm: 400,
          lengthCm: 1360,
        });
        if (routeRes.data?.error || !(Number(routeRes.data?.distanceKm) > 0)) {
          setError(t('err_calc'));
          return;
        }
        distanceKm = Number(routeRes.data.distanceKm);
        durationText = String(routeRes.data.durationText || '');
        const rawToll = Number(routeRes.data.tollCost);
        tollCost = Number.isFinite(rawToll) && rawToll > 0 ? rawToll : null;
      }
      // A manually entered toll keeps the internal cost complete when the
      // routing provider cannot return tolls; leave it empty when unknown.
      if (manualToll !== '') tollCost = Number(manualToll) || 0;

      const [estimateRes, quoteRes] = await Promise.allSettled([
        api.post('/finance/cost-estimate', {
          distanceKm,
          tollCost,
          truckId: truckId || undefined,
          driverId: driverId || undefined,
          targetMarginPercent: marginPercent === '' ? undefined : Number(marginPercent),
        }),
        api.post('/pricing/quote', {
          distanceKm,
          weightKg: Number(weightKg) > 0 ? Number(weightKg) : 5000,
          pallets: Number(pallets) > 0 ? Number(pallets) : 10,
          adr,
          frigo,
          urgent,
          profitMarginPercent: marginPercent === '' ? undefined : Number(marginPercent),
        }),
      ]);

      setResult({
        distanceKm,
        durationText,
        tollCost,
        estimate: estimateRes.status === 'fulfilled' ? estimateRes.value.data : null,
        quote: quoteRes.status === 'fulfilled' ? quoteRes.value.data : null,
      });
    } catch {
      setError(t('err_calc'));
    } finally {
      setLoading(false);
    }
  }, [pickup, dropoff, manualDistance, manualToll, weightKg, pallets, adr, frigo, urgent, marginPercent, truckId, driverId, t]);

  if (!isOpen) return null;

  const estimate = result?.estimate || null;
  const quote = result?.quote || null;
  // When the internal cost is complete the client price is derived from that
  // cost with a real margin (cost / (1 − margin)), from the same cost model.
  // Otherwise the tariff-based quote is used and labelled as such.
  const costPrice = estimate?.costComplete && Number(estimate?.recommendedPrice) > 0
    ? Number(estimate.recommendedPrice)
    : null;
  const effectivePrice = costPrice ?? (quote?.success && Number(quote?.recommendedPrice) > 0 ? Number(quote.recommendedPrice) : null);
  const priceBasis: 'cost' | 'tariff' | null = costPrice ? 'cost' : (effectivePrice ? 'tariff' : null);
  const priceReady = effectivePrice !== null;
  const effectiveMargin = costPrice ? Number(estimate?.targetMarginPercent) : (quote?.marginPercent ?? null);
  const effectiveMin = costPrice ? Number(estimate?.minPrice) : quote?.minEstimate;
  const effectiveMax = costPrice ? Number(estimate?.recommendedPrice) : quote?.maxEstimate;

  const handlePrefill = () => {
    if (!result || !priceReady) return;
    onPrefill({
      pickupAddress: pickup.trim(),
      deliveryAddress: dropoff.trim(),
      price: String(Math.round(Number(effectivePrice))),
      weightKg: Number(weightKg) > 0 ? Number(weightKg) : undefined,
      pallets: Number(pallets) > 0 ? Number(pallets) : undefined,
      adr: adr || undefined,
      notes: `${result.distanceKm} km · ${t('recommended')}: ${fmtMoney(effectivePrice)}`,
    });
  };

  const truckOptions = [
    { value: '', label: t('truck_none') },
    ...trucks.map((tr) => ({
      value: String(tr.id),
      label: String(tr.plateNumber || tr.plate || tr.licensePlate || tr.name || tr.id),
    })),
  ];
  const driverOptions = [
    { value: '', label: '—' },
    ...drivers.filter((d) => d && d.id).map((d) => ({ value: String(d.id), label: driverLabel(d) })),
  ];

  const content = (
    <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[90000] p-4 animate-in fade-in duration-150"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className="bg-card rounded-2xl w-full max-w-3xl max-h-[92vh] shadow-2xl border border-border flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-text">{t('title')}</h3>
              <p className="text-xs text-text-secondary mt-0.5">{t('hint')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title={t('close')}
            className="p-1.5 rounded-xl text-text-muted hover:text-text-primary hover:bg-surface transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto custom-scrollbar space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('pickup')}</label>
              <AddressAutocomplete value={pickup} onChange={setPickup} placeholder={t('pickup')} />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('delivery')}</label>
              <AddressAutocomplete value={dropoff} onChange={setDropoff} placeholder={t('delivery')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('weight')}</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="input w-full text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('pallets')}</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={pallets}
                  onChange={(e) => setPallets(e.target.value)}
                  className="input w-full text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('distance_manual')}</label>
              <input
                type="number"
                min="0"
                step="1"
                value={manualDistance}
                onChange={(e) => setManualDistance(e.target.value)}
                placeholder={t('distance_manual_hint')}
                className="input w-full text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('toll_manual')}</label>
              <input
                type="number"
                min="0"
                step="1"
                value={manualToll}
                onChange={(e) => setManualToll(e.target.value)}
                placeholder={t('toll_manual_hint')}
                className="input w-full text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('margin')}</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={marginPercent}
                onChange={(e) => setMarginPercent(e.target.value)}
                placeholder={t('margin_hint')}
                className="input w-full text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('truck')}</label>
              <CustomSelect value={truckId} onChange={setTruckId} options={truckOptions} />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('driver')}</label>
              <CustomSelect value={driverId} onChange={setDriverId} options={driverOptions} />
            </div>
            <div className="flex items-end gap-4 flex-wrap md:col-span-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary cursor-pointer">
                <input type="checkbox" className="checkbox" checked={adr} onChange={(e) => setAdr(e.target.checked)} />
                ADR
              </label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary cursor-pointer">
                <input type="checkbox" className="checkbox" checked={frigo} onChange={(e) => setFrigo(e.target.checked)} />
                Frigo
              </label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary cursor-pointer">
                <input type="checkbox" className="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
                {t('urgent')}
              </label>
              <button
                type="button"
                onClick={calculate}
                disabled={loading}
                className="btn-primary ml-auto flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calculator className="w-3.5 h-3.5" />}
                {loading ? t('calculating') : t('calculate')}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs font-semibold text-error bg-error/10 border border-error/20 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                <div className="bg-surface/60 border border-border rounded-xl px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
                    <RouteIcon className="w-3 h-3" /> {t('distance')}
                  </div>
                  <div className="text-sm font-black text-text mt-0.5">{fmtNumber(result.distanceKm)} km</div>
                </div>
                <div className="bg-surface/60 border border-border rounded-xl px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
                    <Clock className="w-3 h-3" /> {t('duration')}
                  </div>
                  <div className="text-sm font-black text-text mt-0.5">{result.durationText || '—'}</div>
                </div>
                <div className="bg-surface/60 border border-border rounded-xl px-3 py-2 col-span-2 md:col-span-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
                    <Banknote className="w-3 h-3" /> {t('tolls')}
                  </div>
                  <div className="text-sm font-black text-text mt-0.5">{moneyOrDash(result.tollCost)}</div>
                </div>
              </div>

              <div className="border border-border rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-surface/60 border-b border-border flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                    <Fuel className="w-3 h-3" /> {t('internal')}
                  </span>
                  {estimate?.truck?.plate && <span className="text-[10px] font-bold text-text-secondary">{estimate.truck.plate}</span>}
                </div>
                <div className="divide-y divide-border">
                  <div className="px-3 py-1.5 flex justify-between text-xs">
                    <span className="text-text-secondary">{t('fuel')}</span>
                    <span className="font-semibold text-text">{estimate?.components?.fuel?.value === null && estimate?.components?.fuel?.includedInRate
                      ? t('included')
                      : moneyOrDash(estimate?.components?.fuel?.value)}</span>
                  </div>
                  <div className="px-3 py-1.5 flex justify-between text-xs">
                    <span className="text-text-secondary">{t('vehicle')}</span>
                    <span className="font-semibold text-text">{moneyOrDash(estimate?.components?.vehicle?.value)}</span>
                  </div>
                  <div className="px-3 py-1.5 flex justify-between text-xs">
                    <span className="text-text-secondary flex items-center gap-1"><UserRound className="w-3 h-3" /> {t('driver')}</span>
                    <span className="font-semibold text-text">{moneyOrDash(estimate?.components?.driver?.value)}</span>
                  </div>
                  <div className="px-3 py-1.5 flex justify-between text-xs">
                    <span className="text-text-secondary">{t('tolls')}</span>
                    <span className="font-semibold text-text">{moneyOrDash(estimate?.components?.tolls?.value)}</span>
                  </div>
                  <div className="px-3 py-2 flex justify-between items-center bg-primary/5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-primary">{estimate?.costComplete ? t('total') : t('partial_total')}</span>
                    <span className="text-sm font-black text-primary">{moneyOrDash(estimate?.total)}</span>
                  </div>
                </div>
                {estimate && (!estimate.costComplete || estimate.total === null) && (
                  <p className="px-3 py-2 text-[11px] font-semibold text-warning bg-warning/10 border-t border-border flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      {t('incomplete')} {translateMissing(tm, estimate.missingFields)}
                    </span>
                  </p>
                )}
              </div>

              <div className="border border-emerald-500/30 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-emerald-500/10 border-b border-emerald-500/20 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Truck className="w-3 h-3" /> {t('client_price')}
                </div>
                {priceReady ? (
                  <div className="divide-y divide-border">
                    <div className="px-3 py-1.5 flex justify-between text-xs">
                      <span className="text-text-secondary">{costPrice ? t('break_even') : t('range')}</span>
                      <span className="font-semibold text-text">
                        {costPrice ? fmtMoney(effectiveMin) : `${fmtMoney(effectiveMin)} – ${fmtMoney(effectiveMax)}`}
                      </span>
                    </div>
                    <div className="px-3 py-2 flex justify-between items-center bg-emerald-500/10">
                      <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">{t('recommended')}</span>
                      <span className="text-base font-black text-emerald-700 dark:text-emerald-400">{fmtMoney(effectivePrice)}</span>
                    </div>
                    {Number.isFinite(Number(effectiveMargin)) && (
                      <div className="px-3 py-1.5 flex justify-between text-[11px] text-text-secondary">
                        <span>{t('margin_effective')}</span>
                        <span className="font-semibold text-text">{fmtNumber(effectiveMargin)}%</span>
                      </div>
                    )}
                    {priceBasis && (
                      <div className="px-3 py-1.5 flex justify-between gap-3 text-[11px] text-text-secondary">
                        <span>{t('basis')}</span>
                        <span className="text-right font-semibold text-text">{priceBasis === 'cost' ? t('basis_cost') : t('basis_tariff')}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="px-3 py-2 text-xs font-semibold text-text-secondary">{t('no_price')}</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-surface/40 flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-3 py-2 text-xs font-bold">
            {t('close')}
          </button>
          <button
            type="button"
            onClick={handlePrefill}
            disabled={!priceReady}
            className="btn-primary px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('create_order')}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null;
}
