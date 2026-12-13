import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  CalendarDays,
  Check,
  Download,
  Eye,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Package,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import { QUOTE_VERSIONS, useCompactT } from '../lib/financeExtraI18n';
import { useQuoteRequestT, useQuotesPageT } from '../lib/quoteRequestI18n';
import CustomSelect from '../components/CustomSelect';
import DateField from '../components/dashboard/DateField';
import { QuoteReplyForm } from './QuoteReplyForm';
import { useNavigate } from 'react-router-dom';
import Pagination from '../components/Pagination';
import PalletIcon from '../components/icons/PalletIcon';
import WeightKgIcon from '../components/icons/WeightKgIcon';
import QuoteRequestModal from '../components/QuoteRequestModal';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { useConfirm } from '../components/SaveConfirmProvider';
import CollabHint from '../components/collab/CollabHint';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';
import { currencySelectOptions } from '../lib/currencyOptions';
import { newQuotesStore } from '../lib/newQuotesStore';

interface QuoteReply {
  id: string;
  quoteRequestId: string;
  message?: string;
  price?: number;
  pickupDate?: string;
  deliveryDate?: string;
  validUntil?: string;
  sentBy?: string;
  sentAt: string;
}

interface QuoteRequest {
  id: string;
  companyName: string;
  contactPerson?: string;
  phone: string;
  email: string;
  preferredContactMethod: string;
  loadingLocation: string;
  unloadingLocation: string;
  loadingDate: string;
  loadingTime: string;
  unloadingDate: string;
  unloadingTime: string;
  cargoType: string;
  cargoWeightKg: string;
  numberOfPallets: string;
  cargoVolumeM3: string;
  isUrgent: boolean;
  truckType: string;
  temperatureRequired: string;
  notes: string;
  attachmentUrl: string;
  status: 'new' | 'reviewing' | 'contacted' | 'quoted' | 'accepted' | 'rejected';
  createdAt: string;
  estimatedPrice?: string;
  /** Server-calculated price (authoritative). */
  estimatedPriceAmount?: number | null;
  estimatedPriceMin?: number | null;
  estimatedPriceMax?: number | null;
  /** What the visitor typed/saw in the browser calculator (untrusted). */
  clientEstimateAmount?: number | null;
  priceSource?: string | null;
  priceRulesVersion?: string | null;
  quoteLanguage?: string | null;
  /** Unique, readable offer number (HC-Q-2026-0007), assigned on arrival. */
  quoteNumber?: string | null;
  distanceKm?: string;
  hasCalculation?: boolean;
  adrSurcharge?: boolean;
  frigoSurcharge?: boolean;
  urgentSurcharge?: boolean;
  tailLiftSurcharge?: boolean;
  nightSurcharge?: boolean;
  weekendSurcharge?: boolean;
  holidaySurcharge?: boolean;
  replies?: QuoteReply[];
}

interface QuoteVersionRow {
  version: number;
  totalAmount: number | string;
  currency: string;
  validUntil?: string | null;
  status: 'draft' | 'accepted' | 'superseded';
  createdByName?: string | null;
  createdAt: string;
  quoteNumber?: string | null;
  /** Stored with the snapshot, so an existing offer can be edited without a
   *  fresh calculation. */
  services?: Array<{ key: string; amount: number }> | null;
  vatCountry?: string | null;
  rulesVersion?: string | null;
}

