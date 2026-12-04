import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api from '../lib/api';
import { useDialogKeyboard } from '../hooks/useDialogKeyboard';
import { useQuoteRequestT } from '../lib/quoteRequestI18n';
import AddressAutocomplete from './AddressAutocomplete';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** The list must be reloaded after a successful save. */
  onCreated: () => void;
}

const EMPTY_FORM = {
  companyName: '',
  contactPerson: '',
  phone: '',
  email: '',
  loadingLocation: '',
  unloadingLocation: '',
  loadingDate: '',
  unloadingDate: '',
  cargoType: '',
  cargoWeightKg: '',
  numberOfPallets: '',
  cargoVolumeM3: '',
  distanceKm: '',
  isUrgent: false,
  notes: '',
};

/**
 * Manual quote request. The public website form creates these records for
 * visitors; this dialog lets a dispatcher record the same request for a client
 * who asks by phone or e-mail, so it can be priced and turned into an offer
 * PDF exactly like a website request.
 */
export default function QuoteRequestModal({ isOpen, onClose, onCreated }: Props) {
  const t = useQuoteRequestT();
  const { i18n } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(isOpen, dialogRef);

  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY_FORM);
    setError('');
    setBusy(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const set = (key: keyof typeof EMPTY_FORM, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async () => {
    const companyName = form.companyName.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    const loading = form.loadingLocation.trim();
    const unloading = form.unloadingLocation.trim();
    if (!companyName || !phone || !email || !loading || !unloading) {
      setError(t('err_required'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(t('err_email'));
      return;
    }

    setBusy(true);
    setError('');
    try {
      // The offer can only be priced when the request carries a distance, so it
      // is resolved here when the dispatcher did not type one. A routing
      // failure does not block the request: it is saved without a distance and
      // can be priced after the addresses are checked.
      let distanceKm: number | null = Number(form.distanceKm) > 0 ? Number(form.distanceKm) : null;
      if (distanceKm === null) {
        try {
          const routeRes = await api.post('/routing/calculate', {
            originAddress: loading,
            destAddress: unloading,
            weightKg: Number(form.cargoWeightKg) > 0 ? Number(form.cargoWeightKg) : 40000,
            heightCm: 400,
            lengthCm: 1360,
          });
          const km = Number(routeRes.data?.distanceKm);
          if (km > 0) distanceKm = km;
        } catch {
          distanceKm = null;
        }
      }

      await api.post('/quotes', {
        companyName,
        contactPerson: form.contactPerson.trim() || null,
        phone,
        email,
        loadingLocation: loading,
        unloadingLocation: unloading,
        loadingDate: form.loadingDate || null,
        unloadingDate: form.unloadingDate || null,
        cargoType: form.cargoType.trim() || null,
        cargoWeightKg: form.cargoWeightKg || null,
        numberOfPallets: form.numberOfPallets || null,
        cargoVolumeM3: form.cargoVolumeM3 || null,
        distanceKm: distanceKm !== null ? String(distanceKm) : null,
        isUrgent: form.isUrgent,
        notes: form.notes.trim() || null,
        quoteLanguage: (i18n.language || 'ro').substring(0, 2).toLowerCase(),
      });
      toast.success(t('created'));
      onCreated();
      onClose();
    } catch (e) {
      console.error('Failed to create quote request', e);
      setError(t('err_create'));
    } finally {
      setBusy(false);
    }
  };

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
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-text">{t('new_quote')}</h3>
              <p className="text-xs text-text-secondary mt-0.5">{t('new_quote_hint')}</p>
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

        <div className="px-5 py-4 overflow-y-auto custom-scrollbar space-y-4 min-h-0">
          <div>
            <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-text-secondary">{t('client_section')}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('company')} *</span>
                <input
                  data-autofocus
                  value={form.companyName}
                  onChange={(e) => set('companyName', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('contact_person')}</span>
                <input
                  value={form.contactPerson}
                  onChange={(e) => set('contactPerson', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('phone')} *</span>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => set('phone', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('email')} *</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => set('email', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-text-secondary">{t('route_section')}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('loading')} *</span>
                <AddressAutocomplete value={form.loadingLocation} onChange={(v) => set('loadingLocation', v)} placeholder={t('loading')} />
              </div>
              <div>
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('unloading')} *</span>
                <AddressAutocomplete value={form.unloadingLocation} onChange={(v) => set('unloadingLocation', v)} placeholder={t('unloading')} />
              </div>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('loading_date')}</span>
                <input
                  type="date"
                  value={form.loadingDate}
                  onChange={(e) => set('loadingDate', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('unloading_date')}</span>
                <input
                  type="date"
                  value={form.unloadingDate}
                  onChange={(e) => set('unloadingDate', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('distance')}</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.distanceKm}
                  onChange={(e) => set('distanceKm', e.target.value)}
                  placeholder={t('distance_hint')}
                  className="input w-full text-sm"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-text-secondary">{t('cargo_section')}</div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('cargo_type')}</span>
                <input
                  value={form.cargoType}
                  onChange={(e) => set('cargoType', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('weight')}</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.cargoWeightKg}
                  onChange={(e) => set('cargoWeightKg', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('pallets')}</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.numberOfPallets}
                  onChange={(e) => set('numberOfPallets', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('volume')}</span>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={form.cargoVolumeM3}
                  onChange={(e) => set('cargoVolumeM3', e.target.value)}
                  className="input w-full text-sm"
                />
              </label>
              <label className="flex items-end gap-1.5 pb-2 text-xs font-semibold text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={form.isUrgent}
                  onChange={(e) => set('isUrgent', e.target.checked)}
                />
                {t('urgent')}
              </label>
              <label className="block col-span-2 md:col-span-3">
                <span className="block text-[11px] font-bold text-text-secondary mb-1 uppercase tracking-wider">{t('notes')}</span>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  className="input w-full text-sm resize-none"
                />
              </label>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs font-semibold text-error bg-error/10 border border-error/20 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-surface/40 flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-3 py-2 text-xs font-bold">
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="btn-primary px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            {busy ? t('creating') : t('create')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null;
}
