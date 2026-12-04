import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Building2, ChevronDown, Loader2, Package, Plus, Route, UserRound, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api from '../lib/api';
import { useDialogKeyboard } from '../hooks/useDialogKeyboard';
import { useQuoteDialogT, useQuoteRequestT } from '../lib/quoteRequestI18n';
import AddressAutocomplete from './AddressAutocomplete';
import DateField from './dashboard/DateField';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** The list must be reloaded after a successful save. */
  onCreated: () => void;
}

interface ClientOption {
  id: string;
  name?: string;
  contactName?: string;
  contactEmail?: string;
  phone?: string;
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
 * Manual offer request. The public website creates these records for visitors;
 * this dialog lets a dispatcher record the same request for a client who asks
 * by phone or e-mail. The client can be picked from the TMS client list or
 * typed by hand, and only the route is required: the contact details can be
 * completed later, once the client answers.
 */
export default function QuoteRequestModal({ isOpen, onClose, onCreated }: Props) {
  const t = useQuoteRequestT();
  const td = useQuoteDialogT();
  const { i18n } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(isOpen, dialogRef);

  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientOpen, setClientOpen] = useState(false);
  const [pickedClient, setPickedClient] = useState<ClientOption | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY_FORM);
    setError('');
    setBusy(false);
    setPickedClient(null);
    setClientOpen(false);
  }, [isOpen]);

  // The client list is only needed while the dialog is open.
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    api.get('/clients')
      .then((res) => { if (alive) setClients(Array.isArray(res.data) ? res.data : []); })
      .catch(() => { if (alive) setClients([]); });
    return () => { alive = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clientOpen) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, clientOpen]);

  const matches = useMemo(() => {
    const needle = form.companyName.trim().toLowerCase();
    const list = needle
      ? clients.filter((c) => `${c.name || ''} ${c.contactName || ''} ${c.contactEmail || ''}`.toLowerCase().includes(needle))
      : clients;
    return list.slice(0, 8);
  }, [clients, form.companyName]);

  if (!isOpen) return null;

  const set = (key: keyof typeof EMPTY_FORM, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setClientName = (value: string) => {
    // Typing always means "a client I enter by hand" until a list entry is chosen.
    if (pickedClient && value !== pickedClient.name) setPickedClient(null);
    set('companyName', value);
    setClientOpen(true);
  };

  const pickClient = (client: ClientOption) => {
    setForm((prev) => ({
      ...prev,
      companyName: client.name || '',
      contactPerson: client.contactName || prev.contactPerson,
      phone: client.phone || prev.phone,
      email: client.contactEmail || prev.email,
    }));
    setPickedClient(client);
    setClientOpen(false);
  };

  const submit = async () => {
    const companyName = form.companyName.trim();
    const contactPerson = form.contactPerson.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    const loading = form.loadingLocation.trim();
    const unloading = form.unloadingLocation.trim();
    // Only the route is mandatory: a phone request is often taken before the
    // client's company details are known.
    if (!loading || !unloading) {
      setError(t('err_required'));
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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
        contactPerson: contactPerson || null,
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
        quoteLanguage: lang,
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
      className="fixed inset-0 z-[90000] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm animate-in fade-in duration-150 sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Plus className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-text">{t('new_quote')}</h3>
              <p className="mt-0.5 text-xs text-text-secondary">{t('new_quote_hint')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title={t('close')}
            className="shrink-0 rounded-xl p-1.5 text-text-muted transition-colors hover:bg-surface hover:text-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 custom-scrollbar">
          {/* Client: existing TMS client, or a new one typed by hand. */}
          <section>
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
              <UserRound className="h-3.5 w-3.5 text-primary" /> {t('client_section')}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="relative md:col-span-2">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  {t('company')}
                </span>
                <div className="relative">
                  <input
                    data-autofocus
                    value={form.companyName}
                    onChange={(e) => setClientName(e.target.value)}
                    onFocus={() => setClientOpen(true)}
                    onBlur={() => window.setTimeout(() => setClientOpen(false), 120)}
                    placeholder={td('client_picker_hint')}
                    autoComplete="off"
                    className="input w-full pr-9 text-sm"
                  />
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                </div>
                {pickedClient && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <Building2 className="h-3.5 w-3.5" />
                    {td('client_selected')}
                    <button
                      type="button"
                      onClick={() => { setPickedClient(null); set('companyName', ''); }}
                      className="ml-1 rounded px-1 text-text-muted hover:text-text"
                      title={td('client_clear')}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
                {clientOpen && (
                  <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-2xl">
                    <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-text-muted">
                      {td('client_picker')}
                    </div>
                    {matches.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-text-secondary">{td('no_client_match')}</div>
                    ) : matches.map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); pickClient(client); }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-bold text-text">{client.name || '—'}</span>
                          <span className="block truncate text-[10px] text-text-secondary">
                            {[client.contactName, client.contactEmail, client.phone].filter(Boolean).join(' · ') || '—'}
                          </span>
                        </span>
                      </button>
                    ))}
                    {form.companyName.trim() && (
                      <div className="mt-1 border-t border-border px-2 py-1.5 text-[10px] text-text-secondary">
                        {td('client_new')}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('contact_person')}</span>
                <input value={form.contactPerson} onChange={(e) => set('contactPerson', e.target.value)} className="input w-full text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  {t('phone')} <span className="font-medium normal-case tracking-normal text-text-muted">({td('optional')})</span>
                </span>
                <input type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} className="input w-full text-sm" />
              </label>
              <label className="block md:col-span-2">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  {t('email')} <span className="font-medium normal-case tracking-normal text-text-muted">({td('optional')})</span>
                </span>
                <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="input w-full text-sm" />
              </label>
            </div>
            <p className="mt-1.5 text-[11px] text-text-muted">{td('contact_hint')}</p>
          </section>

          <section>
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
              <Route className="h-3.5 w-3.5 text-primary" /> {t('route_section')}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('loading')} *</span>
                <AddressAutocomplete value={form.loadingLocation} onChange={(v) => set('loadingLocation', v)} placeholder={t('loading')} />
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('unloading')} *</span>
                <AddressAutocomplete value={form.unloadingLocation} onChange={(v) => set('unloadingLocation', v)} placeholder={t('unloading')} />
              </div>
              <DateField
                value={form.loadingDate}
                onChange={(v) => set('loadingDate', v)}
                lang={lang}
                label={t('loading_date')}
                title={t('loading_date')}
              />
              <DateField
                value={form.unloadingDate}
                onChange={(v) => set('unloadingDate', v)}
                lang={lang}
                label={t('unloading_date')}
                title={t('unloading_date')}
              />
              <label className="block md:col-span-2">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('distance')}</span>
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
          </section>

          <section>
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
              <Package className="h-3.5 w-3.5 text-primary" /> {t('cargo_section')}
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="block md:col-span-2">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('cargo_type')}</span>
                <input value={form.cargoType} onChange={(e) => set('cargoType', e.target.value)} className="input w-full text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('weight')}</span>
                <input type="number" min="0" step="1" value={form.cargoWeightKg} onChange={(e) => set('cargoWeightKg', e.target.value)} className="input w-full text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('pallets')}</span>
                <input type="number" min="0" step="1" value={form.numberOfPallets} onChange={(e) => set('numberOfPallets', e.target.value)} className="input w-full text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('volume')}</span>
                <input type="number" min="0" step="0.1" value={form.cargoVolumeM3} onChange={(e) => set('cargoVolumeM3', e.target.value)} className="input w-full text-sm" />
              </label>
              <label className="flex items-end gap-1.5 pb-2.5 text-xs font-semibold text-text-secondary cursor-pointer">
                <input type="checkbox" className="checkbox" checked={form.isUrgent} onChange={(e) => set('isUrgent', e.target.checked)} />
                {t('urgent')}
              </label>
              <label className="col-span-2 block md:col-span-4">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-text-secondary">{t('notes')}</span>
                <textarea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} className="input w-full resize-none text-sm" />
              </label>
            </div>
          </section>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-error/20 bg-error/10 px-3 py-2 text-xs font-semibold text-error">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-surface/40 px-5 py-3">
          <button type="button" onClick={onClose} className="btn-secondary px-3 py-2 text-xs font-bold">
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {busy ? t('creating') : t('create')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null;
}