const STATUS_TONE: Record<string, { chip: string; bar: string; dot: string }> = {
  new: { chip: 'bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-400', bar: 'bg-amber-400', dot: 'bg-amber-500' },
  reviewing: { chip: 'bg-indigo-500/10 text-indigo-700 border-indigo-500/25 dark:text-indigo-400', bar: 'bg-indigo-400', dot: 'bg-indigo-500' },
  contacted: { chip: 'bg-sky-500/10 text-sky-700 border-sky-500/25 dark:text-sky-400', bar: 'bg-sky-400', dot: 'bg-sky-500' },
  quoted: { chip: 'bg-violet-500/10 text-violet-700 border-violet-500/25 dark:text-violet-400', bar: 'bg-violet-400', dot: 'bg-violet-500' },
  accepted: { chip: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-400', bar: 'bg-emerald-400', dot: 'bg-emerald-500' },
  rejected: { chip: 'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:text-rose-400', bar: 'bg-rose-400', dot: 'bg-rose-500' },
};

const EMPTY_OFFER_FORM = { amount: '', currency: 'EUR', validUntil: '', terms: '', vatCountry: 'RO' };

const formatDay = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

const formatIsoDay = (value?: string | null) => {
  if (!value) return '—';
  const parts = String(value).slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(value);
};

/** One labelled value in the detail grid; an empty value is simply not printed. */
function Field({ label, children }: { label: ReactNode; children?: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-black uppercase tracking-wider text-text-muted">{label}</div>
      <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-text">{children}</div>
    </div>
  );
}

function SectionCard({
  icon,
  title,
  actions,
  children,
  className = '',
}: {
  icon: ReactNode;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
          <span className="text-primary">{icon}</span> {title}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

const WebsiteQuotesPage = () => {
  const { i18n, t } = useTranslation();
  const qv = useCompactT(QUOTE_VERSIONS);
  const qp = useQuotesPageT();
  const tQuote = useQuoteRequestT();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();

  const [quotes, setQuotes] = useState<QuoteRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Co-editing: an offer can be open at two desks at the same time.
  const collab = useRecordCollaboration('Quote', selectedId);
  const [showNewQuote, setShowNewQuote] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(8);

  const [versions, setVersions] = useState<Record<string, QuoteVersionRow[]>>({});
  const [calculated, setCalculated] = useState<Record<string, any>>({});
  const [offerForm, setOfferForm] = useState(EMPTY_OFFER_FORM);
  const [adjustReason, setAdjustReason] = useState('');
  const [calcBusy, setCalcBusy] = useState<string | null>(null);
  const [versionBusy, setVersionBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  // Result of the last HC-PDF save, shown under the buttons instead of a
  // toast that claims success before the NAS has written the file.
  const [archiveNote, setArchiveNote] = useState<Record<string, { state: 'saving' | 'archived' | 'pending' | 'failed'; file?: string }>>({});

  // The offer form is filled from the latest version once per quote, so an
  // existing offer can be corrected instead of typed again from scratch.
  const prefilledQuote = useRef<string | null>(null);

  const statusOptions = [
    { value: 'all', label: qp('all_statuses') },
    { value: 'new', label: qp('st_new') },
    { value: 'reviewing', label: qp('st_reviewing') },
    { value: 'contacted', label: qp('st_contacted') },
    { value: 'quoted', label: qp('st_quoted') },
    { value: 'accepted', label: qp('st_accepted') },
    { value: 'rejected', label: qp('st_rejected') },
  ];

  const fetchQuotes = async () => {
    try {
      const { data } = await api.get('/quotes');
      const list: QuoteRequest[] = Array.isArray(data) ? data : [];
      setQuotes(list);
      // The offer sheet is a wizard now, so nothing opens by itself: the list
      // stays visible until a row is clicked.
      if (list.length === 0) setSelectedId(null);
    } catch (error) {
      console.error('Failed to fetch quote requests', error);
      setQuotes([]);
    } finally {
      setLoading(false);
    }
  };

  const loadVersions = async (quoteId: string) => {
    try {
      const { data } = await api.get(`/quotes/${quoteId}/versions`);
      setVersions((prev) => ({ ...prev, [quoteId]: Array.isArray(data) ? data : [] }));
    } catch {
      setVersions((prev) => ({ ...prev, [quoteId]: [] }));
    }
  };

  useEffect(() => {
    void fetchQuotes();
  }, []);

  const filteredQuotes = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return quotes.filter((q) => {
      if (statusFilter !== 'all' && q.status !== statusFilter) return false;
      if (dateFilter && new Date(q.createdAt).toISOString().split('T')[0] !== dateFilter) return false;
      if (!needle) return true;
      return [q.companyName, q.contactPerson, q.loadingLocation, q.unloadingLocation, q.email, q.phone]
        .some((value) => String(value || '').toLowerCase().includes(needle));
    });
  }, [quotes, statusFilter, dateFilter, search]);

  const counts = useMemo(() => {
    const next: Record<string, number> = { all: quotes.length };
    for (const quote of quotes) next[quote.status] = (next[quote.status] || 0) + 1;
    return next;
  }, [quotes]);

  // Offers nobody opened yet: the topbar tab badge counts down as they open.
  const newCount = counts.new || 0;
  useEffect(() => {
    newQuotesStore.set(newCount);
  }, [newCount]);
  const pageCount = Math.max(1, Math.ceil(filteredQuotes.length / itemsPerPage));
  const safePage = Math.min(currentPage, pageCount);
  const pageQuotes = filteredQuotes.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  const selected = quotes.find((quote) => quote.id === selectedId) || null;
  // Undefined means the history has not arrived yet: the empty-version hint
  // must not flash while it loads.
  const selectedVersions = selected ? versions[selected.id] : undefined;

  const openQuote = (id: string) => {
    const quote = quotes.find((row) => row.id === id);
    setSelectedId(id);
    setOfferForm({ ...EMPTY_OFFER_FORM });
    setAdjustReason('');
    prefilledQuote.current = null;
    if (!versions[id]) void loadVersions(id);
    // Opening an unread offer is what marks it as seen, which lowers the badge.
    if (quote && quote.status === 'new') void updateStatus(id, 'reviewing');
  };

  // Fill the price block from the stored offer the first time a quote opens.
  // Nothing is deleted: the dispatcher sees the current figure and can change it.
  useEffect(() => {
    if (!selectedId || prefilledQuote.current === selectedId) return;
    const rows = versions[selectedId];
    if (!rows) return;
    prefilledQuote.current = selectedId;
    const latest = rows.reduce<QuoteVersionRow | undefined>(
      (best, row) => (!best || Number(row.version) > Number(best.version) ? row : best),
      undefined,
    );
    setOfferForm({
      amount: latest ? String(Number(latest.totalAmount)) : '',
      currency: latest?.currency || 'EUR',
      validUntil: latest?.validUntil || '',
      terms: '',
      vatCountry: 'RO',
    });
  }, [selectedId, versions]);

  const offerOf = (quote: QuoteRequest) => versions[quote.id] || [];
  const latestVersion = (quote: QuoteRequest) =>
    offerOf(quote).reduce((max, row) => (Number(row.version) > max ? Number(row.version) : max), 0);
  const latestQuoteNumber = (quote: QuoteRequest) =>
    offerOf(quote).find((row) => Number(row.version) === latestVersion(quote))?.quoteNumber || '';
  // The number of the offer itself: reserved when the quote arrives, so it is
  // visible before the first PDF and stays the same on every revision.
  const quoteNumberOf = (quote: QuoteRequest) => quote.quoteNumber || latestQuoteNumber(quote);
  /** Current offer figure: the stored version, or the fresh server price. */
  const offerBaseAmount = (quote: QuoteRequest): number | null => {
    const latest = offerOf(quote).reduce<QuoteVersionRow | undefined>(
      (best, row) => (!best || Number(row.version) > Number(best.version) ? row : best),
      undefined,
    );
    if (latest) return Number(latest.totalAmount);
    const server = calculated[quote.id];
    return server?.net !== undefined && server?.net !== null ? Number(server.net) : null;
  };

  const offerTotal = (quote: QuoteRequest) => {
    const latest = offerOf(quote).find((row) => Number(row.version) === latestVersion(quote));
    const value = latest ? Number(latest.totalAmount) : quote.estimatedPriceAmount;
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    const currency = latest?.currency || 'EUR';
    return `${Number(value).toFixed(2)} ${currency}`;
  };

  const calculateOffer = async (quote: QuoteRequest) => {
    setCalcBusy(quote.id);
    try {
      const { data } = await api.post(`/quotes/${quote.id}/calculate`, {
        vatCountry: offerForm.vatCountry || undefined,
        language: quote.quoteLanguage || lang,
      });
      if (!data?.success) {
        toast.error(data?.error === 'distance_required' ? qv('qv_calc_no_distance') : qv('qv_error'));
        return;
      }
      setCalculated((prev) => ({ ...prev, [quote.id]: data }));
      setOfferForm((prev) => ({ ...prev, amount: String(data.net) }));
    } catch (error) {
      console.error('Failed to price quote', error);
      toast.error(qv('qv_error'));
    } finally {
      setCalcBusy(null);
    }
  };

  /**
   * Saves the offer. A draft version is updated in place, so editing the
   * existing offer does not create a new revision; an accepted version stays
   * frozen and the change becomes the next version.
   */
  const saveOffer = async (quote: QuoteRequest) => {
    const server = calculated[quote.id];
    const stored = offerOf(quote).reduce<QuoteVersionRow | undefined>(
      (best, row) => (!best || Number(row.version) > Number(best.version) ? row : best),
      undefined,
    );
    // A stored offer can be edited without pricing it again: its own rules
    // version and service lines are reused. A quote without any version still
    // needs one server calculation first.
    if (!server?.versionPayload && !(stored && stored.rulesVersion)) {
      toast.error(qv('qv_calc_required'));
      return;
    }
    const base = Number(stored?.totalAmount ?? server?.net);
    const entered = offerForm.amount === '' ? base : Number(offerForm.amount);
    if (!Number.isFinite(entered) || entered <= 0) {
      toast.error(qv('qv_error'));
      return;
    }
    const changed = Math.abs(entered - base) > 0.005;
    const reason = adjustReason.trim();
    if (changed && reason.length < 3) {
      toast.error(qv('qv_adjust_reason'));
      return;
    }
    setVersionBusy(true);
    try {
      const payload = server?.versionPayload || {
        price: { net: base },
        currency: stored?.currency || 'EUR',
        validUntil: stored?.validUntil || null,
        services: stored?.services || [],
        vatCountry: stored?.vatCountry || null,
        pricing: { rulesVersion: stored?.rulesVersion, rulesSource: 'stored_snapshot' },
      };
      const body = {
        ...payload,
        totalAmount: entered,
        price: { net: entered },
        adjustment: changed ? { baseValue: base, newValue: entered, reason } : undefined,
        currency: offerForm.currency || payload.currency || 'EUR',
        validUntil: offerForm.validUntil || payload.validUntil || null,
        terms: offerForm.terms || null,
        vatCountry: offerForm.vatCountry || payload.vatCountry || null,
      };
      const latest = stored;
      const editInPlace = Boolean(latest && latest.status === 'draft');
      if (editInPlace && latest) {
        await collab.save('put', `/quotes/${quote.id}/versions/${latest.version}`, body);
      } else {
        await api.post(`/quotes/${quote.id}/versions`, body);
      }
      toast.success(editInPlace ? qv('qv_updated') : qv('qv_created'));
      // The server calculation stays available: another revision (and another
      // PDF) can be generated at any time, without pricing the quote again.
      setAdjustReason('');
      await loadVersions(quote.id);
    } catch (error) {
      // A refused save keeps the offer on screen; the header says who wrote
      // first, so nothing typed here is lost.
      if (collab.captureConflict(error)) return;
      console.error('Failed to create quote version', error);
      toast.error(qv('qv_error'));
    } finally {
      setVersionBusy(false);
    }
  };

  const acceptVersion = async (quote: QuoteRequest, version: number) => {
    setVersionBusy(true);
    try {
      await api.post(`/quotes/${quote.id}/versions/${version}/accept`);
      toast.success(qv('qv_accept_done'));
      await loadVersions(quote.id);
      void fetchQuotes();
    } catch (error) {
      console.error('Failed to accept quote version', error);
      toast.error(qv('qv_error'));
    } finally {
      setVersionBusy(false);
    }
  };

  const fetchVersionPdf = async (quote: QuoteRequest, version: number) => {
    const res = await api.get(`/quotes/${quote.id}/versions/${version}/pdf`, { responseType: 'blob' });
    return new Blob([res.data], { type: 'application/pdf' });
  };

  /** Watches one queued archive job until the NAS worker confirms it. */
  const pollArchiveNote = async (key: string, operationId: string, file: string) => {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      try {
        const { data } = await api.get(`/archiving/status/${operationId}`);
        if (data?.status === 'archived') {
          setArchiveNote((prev) => ({ ...prev, [key]: { state: 'archived', file: data.filename || file } }));
          return;
        }
        if (data?.status === 'failed') {
          setArchiveNote((prev) => ({ ...prev, [key]: { state: 'failed', file: data.filename || file } }));
          return;
        }
      } catch {
        return;
      }
    }
  };

  const downloadVersion = async (quote: QuoteRequest, version: number) => {
    setPdfBusy(`${quote.id}-${version}`);
    try {
      const res = await api.get(`/quotes/${quote.id}/versions/${version}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      // The server names the file after the unique offer number, the issue date
      // and the client: Oferta - HC-Q-2026-0001 - 2026-12-04 - Client SRL.pdf
      const disposition = String(res.headers?.['content-disposition'] || '');
      const named = /filename="?([^";]+)"?/.exec(disposition)?.[1];
      const row = offerOf(quote).find((item) => Number(item.version) === version);
      const defaultFilename = named || `Oferta - ${row?.quoteNumber || quote.id.slice(0, 8)}.pdf`;
      const noteKey = `${quote.id}-${version}`;
      setArchiveNote((prev) => ({ ...prev, [noteKey]: { state: 'saving', file: defaultFilename } }));
      // No browser download and no save dialog: the offer is written straight
      // into HC-PDF, like the client, order and trip PDFs.
      const result = await archiveAndDownloadPdf({
        pdfBlob: blob,
        defaultFilename,
        sourceType: 'quote',
        sourceId: noteKey,
        sourceReference: row?.quoteNumber || quote.companyName || quote.id,
        quiet: true,
        waitForConfirmation: false,
      });
      setArchiveNote((prev) => ({
        ...prev,
        [noteKey]: { state: result.status === 'archived' ? 'archived' : result.status === 'failed' ? 'failed' : 'pending', file: result.filename || defaultFilename },
      }));
      if (result.status === 'pending' && result.operationId) {
        void pollArchiveNote(noteKey, result.operationId, result.filename || defaultFilename);
      }
    } catch (error) {
      console.error('Failed to download quote version', error);
      toast.error(qv('qv_error'));
    } finally {
      setPdfBusy(null);
    }
  };

  /** Scrolls to the pricing block that turns a price into an offer version. */
  const goToPricing = () => {
    document.getElementById('quote-pricing')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const previewVersion = async (quote: QuoteRequest, version: number) => {
    setPdfBusy(`${quote.id}-${version}`);
    try {
      const blob = await fetchVersionPdf(quote, version);
      const url = window.URL.createObjectURL(blob);
      const opened = window.open(url, '_blank');
      if (!opened) {
        // A blocked popup must not lose the document: fall back to a download.
        const a = document.createElement('a');
        a.href = url;
        a.download = `offer-${quote.id.slice(0, 8)}-v${version}.pdf`;
        a.click();
      }
      window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      console.error('Failed to preview quote version', error);
      toast.error(qv('qv_error'));
    } finally {
      setPdfBusy(null);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/quotes/${id}`, { status });
      void fetchQuotes();
    } catch (error) {
      console.error('Failed to update quote status', error);
      toast.error(qv('qv_error'));
    }
  };

  const deleteQuote = async (quote: QuoteRequest) => {
    const ok = await confirm({
      title: qp('delete_offer'),
      message: `${quoteNumberOf(quote) ? `${quoteNumberOf(quote)} · ` : ''}${qp('delete_offer_msg')}`,
      confirmText: qp('delete_offer'),
      type: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/quotes/${quote.id}`);
      toast.success(qp('delete_offer_done'));
      setSelectedId(null);
      prefilledQuote.current = null;
      setOfferForm({ ...EMPTY_OFFER_FORM });
      await fetchQuotes();
    } catch (error) {
      console.error('Failed to delete quote', error);
      toast.error(qv('qv_error'));
    }
  };

  const handleConvertQuote = async (quote: QuoteRequest) => {
    try {
      const res = await api.post(`/quotes/${quote.id}/convert-to-order`);
      const data = res.data;
      toast.success(qp('convert_order'));
      void fetchQuotes();
      if (data?.id) navigate(`/orders/${data.id}`);
      else if (data?.orderId) navigate(`/orders/${data.orderId}`);
    } catch (error) {
      console.error('Failed to convert quote', error);
      toast.error(qv('qv_error'));
    }
  };

  const statusLabel = (status: string) => qp(`st_${status || 'new'}`);
  const tone = (status: string) => STATUS_TONE[status] || STATUS_TONE.new;
  const clientName = (quote: QuoteRequest) => quote.companyName?.trim() || qp('no_client');
  const replyT = (key: string) => qp(key);
  const hasFilters = statusFilter !== 'all' || Boolean(dateFilter) || Boolean(search.trim());

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 p-10 text-sm font-semibold text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-primary" /> {qp('loading')}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-black tracking-tight text-text">{qp('page_title')}</h1>
            <p className="text-[11px] text-text-secondary">
              {qp('page_subtitle')} · <span className="font-bold text-text">{quotes.length}</span> {qp('count')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={qp('search_placeholder')}
              className="input h-9 w-full pl-8 text-xs sm:w-56"
            />
          </div>
          <DateField
            value={dateFilter}
            onChange={setDateFilter}
            lang={lang}
            allowPast
            size="sm"
            className="w-36"
            title={qp('received')}
            placeholder={qp('received')}
          />
          {hasFilters && (
            <button
              type="button"
              onClick={() => { setStatusFilter('all'); setDateFilter(''); setSearch(''); }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2 text-[11px] font-bold text-text-secondary hover:text-text"
            >
              <X className="h-3 w-3" /> {qp('clear')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNewQuote(true)}
            className="btn-primary inline-flex h-9 items-center justify-center gap-1.5 px-3 text-xs font-bold"
          >
            <Plus className="h-3.5 w-3.5" /> {tQuote('new_quote')}
          </button>
        </div>
      </div>

      {/* Status chips */}
      <div className="flex flex-wrap gap-1.5">
        {statusOptions.map((option) => {
          const active = statusFilter === option.value;
          const count = counts[option.value] || 0;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatusFilter(option.value)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                active
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-card text-text-secondary hover:border-primary/40 hover:text-text'
              }`}
            >
              {option.value !== 'all' && (
                <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white' : tone(option.value).dot}`} />
              )}
              {option.label}
              <span className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-white/20' : 'bg-surface'}`}>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {/* One full-width row per offer */}
        <div className="hidden items-center gap-4 border-b border-border bg-surface/60 px-4 py-2 text-[10px] font-black uppercase tracking-wider text-text-muted lg:grid lg:grid-cols-[132px_minmax(0,1fr)_minmax(0,1.5fr)_130px_110px_150px]">
          <span>{qp('offer_no')}</span>
          <span>{qp('client')}</span>
          <span>{qp('route')}</span>
          <span>{qp('cargo')}</span>
          <span className="text-right">{t('price', 'Price')}</span>
          <span className="text-right">{t('status', 'Status')}</span>
        </div>
          {pageQuotes.length === 0 ? (
            <div className="p-8 text-center">
              <Package className="mx-auto mb-2 h-7 w-7 text-text-muted" />
              <p className="text-sm font-bold text-text">{qp('empty_list')}</p>
              <p className="mt-0.5 text-[11px] text-text-secondary">{qp('empty_hint')}</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {pageQuotes.map((quote) => {
                const active = quote.id === selectedId;
                const total = offerTotal(quote);
                return (
                  <button
                    key={quote.id}
                    type="button"
                    onClick={() => openQuote(quote.id)}
                    className={`grid w-full grid-cols-1 items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors lg:grid-cols-[132px_minmax(0,1fr)_minmax(0,1.5fr)_130px_110px_150px] ${
                      active ? 'bg-primary/5' : 'hover:bg-surface'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 font-mono text-[12px] font-black tracking-wide text-primary">
                      <span className={`h-6 w-1 shrink-0 rounded-full ${tone(quote.status).bar}`} />
                      <span className="truncate">{quoteNumberOf(quote)}</span>
                    </span>
                    <span className="truncate text-[13px] font-bold text-text">{clientName(quote)}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-text-secondary">
                      <span className="truncate">{quote.loadingLocation}</span>
                      <ArrowRight className="h-3 w-3 shrink-0 text-text-muted" />
                      <span className="truncate">{quote.unloadingLocation}</span>
                    </span>
                    <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-text-secondary lg:flex">
                      <PalletIcon className="h-3 w-3" /> {quote.numberOfPallets || '0'}
                      <WeightKgIcon className="h-3 w-3" /> {quote.cargoWeightKg || '0'}
                    </span>
                    <span className={`text-right text-[13px] font-black tabular-nums ${total ? 'text-text' : 'text-text-muted'}`}>{total || '—'}</span>
                    <span className="flex items-center justify-end gap-2">
                      <span className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${tone(quote.status).chip}`}>
                        {statusLabel(quote.status)}
                      </span>
                      <span className="shrink-0 text-[10px] text-text-muted">{formatDay(quote.createdAt)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <Pagination
            currentPage={safePage}
            totalItems={filteredQuotes.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(value) => { setItemsPerPage(value); setCurrentPage(1); }}
          />
        </div>

      {/* The offer opens in its own wizard over the list. */}
      {/* Rendered on the body, so the scrim covers the whole screen even when a
          page animation turns a parent into the containing block. */}
      {selected && createPortal(
        <div
          className="fixed inset-0 z-[300] flex items-start justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}
        >
          <div
            className="relative w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            style={{ animation: 'wizardIn 0.22s cubic-bezier(0.34,1.56,0.64,1)' }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label={t('close', 'Close')}
              className="absolute right-3 top-3 z-10 rounded-full border border-border bg-card/90 p-1.5 text-text-secondary shadow-sm transition-colors hover:text-text"
            >
              <X className="h-4 w-4" />
            </button>
            {/* Detail header */}
            <div className="border-b border-border bg-gradient-to-r from-primary/10 via-card to-card px-3.5 py-2 pr-11">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      title={qp('back')}
                      className="shrink-0 rounded p-0.5 text-text-secondary hover:text-text"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <h2 className="truncate text-[15px] font-black leading-tight tracking-tight text-text">{clientName(selected)}</h2>
                    <span className="shrink-0 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-black tracking-wide text-primary" title={qp('offer_no')}>
                      {quoteNumberOf(selected) || '—'}
                    </span>
                  </div>
                  <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-text-secondary">
                    <span className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${tone(selected.status).chip}`}>
                      {statusLabel(selected.status)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" /> {formatDay(selected.createdAt)}
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{selected.loadingLocation} → {selected.unloadingLocation}</span>
                    </span>
                  </p>
                  <CollabHint
                    collab={collab}
                    onReload={() => { void loadVersions(selected.id); void fetchQuotes(); }}
                    className="mt-1 w-fit"
                  />
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={goToPricing}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-[11px] font-bold text-primary hover:bg-primary/15"
                  >
                    <Pencil className="h-3.5 w-3.5" /> {qp('edit_offer')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteQuote(selected)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-bold text-rose-600 hover:bg-rose-500/15 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {qp('delete_offer')}
                  </button>
                  <div className="w-40">
                    <CustomSelect
                      size="sm"
                      value={selected.status}
                      onChange={(value) => updateStatus(selected.id, value)}
                      options={statusOptions.filter((option) => option.value !== 'all')}
                      title={qp('change_status')}
                    />
                  </div>
                  {(selected.status === 'quoted' || selected.status === 'accepted') && (
                    <button
                      type="button"
                      onClick={() => handleConvertQuote(selected)}
                      disabled={selected.status === 'accepted'}
                      className="btn-primary inline-flex h-8 items-center gap-1.5 px-2.5 text-[11px] font-bold disabled:cursor-not-allowed disabled:bg-emerald-600 disabled:opacity-90"
                    >
                      <Truck className="h-3.5 w-3.5" /> {qp('convert_order')}
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(selected.isUrgent || selected.urgentSurcharge) && (
                  <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-rose-600 dark:text-rose-400">
                    ⚡ {qp('urgent')}
                  </span>
                )}
                {selected.adrSurcharge && <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[9px] font-black uppercase text-amber-700 dark:text-amber-400">ADR</span>}
                {selected.frigoSurcharge && <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[9px] font-black uppercase text-sky-700 dark:text-sky-400">{qp('svc_frigo')}</span>}
                {selected.tailLiftSurcharge && <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[9px] font-black uppercase text-violet-700 dark:text-violet-400">{qp('svc_lift')}</span>}
                {selected.nightSurcharge && <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[9px] font-black uppercase text-indigo-700 dark:text-indigo-400">{qp('svc_night')}</span>}
                {selected.weekendSurcharge && <span className="rounded-full border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[9px] font-black uppercase text-teal-700 dark:text-teal-400">{qp('svc_weekend')}</span>}
                {selected.holidaySurcharge && <span className="rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-2 py-0.5 text-[9px] font-black uppercase text-fuchsia-700 dark:text-fuchsia-400">{qp('svc_holiday')}</span>}
                {selected.clientEstimateAmount != null && (
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[9px] font-bold text-text-secondary">
                    {qv('qv_client_estimate')}: €{selected.clientEstimateAmount}
                  </span>
                )}
              </div>
            </div>

            <div className="custom-scrollbar max-h-[calc(100vh-13rem)] space-y-3 overflow-y-auto p-3.5">
              {/* Route */}
              <SectionCard icon={<MapPin className="h-3.5 w-3.5" />} title={qp('route')}>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                  <div className="rounded-lg border border-border bg-surface/40 p-2.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-primary">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" /> {qp('pickup')}
                    </div>
                    <div className="mt-1 text-[13px] font-bold text-text">{selected.loadingLocation || '—'}</div>
                    <div className="mt-0.5 text-[11px] text-text-secondary">
                      {formatIsoDay(selected.loadingDate)} {selected.loadingTime ? `· ${selected.loadingTime}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center justify-center">
                    <div className="flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1 text-[10px] font-bold text-text-secondary">
                      <ArrowRight className="h-3 w-3 text-primary" />
                      {selected.distanceKm ? `${selected.distanceKm} km` : qp('distance')}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-surface/40 p-2.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {qp('delivery')}
                    </div>
                    <div className="mt-1 text-[13px] font-bold text-text">{selected.unloadingLocation || '—'}</div>
                    <div className="mt-0.5 text-[11px] text-text-secondary">
                      {formatIsoDay(selected.unloadingDate)} {selected.unloadingTime ? `· ${selected.unloadingTime}` : ''}
                    </div>
                  </div>
                </div>
              </SectionCard>

              <div className="grid gap-3 lg:grid-cols-2">
                {/* Cargo */}
                <SectionCard icon={<Package className="h-3.5 w-3.5" />} title={qp('cargo')}>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label={tQuote('cargo_type')}>{selected.cargoType}</Field>
                    <Field label={<span className="inline-flex items-center gap-1"><WeightKgIcon className="h-3 w-3" /> {tQuote('weight')}</span>}>
                      {selected.cargoWeightKg ? `${selected.cargoWeightKg} kg` : ''}
                    </Field>
                    <Field label={<span className="inline-flex items-center gap-1"><PalletIcon className="h-3 w-3" /> {tQuote('pallets')}</span>}>
                      {selected.numberOfPallets || ''}
                    </Field>
                    <Field label={tQuote('volume')}>{selected.cargoVolumeM3 ? `${selected.cargoVolumeM3} m³` : ''}</Field>
                    <Field label={qp('truck_type')}>{selected.truckType}</Field>
                    <Field label={qp('temperature')}>{selected.temperatureRequired}</Field>
                  </div>
                </SectionCard>

                {/* Client */}
                <SectionCard icon={<UserRound className="h-3.5 w-3.5" />} title={qp('client')}>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Field label={tQuote('contact_person')}>{selected.contactPerson}</Field>
                    <Field label={tQuote('phone')}>
                      {selected.phone ? <a href={`tel:${selected.phone}`} className="inline-flex items-center gap-1 hover:text-primary"><Phone className="h-3 w-3" /> {selected.phone}</a> : ''}
                    </Field>
                    <Field label={tQuote('email')}>
                      {selected.email ? <a href={`mailto:${selected.email}`} className="inline-flex items-center gap-1 truncate hover:text-primary"><Mail className="h-3 w-3" /> {selected.email}</a> : ''}
                    </Field>
                    <Field label={qp('preference')}>{selected.preferredContactMethod}</Field>
                  </div>
                </SectionCard>
              </div>

              {/* Offer document: the PDF the customer receives. */}
              <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[10px] font-black uppercase tracking-wider text-text-secondary">{qp('offer_doc')}</h3>
                      <p className="mt-1 max-w-md text-[11px] text-text-secondary">
                        {selectedVersions === undefined
                          ? qp('loading')
                          : latestVersion(selected) > 0
                            ? qp('offer_doc_ready')
                            : qp('offer_doc_hint')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] font-black uppercase tracking-wider text-text-muted">{qp('price')}</div>
                    <div className="text-[16px] font-black leading-tight text-text">{offerTotal(selected) || '—'}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                  {latestVersion(selected) > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadVersion(selected, latestVersion(selected))}
                        disabled={pdfBusy === `${selected.id}-${latestVersion(selected)}`}
                        className="btn-primary inline-flex h-10 flex-1 items-center justify-center gap-1.5 px-4 text-xs font-bold disabled:opacity-60 sm:flex-none"
                      >
                        {pdfBusy === `${selected.id}-${latestVersion(selected)}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        {qp('pdf_download')}
                      </button>
                      <button
                        type="button"
                        onClick={() => previewVersion(selected, latestVersion(selected))}
                        className="btn-secondary inline-flex h-10 flex-1 items-center justify-center gap-1.5 px-3 text-xs font-bold sm:flex-none"
                      >
                        <Eye className="h-3.5 w-3.5" /> {qp('pdf_preview')}
                      </button>
                      <button
                        type="button"
                        onClick={goToPricing}
                        className="btn-secondary inline-flex h-10 flex-1 items-center justify-center gap-1.5 px-3 text-xs font-bold disabled:opacity-60 sm:flex-none"
                      >
                        <Plus className="h-3.5 w-3.5" /> {qp('edit_offer')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={goToPricing}
                        className="btn-primary inline-flex h-10 items-center justify-center gap-1.5 px-4 text-xs font-bold"
                      >
                        <FileText className="h-3.5 w-3.5" /> {qp('pdf_generate')}
                      </button>
                      <span className="text-[11px] font-semibold text-text-secondary">{qp('pdf_need_version')}</span>
                    </>
                  )}
                  {(() => {
                    const note = archiveNote[`${selected.id}-${latestVersion(selected)}`];
                    if (!note || latestVersion(selected) === 0) return null;
                    const tone = note.state === 'archived'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : note.state === 'failed'
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400'
                        : note.state === 'pending'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400'
                          : 'border-border bg-surface text-text-secondary';
                    return (
                      <div className={`basis-full rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${tone}`}>
                        {note.state === 'saving' && (
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {qp('pdf_saving')}
                          </span>
                        )}
                        {note.state === 'archived' && `${qp('pdf_saved')}: ${note.file || ''}`}
                        {note.state === 'pending' && qp('pdf_queued')}
                        {note.state === 'failed' && qp('pdf_failed')}
                      </div>
                    );
                  })()}
                </div>
              </section>

              {/* Pricing + versions */}
              <div id="quote-pricing" className="scroll-mt-4">
              <SectionCard
                icon={<Calculator className="h-3.5 w-3.5" />}
                title={qv('qv_title')}
                actions={calculated[selected.id] ? (
                  <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                    {qv('qv_server_price')}: {calculated[selected.id].currency} {calculated[selected.id].net}
                  </span>
                ) : null}
              >
                {/* One row, one label line per field: every control starts at
                    the same height instead of drifting a few pixels. */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="h-[13px] truncate text-[10px] font-black uppercase leading-[13px] tracking-wider text-text-secondary">{qv('qv_vat_country')}</span>
                    <input
                      value={offerForm.vatCountry}
                      maxLength={2}
                      placeholder="RO"
                      onChange={(e) => setOfferForm({ ...offerForm, vatCountry: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
                      className="input h-[38px] w-full text-sm font-semibold uppercase"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="h-[13px] truncate text-[10px] font-black uppercase leading-[13px] tracking-wider text-text-secondary">{qv('qv_amount')}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={offerForm.amount}
                      onChange={(e) => setOfferForm({ ...offerForm, amount: e.target.value })}
                      className="input h-[38px] w-full text-sm font-semibold"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="h-[13px] truncate text-[10px] font-black uppercase leading-[13px] tracking-wider text-text-secondary">{qv('qv_currency')}</span>
                    <CustomSelect
                      value={offerForm.currency}
                      onChange={(value) => setOfferForm({ ...offerForm, currency: value })}
                      options={currencySelectOptions()}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="h-[13px] truncate text-[10px] font-black uppercase leading-[13px] tracking-wider text-text-secondary">{qv('qv_valid_until')}</span>
                    <DateField
                      value={offerForm.validUntil}
                      onChange={(value) => setOfferForm({ ...offerForm, validUntil: value })}
                      lang={lang}
                      title={qv('qv_valid_until')}
                      placeholder="—"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="h-[13px]" aria-hidden />
                    <button
                      type="button"
                      onClick={() => calculateOffer(selected)}
                      disabled={calcBusy === selected.id}
                      className="inline-flex h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2 text-[11px] font-bold text-primary transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      {calcBusy === selected.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calculator className="h-3.5 w-3.5" />} {qv('qv_calc')}
                    </button>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="h-[13px]" aria-hidden />
                    <button
                      type="button"
                      onClick={() => saveOffer(selected)}
                      disabled={versionBusy || offerBaseAmount(selected) === null}
                      className="inline-flex h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-2 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" /> {latestVersion(selected) > 0 ? qv('qv_update') : qv('qv_save')}
                    </button>
                  </div>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-text-secondary">{qv('qv_terms')}</span>
                    <input
                      value={offerForm.terms}
                      onChange={(e) => setOfferForm({ ...offerForm, terms: e.target.value })}
                      className="input h-9 w-full text-sm"
                    />
                  </label>
                  {offerBaseAmount(selected) !== null && Number(offerForm.amount || offerBaseAmount(selected)) !== Number(offerBaseAmount(selected)) && (
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">{qv('qv_adjust_reason')}</span>
                      <input
                        value={adjustReason}
                        onChange={(e) => setAdjustReason(e.target.value)}
                        className="input h-9 w-full border-amber-500/40 bg-amber-500/5 text-sm"
                      />
                    </label>
                  )}
                </div>
                {offerBaseAmount(selected) === null && (
                  <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-400">
                    {qv('qv_calc_required')}
                  </p>
                )}

                {selectedVersions === undefined ? (
                  <p className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-border bg-surface/40 px-3 py-3 text-[11px] font-semibold text-text-secondary">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> {qp('loading')}
                  </p>
                ) : offerOf(selected).length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-border bg-surface/40 px-3 py-3 text-[11px] font-semibold text-text-secondary">
                    {qv('qv_empty')}
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border">
                    {offerOf(selected).map((row) => (
                      <div key={row.version} className="flex flex-wrap items-center gap-2 px-2.5 py-2 text-[11px]">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface text-[10px] font-black text-text-secondary">
                          v{row.version}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-text">{Number(row.totalAmount).toFixed(2)} {row.currency}</span>
                            <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              row.status === 'accepted'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                : row.status === 'superseded'
                                  ? 'bg-surface text-text-secondary'
                                  : 'bg-primary/10 text-primary'
                            }`}>
                              {row.status === 'accepted' ? qv('qv_accepted_status') : row.status === 'superseded' ? qv('qv_superseded') : qv('qv_draft')}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-text-secondary">
                            {qv('qv_valid_until')} {formatIsoDay(row.validUntil)}
                            {row.createdByName ? ` · ${row.createdByName}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {row.status !== 'accepted' && (
                            <button
                              type="button"
                              onClick={() => acceptVersion(selected, Number(row.version))}
                              disabled={versionBusy}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-1.5 py-1 text-[10px] font-bold text-white disabled:opacity-60"
                            >
                              <Check className="h-3 w-3" /> {qv('qv_accept')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => previewVersion(selected, Number(row.version))}
                            className="rounded-md border border-border bg-card p-1 text-text-secondary hover:text-primary"
                            title={qp('pdf_preview')}
                          >
                            <Eye className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadVersion(selected, Number(row.version))}
                            disabled={pdfBusy === `${selected.id}-${row.version}`}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-1 text-[10px] font-bold text-text-secondary hover:text-primary disabled:opacity-60"
                          >
                            <Download className="h-3 w-3" /> PDF
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
              </div>

              {/* Notes + attachment */}
              {(selected.notes || selected.attachmentUrl) && (
                <SectionCard icon={<Paperclip className="h-3.5 w-3.5" />} title={qp('notes')}>
                  {selected.notes && <p className="text-[12px] text-text whitespace-pre-wrap">{selected.notes}</p>}
                  {selected.attachmentUrl && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <a
                        href={selected.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        <Eye className="h-3.5 w-3.5" /> {qp('open_file')}
                      </a>
                      <a
                        href={selected.attachmentUrl}
                        download
                        className="btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        <Download className="h-3.5 w-3.5" /> {qp('download_file')}
                      </a>
                    </div>
                  )}
                </SectionCard>
              )}

              <div className="rounded-xl border border-border bg-card px-4 pb-4">
                <QuoteReplyForm
                  quoteId={selected.id}
                  replies={selected.replies}
                  tLocal={replyT}
                  onReplyAdded={fetchQuotes}
                />
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      <QuoteRequestModal
        isOpen={showNewQuote}
        onClose={() => setShowNewQuote(false)}
        onCreated={() => {
          void fetchQuotes();
          setCurrentPage(1);
          setStatusFilter('all');
          setDateFilter('');
          setSearch('');
        }}
      />
    </div>
  );
};

export default WebsiteQuotesPage;
