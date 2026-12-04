import { useState, useEffect } from 'react';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Download, Filter, Eye, ChevronDown, ChevronUp, Truck, Plus, Check, Calculator } from 'lucide-react';
import ReportTable from '../components/analytics/ReportTable';
import { QUOTE_VERSIONS, useCompactT } from '../lib/financeExtraI18n';
import CustomSelect from '../components/CustomSelect';
import DateField from '../components/dashboard/DateField';
import { QuoteReplyForm } from './QuoteReplyForm';
import { useNavigate } from 'react-router-dom';
import Pagination from '../components/Pagination';
import PalletIcon from '../components/icons/PalletIcon';
import WeightKgIcon from '../components/icons/WeightKgIcon';
import QuoteRequestModal from '../components/QuoteRequestModal';
import { useQuoteRequestT } from '../lib/quoteRequestI18n';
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
const formatDate = (dateString: string) => {
  if (!dateString) return '-';
  const parts = dateString.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateString;
};

// Local translations for the Quotes Page
const translations: Record<string, Record<string, string>> = {
  ro: {
    filter_requests: 'Filtrează cererile:',
    all_statuses: 'Toate statusurile',
    status_new: 'Nou',
    status_reviewing: 'În analiză',
    status_contacted: 'Contactat',
    status_quoted: 'Ofertat',
    status_accepted: 'Acceptat',
    status_rejected: 'Respins',
    clear_filters: 'Șterge filtre',
    no_requests_found: 'Nu a fost găsită nicio cerere cu aceste filtre.',
    urgent: 'URGENT',
    contact: 'Contact',
    preference: 'Preferință',
    unspecified: 'Nespecificat',
    cargo_details: 'Detalii Marfă',
    type: 'Tip',
    weight: 'Greutate',
    pallets: 'Paleți',
    volume: 'Volum',
    required_truck: 'Camion Necesar',
    temp: 'Temp',
    loading: 'Încărcare',
    unloading: 'Descărcare',
    client_notes: 'Observații client',
    view_file: 'Vizualizare',
    download_file: 'Descarcă',
    modify_status: 'Modifică Status',
    received_at: 'Primită la:',
    loading_requests: 'Se încarcă cererile...',
    reply: 'Răspunde',
    send_reply: 'Trimite Oferta',
    price_eur: 'Preț (€)',
    valid_until: 'Valabil până la',
    reply_history: 'Istoric Răspunsuri',
    reply_message: 'Mesaj / Ofertă',
    reply_success: 'Răspuns trimis cu succes!',
    create_transport: 'Creează cursă din ofertă',
    convert_to_order: 'Creează Comandă',
    quote_converted: 'Comanda a fost creată cu succes!',
    quote_convert_error: 'Eroare la convertirea ofertei în comandă.'
  },
  en: {
    filter_requests: 'Filter requests:',
    all_statuses: 'All statuses',
    status_new: 'New',
    status_reviewing: 'Reviewing',
    status_contacted: 'Contacted',
    status_quoted: 'Quoted',
    status_accepted: 'Accepted',
    status_rejected: 'Rejected',
    clear_filters: 'Clear filters',
    no_requests_found: 'No requests found with these filters.',
    urgent: 'URGENT',
    contact: 'Contact',
    preference: 'Preference',
    unspecified: 'Unspecified',
    cargo_details: 'Cargo Details',
    type: 'Type',
    weight: 'Weight',
    pallets: 'Pallets',
    volume: 'Volume',
    required_truck: 'Required Truck',
    temp: 'Temp',
    loading: 'Loading',
    unloading: 'Unloading',
    client_notes: 'Client notes',
    view_file: 'View',
    download_file: 'Download',
    modify_status: 'Modify Status',
    received_at: 'Received at:',
    loading_requests: 'Loading requests...',
    reply: 'Reply',
    send_reply: 'Send Offer',
    price_eur: 'Price (€)',
    valid_until: 'Valid until',
    reply_history: 'Reply History',
    reply_message: 'Message / Offer',
    reply_success: 'Reply sent successfully!',
    create_transport: 'Create transport from quote',
    convert_to_order: 'Create Order',
    quote_converted: 'Order created successfully!',
    quote_convert_error: 'Failed to convert quote to order.'
  },
  nl: {
    filter_requests: 'Verzoeken filteren:',
    all_statuses: 'Alle statussen',
    status_new: 'Nieuw',
    status_reviewing: 'Beoordelen',
    status_contacted: 'Gecontacteerd',
    status_quoted: 'Geoffreerd',
    status_accepted: 'Geaccepteerd',
    status_rejected: 'Geweigerd',
    clear_filters: 'Filters wissen',
    no_requests_found: 'Geen verzoeken gevonden met deze filters.',
    urgent: 'URGENT',
    contact: 'Contact',
    preference: 'Voorkeur',
    unspecified: 'Niet gespecificeerd',
    cargo_details: 'Ladinggegevens',
    type: 'Type',
    weight: 'Gewicht',
    pallets: 'Pallets',
    volume: 'Volume',
    required_truck: 'Benodigd voertuig',
    temp: 'Temp',
    loading: 'Laden',
    unloading: 'Lossen',
    client_notes: 'Klant opmerkingen',
    view_file: 'Bekijken',
    download_file: 'Downloaden',
    modify_status: 'Status wijzigen',
    received_at: 'Ontvangen op:',
    loading_requests: 'Verzoeken laden...',
    reply: 'Beantwoorden',
    send_reply: 'Offerte verzenden',
    price_eur: 'Prijs (€)',
    valid_until: 'Geldig tot',
    reply_history: 'Antwoordgeschiedenis',
    reply_message: 'Bericht / Offerte',
    reply_success: 'Antwoord succesvol verzonden!',
    create_transport: 'Maak transport van offerte',
    convert_to_order: 'Order aanmaken',
    quote_converted: 'Order succesvol aangemaakt!',
    quote_convert_error: 'Kon offerte niet omzetten naar order.'
  },
  de: {
    filter_requests: 'Anfragen filtern:',
    all_statuses: 'Alle Status',
    status_new: 'Neu',
    status_reviewing: 'In Prüfung',
    status_contacted: 'Kontaktiert',
    status_quoted: 'Angeboten',
    status_accepted: 'Akzeptiert',
    status_rejected: 'Abgelehnt',
    clear_filters: 'Filter löschen',
    no_requests_found: 'Keine Anfragen mit diesen Filtern gefunden.',
    urgent: 'DRINGEND',
    contact: 'Kontakt',
    preference: 'Präferenz',
    unspecified: 'Nicht angegeben',
    cargo_details: 'Frachtdetails',
    type: 'Typ',
    weight: 'Gewicht',
    pallets: 'Paletten',
    volume: 'Volumen',
    required_truck: 'Erforderlicher LKW',
    temp: 'Temp',
    loading: 'Beladung',
    unloading: 'Entladung',
    client_notes: 'Kundennotizen',
    view_file: 'Ansehen',
    download_file: 'Herunterladen',
    modify_status: 'Status ändern',
    received_at: 'Erhalten am:',
    loading_requests: 'Lade Anfragen...',
    reply: 'Antworten',
    send_reply: 'Angebot senden',
    price_eur: 'Preis (€)',
    valid_until: 'Gültig bis',
    reply_history: 'Antwortverlauf',
    reply_message: 'Nachricht / Angebot',
    reply_success: 'Antwort erfolgreich gesendet!',
    create_transport: 'Transport aus Angebot erstellen',
    convert_to_order: 'Auftrag erstellen',
    quote_converted: 'Auftrag erfolgreich erstellt!',
    quote_convert_error: 'Konnte Angebot nicht in Auftrag umwandeln.'
  },
  fr: {
    filter_requests: 'Filtrer les demandes:',
    all_statuses: 'Tous les statuts',
    status_new: 'Nouveau',
    status_reviewing: 'En révision',
    status_contacted: 'Contacté',
    status_quoted: 'Coté',
    status_accepted: 'Accepté',
    status_rejected: 'Rejeté',
    clear_filters: 'Effacer les filtres',
    no_requests_found: 'Aucune demande trouvée avec ces filtres.',
    urgent: 'URGENT',
    contact: 'Contact',
    preference: 'Préférence',
    unspecified: 'Non spécifié',
    cargo_details: 'Détails de la cargaison',
    type: 'Type',
    weight: 'Poids',
    pallets: 'Palettes',
    volume: 'Volume',
    required_truck: 'Camion requis',
    temp: 'Temp',
    loading: 'Chargement',
    unloading: 'Déchargement',
    client_notes: 'Notes du client',
    view_file: 'Voir',
    download_file: 'Télécharger',
    modify_status: 'Modifier le statut',
    received_at: 'Reçu le :',
    loading_requests: 'Chargement des demandes...',
    reply: 'Répondre',
    send_reply: 'Envoyer l\'offre',
    price_eur: 'Prix (€)',
    valid_until: 'Valable jusqu\'au',
    reply_history: 'Historique des réponses',
    reply_message: 'Message / Offre',
    reply_success: 'Réponse envoyée avec succès !',
    create_transport: 'Créer un transport à partir du devis',
    convert_to_order: 'Créer une commande',
    quote_converted: 'Commande créée avec succès !',
    quote_convert_error: 'Échec de la conversion du devis en commande.'
  },
es: {
    filter_requests: 'Filtrar solicitudes:',
    all_statuses: 'Todos los estados',
    status_new: 'Nuevo',
    status_reviewing: 'En revisión',
    status_contacted: 'Contactado',
    status_quoted: 'Cotizado',
    status_accepted: 'Aceptado',
    status_rejected: 'Rechazado',
    clear_filters: 'Borrar filtros',
    no_requests_found: 'No se encontraron solicitudes con estos filtros.',
    urgent: 'URGENTE',
    contact: 'Contacto',
    preference: 'Preferencia',
    unspecified: 'No especificado',
    cargo_details: 'Detalles de carga',
    type: 'Tipo',
    weight: 'Peso',
    pallets: 'Palets',
    volume: 'Volumen',
    required_truck: 'Camión requerido',
    temp: 'Temp',
    loading: 'Carga',
    unloading: 'Descarga',
    client_notes: 'Notas del cliente',
    view_file: 'Ver',
    download_file: 'Descargar',
    modify_status: 'Modificar estado',
    received_at: 'Recibido en:',
    loading_requests: 'Cargando solicitudes...',
    reply: 'Responder',
    send_reply: 'Enviar Oferta',
    price_eur: 'Precio (€)',
    valid_until: 'Válido hasta',
    reply_history: 'Historial de Respuestas',
    reply_message: 'Mensajes / Oferta',
    reply_success: '¡Respuesta enviada con éxito!',
    create_transport: 'Crear transporte a partir de cotización',
    convert_to_order: 'Crear pedido',
    quote_converted: '¡Pedido creado con éxito!',
    quote_convert_error: 'Error al convertir la cotización en pedido.'
  },
  pl: {
    filter_requests: 'Filtruj zapytania:',
    all_statuses: 'Wszystkie statusy',
    status_new: 'Nowe',
    status_reviewing: 'W trakcie analizy',
    status_contacted: 'Skontaktowany',
    status_quoted: 'Ofiarowane',
    status_accepted: 'Zaakceptowane',
    status_rejected: 'Odrzucone',
    clear_filters: 'Wyczyść filtry',
    no_requests_found: 'Nie znaleziono zapytań z tych filtrów.',
    urgent: 'PILNE',
    contact: 'Kontakt',
    preference: 'Preferencja',
    unspecified: 'Nespecyfikowano',
    cargo_details: 'Szczegóły ładunku',
    type: 'Typ',
    weight: 'Waga',
    pallets: 'Palet',
    volume: 'Objętość',
    required_truck: 'Wymagany camion',
    temp: 'Temp',
    loading: 'Ładowanie',
    unloading: 'Rozładunek',
    client_notes: 'Notatki klienta',
    view_file: 'Podgląd',
    download_file: 'Pobierz',
    modify_status: 'Zmień status',
    received_at: 'Otrzymano o:',
    loading_requests: 'Ładowanie zapytań...',
    reply: 'Odpowiedź',
    send_reply: 'Wyślij ofertę',
    price_eur: 'Cena (€)',
    valid_until: 'Ważne do',
    reply_history: 'Historia odpowiedzi',
    reply_message: 'Wiadomość / Oferta',
    reply_success: 'Odpowiedź wysłana pomyślnie!',
    create_transport: 'Utwórz transport z oferty',
    convert_to_order: 'Utwórz zamówienie',
    quote_converted: 'Zamówienie utworzone pomyślnie!',
    quote_convert_error: 'Błąd podczas konwersji oferty na zamówienie.'
  }
};
const WebsiteQuotesPage = () => {
  const [quotes, setQuotes] = useState<QuoteRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [showNewQuote, setShowNewQuote] = useState(false);
  const qv = useCompactT(QUOTE_VERSIONS);
  const tQuote = useQuoteRequestT();
  const [versions, setVersions] = useState<Record<string, any[]>>({});
  const [versionForm, setVersionForm] = useState({ amount: '', currency: 'EUR', validUntil: '', terms: '', vatCountry: '' });
  const [versionBusy, setVersionBusy] = useState(false);
  const [calcBusy, setCalcBusy] = useState<string | null>(null);
  // Server price + frozen-version payload, per quote. The amount shown in the
  // form always comes from the Pricing Engine, never from a browser formula.
  const [calculated, setCalculated] = useState<Record<string, any>>({});
  // Reason is mandatory when the dispatcher deviates from the calculated price.
  const [adjustReasons, setAdjustReasons] = useState<Record<string, string>>({});
  const {
    t,
    i18n
  } = useTranslation();
  const navigate = useNavigate();
  const currentLang = i18n.language?.substring(0, 2).toLowerCase() || 'ro';
  const tLocal = (key: string) => translations[currentLang]?.[key] || translations['en'][key] || key;
  const loadVersions = async (quoteId: string) => {
    try {
      const { data } = await api.get(`/quotes/${quoteId}/versions`);
      setVersions(prev => ({ ...prev, [quoteId]: Array.isArray(data) ? data : [] }));
    } catch {
      setVersions(prev => ({ ...prev, [quoteId]: [] }));
    }
  };

  const calculateOffer = async (quote: QuoteRequest) => {
    setCalcBusy(quote.id);
    try {
      const { data } = await api.post(`/quotes/${quote.id}/calculate`, {
        vatCountry: versionForm.vatCountry || undefined,
        language: (quote as any).quoteLanguage || currentLang,
      });
      if (!data?.success) {
        toast.error(data?.error === 'distance_required' ? tLocal('calc_no_distance') : qv('qv_error'));
        return;
      }
      setCalculated(prev => ({ ...prev, [quote.id]: data }));
      setVersionForm(prev => ({ ...prev, amount: String(data.net) }));
    } catch (error) {
      console.error('Failed to price quote', error);
      toast.error(qv('qv_error'));
    } finally {
      setCalcBusy(null);
    }
  };

  const createVersion = async (quote: QuoteRequest) => {
    const server = calculated[quote.id];
    if (!server?.versionPayload) {
      toast.error(qv('qv_calc_required'));
      return;
    }
    const base = Number(server.net);
    const entered = versionForm.amount === '' ? base : Number(versionForm.amount);
    if (!Number.isFinite(entered) || entered <= 0) {
      toast.error(qv('qv_error'));
      return;
    }
    const changed = Math.abs(entered - base) > 0.005;
    const reason = String(adjustReasons[quote.id] || '').trim();
    if (changed && reason.length < 3) {
      toast.error(qv('qv_adjust_reason'));
      return;
    }
    setVersionBusy(true);
    try {
      const payload = server.versionPayload;
      await api.post(`/quotes/${quote.id}/versions`, {
        ...payload,
        totalAmount: entered,
        price: { net: entered },
        adjustment: changed ? { baseValue: base, newValue: entered, reason } : undefined,
        currency: versionForm.currency || payload.currency || 'EUR',
        validUntil: versionForm.validUntil || payload.validUntil || null,
        terms: versionForm.terms || null,
        vatCountry: versionForm.vatCountry || payload.vatCountry || null,
      });
      toast.success(qv('qv_created'));
      setVersionForm({ amount: '', currency: 'EUR', validUntil: '', terms: '', vatCountry: '' });
      setCalculated(prev => ({ ...prev, [quote.id]: null }));
      setAdjustReasons(prev => ({ ...prev, [quote.id]: '' }));
      await loadVersions(quote.id);
    } catch (error) {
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
      fetchQuotes();
    } catch (error) {
      console.error('Failed to accept quote version', error);
      toast.error(qv('qv_error'));
    } finally {
      setVersionBusy(false);
    }
  };

  const downloadVersion = async (quote: QuoteRequest, version: number) => {
    try {
      const res = await api.get(`/quotes/${quote.id}/versions/${version}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      // The server names the file after the offer number (HC-Q-YYYY-NNNN).
      const disposition = String(res.headers?.['content-disposition'] || '');
      const named = /filename="?([^";]+)"?/.exec(disposition)?.[1];
      a.download = named || `offer-${quote.id.slice(0, 8)}-v${version}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to download quote version', error);
      toast.error(qv('qv_error'));
    }
  };

  const fetchQuotes = async () => {
    try {
      const {
        data
      } = await api.get('/quotes');
      setQuotes(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch quote requests', error);
      setQuotes([]);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchQuotes();
  }, []);

  useEffect(() => {
    if (expandedQuoteId) loadVersions(expandedQuoteId);
  }, [expandedQuoteId]);
  const updateStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/quotes/${id}`, {
        status
      });
      fetchQuotes();
    } catch (error) {
      console.error('Failed to update quote status', error);
    }
  };

  const handleConvertQuote = async (quote: QuoteRequest) => {
    try {
      const res = await api.post(`/quotes/${quote.id}/convert-to-order`);
      const data = res.data;
      toast.success(tLocal('quote_converted') || 'Comanda a fost creată cu succes!');
      fetchQuotes();
      if (data?.id) navigate(`/orders/${data.id}`);
      else if (data?.orderId) navigate(`/orders/${data.orderId}`);
    } catch (error) {
      console.error('Failed to convert quote', error);
      toast.error(tLocal('quote_convert_error') || 'Eroare la convertirea ofertei în comandă.');
    }
  };
  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      new: 'bg-orange-100 text-orange-800 border-orange-200',
      reviewing: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      contacted: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      quoted: 'bg-purple-100 text-purple-800 border-purple-200',
      accepted: 'bg-green-100 text-green-800 border-green-200',
      rejected: 'bg-red-100 text-red-800 border-red-200'
    };
    const displayStatus = status || 'new';
    return <span className={`px-3 py-1 rounded-full text-xs font-medium border ${colors[displayStatus] || 'bg-surface text-text border-border'}`}>
        {tLocal(`status_${displayStatus}`).toUpperCase()}
      </span>;
  };
  const filteredQuotes = quotes.filter(q => {
    if (statusFilter !== 'all' && q.status !== statusFilter) return false;
    if (dateFilter) {
      const qDate = new Date(q.createdAt).toISOString().split('T')[0];
      if (qDate !== dateFilter) return false;
    }
    return true;
  });
  const statusOptions = [{
    value: 'all',
    label: tLocal('all_statuses')
  }, {
    value: 'new',
    label: tLocal('status_new')
  }, {
    value: 'reviewing',
    label: tLocal('status_reviewing')
  }, {
    value: 'contacted',
    label: tLocal('status_contacted')
  }, {
    value: 'quoted',
    label: tLocal('status_quoted')
  }, {
    value: 'accepted',
    label: tLocal('status_accepted')
  }, {
    value: 'rejected',
    label: tLocal('status_rejected')
  }];
  if (loading) return <div className="p-8">{tLocal('loading_requests')}</div>;
  return <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-surface p-4 rounded-xl border border-border">
        <div className="flex items-center gap-2">
          <Filter className="w-5 h-5 text-text-secondary" />
          <span className="font-medium text-text-secondary">{tLocal('filter_requests')}</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto items-center">
          <div className="w-full sm:w-48 relative z-50">
            <CustomSelect value={statusFilter} onChange={setStatusFilter} options={statusOptions} />
          </div>
          
          <DateField
            value={dateFilter}
            onChange={setDateFilter}
            lang={currentLang}
            allowPast={false}
            className="w-full sm:w-40"
            placeholder={t('date_format_hint', 'DD/MM/YYYY')}
            title={t('date', 'Date')}
          />
          
          {(statusFilter !== 'all' || dateFilter) && <button onClick={() => {
          setStatusFilter('all');
          setDateFilter('');
        }} className="text-sm text-primary hover:text-primary-dark font-medium whitespace-nowrap px-2">
              {tLocal('clear_filters')}
            </button>}
          <button
            type="button"
            onClick={() => setShowNewQuote(true)}
            className="btn-primary flex w-full items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 text-xs font-bold sm:w-auto"
          >
            <Plus className="h-3.5 w-3.5" />
            {tQuote('new_quote')}
          </button>
        </div>
      </div>

      <div className="grid gap-4">
        {filteredQuotes.length === 0 ? <div className="bg-card rounded-xl shadow-sm border border-border">
            <div className="p-8 text-center text-text-secondary">
              {tLocal('no_requests_found')}
            </div>
          </div> : filteredQuotes.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map(quote => {
        const isExpanded = expandedQuoteId === quote.id;
        const createdAtDate = quote.createdAt ? new Date(quote.createdAt) : null;
        return <div key={quote.id} className="bg-card rounded-xl shadow-sm overflow-hidden border border-border transition-all">
                {/* Header Row (Clickable) */}
                <div className="p-4 flex items-center justify-between cursor-pointer hover:bg-surface" onClick={() => setExpandedQuoteId(isExpanded ? null : quote.id)}>
                  <div className="flex items-center gap-4">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-3 flex-wrap">
                        <h3 className="text-lg font-semibold">{quote.companyName}</h3>
                        {(quote.isUrgent || quote.urgentSurcharge) && <span className="bg-red-100 text-red-800 text-xs font-bold px-2 py-0.5 rounded uppercase border border-red-200">
                            ⚡ {tLocal('urgent')}
                          </span>}
                        {quote.adrSurcharge && <span className="bg-amber-100 text-amber-800 text-xs font-bold px-2 py-0.5 rounded border border-amber-200">{t("jsx_ADR", "⚠️ ADR")}</span>}
                        {quote.frigoSurcharge && <span className="bg-blue-100 text-blue-800 text-xs font-bold px-2 py-0.5 rounded border border-blue-200">❄️ {t("eq_frigo", "Frigo")}</span>}
                        {quote.tailLiftSurcharge && <span className="bg-purple-100 text-purple-800 text-xs font-bold px-2 py-0.5 rounded border border-purple-200">🏗️ {t("eq_tail_lift", "Lift")}</span>}
                        {quote.nightSurcharge && <span className="bg-blue-100 text-blue-800 text-xs font-bold px-2 py-0.5 rounded border border-blue-200">{t("jsx_NoapteExp")}</span>}
                        {quote.weekendSurcharge && <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2 py-0.5 rounded border border-emerald-200">{t("jsx_Weekend")}</span>}
                        {quote.holidaySurcharge && <span className="bg-purple-100 text-purple-800 text-xs font-bold px-2 py-0.5 rounded border border-purple-200">{t("jsx_SRbToriL")}</span>}
                        {quote.estimatedPriceAmount != null && <span className="bg-green-100 text-green-800 text-xs font-bold px-2.5 py-0.5 rounded-full border border-green-200 flex items-center gap-1 shadow-sm">{t("jsx_Calculator")}€{quote.estimatedPriceAmount}
                          </span>}
                        {quote.clientEstimateAmount != null && <span className="bg-slate-100 text-slate-600 text-xs font-bold px-2.5 py-0.5 rounded-full border border-slate-200 flex items-center gap-1 shadow-sm" title={qv('qv_client_estimate')}>{qv('qv_client_estimate')}: €{quote.clientEstimateAmount}
                          </span>}
                      </div>
                      <p className="text-sm text-text-secondary mt-1">
                        {createdAtDate ? formatDate(createdAtDate.toISOString().split('T')[0]) : '-'} {createdAtDate ? createdAtDate.toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit'
                  }) : ''} • {quote.loadingLocation} ➔ {quote.unloadingLocation}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    {getStatusBadge(quote.status)}
                    <button className="text-text-light hover:text-text-secondary">
                      {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Collapsible Body */}
                {isExpanded && <div className="border-t border-border bg-surface/30">
                    <div className="flex flex-col lg:flex-row">
                      <div className="p-6 flex-1 border-b lg:border-b-0 lg:border-r border-border">
                        {(quote.estimatedPriceAmount != null || quote.clientEstimateAmount != null || quote.estimatedPrice) && <div className="p-4 bg-green-50 text-green-900 rounded-xl text-sm border border-green-200 mb-6 flex items-center justify-between shadow-sm">
                            <div>
                              <span className="font-bold uppercase text-xs text-green-700 tracking-wider block mb-1">{quote.estimatedPriceAmount != null ? qv('qv_server_price') : t("jsx_EstimarePre")}</span>
                              <span className="text-xl font-extrabold text-green-800">{quote.estimatedPriceAmount != null ? `€${quote.estimatedPriceAmount}` : quote.estimatedPrice}</span>
                              {quote.distanceKm && <span className="text-text-secondary ml-2 font-medium">{t("jsx_DistanRut")}{quote.distanceKm}{t("jsx_km")}</span>}
                              {quote.clientEstimateAmount != null && quote.estimatedPriceAmount != null && (
                                <span className="block text-[11px] text-text-secondary mt-1">{qv('qv_client_estimate')}: €{quote.clientEstimateAmount}</span>
                              )}
                              {quote.priceRulesVersion && (
                                <span className="block text-[10px] text-text-secondary mt-0.5">{qv('qv_rules_version')}: {quote.priceRulesVersion}</span>
                              )}
                            </div>
                          </div>}
                        {(quote.adrSurcharge || quote.frigoSurcharge || quote.urgentSurcharge || quote.tailLiftSurcharge || quote.nightSurcharge || quote.weekendSurcharge || quote.holidaySurcharge) && <div className="p-4 bg-surface rounded-xl border border-border mb-6 shadow-sm">
                            <span className="font-bold uppercase text-xs text-text-secondary tracking-wider block mb-2">{t("jsx_opIuniTarif")}</span>
                            <div className="flex flex-wrap gap-2">
                              {quote.adrSurcharge && <span className="bg-amber-100 text-amber-800 font-bold text-xs px-2.5 py-1 rounded-full border border-amber-300">⚠️ {t("eq_adr", "ADR")}</span>}
                              {quote.frigoSurcharge && <span className="bg-blue-100 text-blue-800 font-bold text-xs px-2.5 py-1 rounded-full border border-blue-300">❄️ {t("eq_frigo", "Frigo")}</span>}
                              {quote.urgentSurcharge && <span className="bg-emerald-100 text-emerald-800 font-bold text-xs px-2.5 py-1 rounded-full border border-emerald-300">⚡ {t("eq_urgent", "Express")}</span>}
                              {quote.tailLiftSurcharge && <span className="bg-purple-100 text-purple-800 font-bold text-xs px-2.5 py-1 rounded-full border border-purple-300">🏗️ {t("eq_tail_lift", "Lift")}</span>}
                              {quote.nightSurcharge && <span className="bg-blue-100 text-blue-800 font-bold text-xs px-2.5 py-1 rounded-full border border-blue-300">{t("jsx_TransitNoap")}</span>}
                              {quote.weekendSurcharge && <span className="bg-emerald-100 text-emerald-800 font-bold text-xs px-2.5 py-1 rounded-full border border-emerald-300">{t("jsx_TransitWeek")}</span>}
                              {quote.holidaySurcharge && <span className="bg-purple-100 text-purple-800 font-bold text-xs px-2.5 py-1 rounded-full border border-purple-300">{t("jsx_TransitSR")}</span>}
                            </div>
                          </div>}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-6 text-sm">
                          <div>
                            <p className="text-text-secondary mb-1 text-xs uppercase font-semibold">{tLocal('contact')}</p>
                            <p className="font-medium">👤 {quote.contactPerson || quote.companyName}</p>
                            <p className="font-medium">📞 {quote.phone}</p>
                            <p className="font-medium">📧 {quote.email}</p>
                            <p className="text-text-secondary mt-1">{tLocal('preference')}: <span className="font-medium text-text-secondary capitalize">{quote.preferredContactMethod || tLocal('unspecified')}</span></p>
                          </div>
                          
                          <div>
                            <p className="text-text-secondary mb-1 text-xs uppercase font-semibold">{tLocal('cargo_details')}</p>
                            <p className="font-medium">📦 {tLocal('type')}: {quote.cargoType || '-'}</p>
                            <p className="font-medium flex items-center gap-1.5"><WeightKgIcon className="w-4 h-4" /> {tLocal('weight')}: {quote.cargoWeightKg ? `${quote.cargoWeightKg} kg` : '-'}</p>
                            <p className="font-medium flex items-center gap-1.5"><PalletIcon className="w-4 h-4" /> {tLocal('pallets')}: {quote.numberOfPallets || '-'}</p>
                            <p className="font-medium">📐 {tLocal('volume')}: {quote.cargoVolumeM3 ? `${quote.cargoVolumeM3} m³` : '-'}</p>
                          </div>

                          <div>
                            <p className="text-text-secondary mb-1 text-xs uppercase font-semibold">{tLocal('required_truck')}</p>
                            <p className="font-medium">🚚 {tLocal('type')}: {quote.truckType || '-'}</p>
                            {quote.temperatureRequired && <p className="font-medium text-primary">❄️ {tLocal('temp')}: {quote.temperatureRequired}</p>}
                          </div>
                        </div>

                        <div className="bg-card rounded-lg border border-border overflow-hidden mb-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-200">
                            <div className="p-4">
                              <p className="text-xs text-text-secondary uppercase tracking-wider font-semibold mb-2 flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-primary"></span> {tLocal('loading')}
                              </p>
                              <p className="font-medium text-base mb-1">{quote.loadingLocation}</p>
                              {(quote.loadingDate || quote.loadingTime) && <p className="text-sm text-text-secondary flex items-center gap-1">
                                  📅 {formatDate(quote.loadingDate)} 🕒 {quote.loadingTime || '-'}
                                </p>}
                            </div>
                            <div className="p-4">
                              <p className="text-xs text-text-secondary uppercase tracking-wider font-semibold mb-2 flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-green-500"></span> {tLocal('unloading')}
                              </p>
                              <p className="font-medium text-base mb-1">{quote.unloadingLocation}</p>
                              {(quote.unloadingDate || quote.unloadingTime) && <p className="text-sm text-text-secondary flex items-center gap-1">
                                  📅 {formatDate(quote.unloadingDate)} 🕒 {quote.unloadingTime || '-'}
                                </p>}
                            </div>
                          </div>
                        </div>

                        {quote.notes && <div className="p-3 bg-orange-50 text-orange-900 rounded-md text-sm border border-orange-100 mb-4">
                            <strong>{tLocal('client_notes')}:</strong> {quote.notes}
                          </div>}

                        {quote.attachmentUrl && <div className="flex items-center gap-3">
                            <a href={quote.attachmentUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-2 px-4 py-2 bg-orange-50 hover:bg-orange-100 text-primary text-sm font-medium rounded-lg transition-colors border border-orange-200">
                              <Eye className="w-4 h-4" />
                              {tLocal('view_file')}
                            </a>
                            <a href={quote.attachmentUrl} download onClick={e => e.stopPropagation()} className="inline-flex items-center gap-2 px-4 py-2 bg-surface hover:bg-border text-text-secondary text-sm font-medium rounded-lg transition-colors border border-border">
                              <Download className="w-4 h-4" />
                              {tLocal('download_file')}
                            </a>
                          </div>}

                        <div className="mt-6 border-t border-border pt-5">
                          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-bold text-text">{qv('qv_title')}</h4>
                              <p className="mt-0.5 text-[11px] text-text-secondary">{qv('qv_hint')}</p>
                            </div>
                          </div>

                          <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                            <label className="text-[10px] font-black uppercase tracking-wider text-text-secondary">
                              {qv('qv_vat_country')}
                              <input
                                value={versionForm.vatCountry}
                                maxLength={2}
                                placeholder="RO"
                                onChange={e => setVersionForm({ ...versionForm, vatCountry: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
                                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2 text-sm font-semibold uppercase text-text outline-none focus:border-primary"
                              />
                            </label>
                            <div className="flex items-end">
                              <button
                                type="button"
                                onClick={() => calculateOffer(quote)}
                                disabled={calcBusy === quote.id}
                                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 text-[12px] font-bold text-primary transition-opacity hover:opacity-90 disabled:opacity-60"
                              >
                                <Calculator className="h-3.5 w-3.5" /> {qv('qv_calc')}
                              </button>
                            </div>
                            {calculated[quote.id] && (
                              <div className="sm:col-span-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-2 text-[11px] text-text-secondary">
                                <div className="font-semibold text-text">
                                  {qv('qv_server_price')}: {calculated[quote.id].currency} {calculated[quote.id].net} · {qv('qv_rules_version')}: {calculated[quote.id].rulesVersion || '—'}
                                </div>
                                <div>
                                  {calculated[quote.id].vat?.treatment === 'unconfigured'
                                    ? qv('qv_vat_unknown')
                                    : `${qv('qv_vat_standard')} ${calculated[quote.id].vat?.rate ?? 0}% → ${calculated[quote.id].currency} ${calculated[quote.id].vat?.vat ?? 0}`}
                                </div>
                              </div>
                            )}
                          </div>
                          <p className="mb-3 text-[11px] text-text-secondary">{qv('qv_calc_hint')}</p>

                          <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                            <label className="text-[10px] font-black uppercase tracking-wider text-text-secondary">
                              {qv('qv_amount')}
                              <input
                                type="number"
                                step="0.01"
                                value={versionForm.amount}
                                onChange={e => setVersionForm({ ...versionForm, amount: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2 text-sm font-semibold text-text outline-none focus:border-primary"
                              />
                            </label>
                            <label className="text-[10px] font-black uppercase tracking-wider text-text-secondary">
                              {qv('qv_currency')}
                              <CustomSelect
                                value={versionForm.currency}
                                onChange={val => setVersionForm({ ...versionForm, currency: val })}
                                options={['EUR', 'RON', 'USD', 'GBP', 'PLN'].map(c => ({ value: c, label: c }))}
                              />
                            </label>
                            <label className="text-[10px] font-black uppercase tracking-wider text-text-secondary">
                              {qv('qv_valid_until')}
                              <input
                                type="date"
                                value={versionForm.validUntil}
                                onChange={e => setVersionForm({ ...versionForm, validUntil: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2 text-sm font-semibold text-text outline-none focus:border-primary"
                              />
                            </label>
                            <label className="text-[10px] font-black uppercase tracking-wider text-text-secondary">
                              {qv('qv_terms')}
                              <input
                                value={versionForm.terms}
                                onChange={e => setVersionForm({ ...versionForm, terms: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2 text-sm font-semibold text-text outline-none focus:border-primary"
                              />
                            </label>
                            <div className="flex items-end">
                              <button
                                type="button"
                                onClick={() => createVersion(quote)}
                                disabled={versionBusy || !calculated[quote.id]}
                                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                              >
                                <Plus className="h-3.5 w-3.5" />                               {qv('qv_new')}
                              </button>
                            </div>
                          </div>
                          {!calculated[quote.id] && (
                            <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-800">
                              {qv('qv_calc_required')}
                            </p>
                          )}
                          {calculated[quote.id] && Number(versionForm.amount || calculated[quote.id].net) !== Number(calculated[quote.id].net) && (
                            <label className="mb-3 block text-[10px] font-black uppercase tracking-wider text-text-secondary">
                              {qv('qv_adjust_reason')}
                              <input
                                value={adjustReasons[quote.id] || ''}
                                onChange={e => setAdjustReasons(prev => ({ ...prev, [quote.id]: e.target.value }))}
                                className="mt-1 h-9 w-full rounded-lg border border-amber-500/40 bg-amber-500/5 px-2 text-sm text-text outline-none focus:border-primary"
                              />
                              <span className="mt-1 block font-normal normal-case tracking-normal text-[11px] text-text-secondary">
                                {qv('qv_adjust_hint')} ({qv('qv_server_price')}: {calculated[quote.id].currency} {calculated[quote.id].net})
                              </span>
                            </label>
                          )}

                          {(versions[quote.id] || []).length === 0 ? (
                            <p className="rounded-lg border border-dashed border-border bg-surface/40 px-3 py-3 text-[11px] font-semibold text-text-secondary">
                              {qv('qv_empty')}
                            </p>
                          ) : (
                            <ReportTable
                              dense
                              maxHeight={260}
                              columns={[
                                { key: 'version', label: qv('qv_version'), align: 'right', type: 'number' },
                                { key: 'totalAmount', label: qv('qv_total'), align: 'right', type: 'currency' },
                                { key: 'currency', label: qv('qv_currency') },
                                { key: 'validUntil', label: qv('qv_valid_until'), type: 'date' },
                                {
                                  key: 'status',
                                  label: qv('qv_status'),
                                  render: (v: any) => (
                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      v === 'accepted' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                        : v === 'superseded' ? 'bg-surface text-text-secondary'
                                          : 'bg-primary/10 text-primary'
                                    }`}>
                                      {v === 'accepted' ? qv('qv_accepted_status') : v === 'superseded' ? qv('qv_superseded') : qv('qv_draft')}
                                    </span>
                                  ),
                                },
                                { key: 'createdByName', label: qv('qv_created_by') },
                                { key: 'createdAt', label: qv('qv_created_at'), type: 'date' },
                                {
                                  key: 'actions',
                                  label: '',
                                  render: (_v: any, row: any) => (
                                    <div className="flex items-center justify-end gap-1">
                                      {row.status !== 'accepted' && (
                                        <button
                                          type="button"
                                          onClick={() => acceptVersion(quote, row.version)}
                                          disabled={versionBusy}
                                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-60"
                                        >
                                          <Check className="h-3 w-3" /> {qv('qv_accept')}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => downloadVersion(quote, row.version)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[10px] font-bold text-text-secondary hover:text-primary"
                                      >
                                        <Download className="h-3 w-3" /> {qv('qv_pdf')}
                                      </button>
                                    </div>
                                  ),
                                },
                              ]}
                              rows={versions[quote.id] || []}
                            />
                          )}
                        </div>

                        <QuoteReplyForm quoteId={quote.id} replies={quote.replies} tLocal={tLocal} onReplyAdded={fetchQuotes} />
                      </div>
                      
                      <div className="p-6 lg:w-64 bg-card flex flex-col gap-2 relative z-10" onClick={e => e.stopPropagation()}>
                        <p className="text-xs text-text-secondary text-center mb-1 font-semibold uppercase">{tLocal('modify_status')}</p>
                        
                        <CustomSelect value={quote.status} onChange={val => updateStatus(quote.id, val)} options={statusOptions.filter(o => o.value !== 'all')} />

                        {(quote.status === 'quoted' || quote.status === 'accepted') && (
                          <button 
                            onClick={e => {
                              e.stopPropagation();
                              if (quote.status !== 'accepted') handleConvertQuote(quote);
                            }} 
                            disabled={quote.status === 'accepted'}
                            className={`mt-4 w-full px-4 py-2 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 ${quote.status === 'accepted' ? 'bg-green-500 cursor-not-allowed' : 'bg-primary hover:bg-primary/90'}`}
                          >
                            <Truck className="w-4 h-4" />
                            {quote.status === 'accepted' ? tLocal('quote_converted') || 'Order Created' : tLocal('convert_to_order')}
                          </button>
                        )}

                        <div className="mt-auto pt-4 border-t border-border text-center">
                          <p className="text-xs text-text-light">{tLocal('received_at')}</p>
                          <p className="text-sm font-medium text-text-secondary">
                            {createdAtDate ? `${createdAtDate.toLocaleDateString('en-GB')} ${createdAtDate.toLocaleTimeString('en-GB', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}` : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>}
              </div>;
      })}
      </div>
      <Pagination currentPage={currentPage} totalItems={filteredQuotes.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />

      <QuoteRequestModal
        isOpen={showNewQuote}
        onClose={() => setShowNewQuote(false)}
        onCreated={() => { fetchQuotes(); setCurrentPage(1); setStatusFilter('all'); setDateFilter(''); }}
      />
    </div>;
};
export default WebsiteQuotesPage;