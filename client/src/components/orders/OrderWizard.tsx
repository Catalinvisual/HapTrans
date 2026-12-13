import { useState, useEffect, useRef, useMemo } from 'react';
import { useDialogKeyboard } from '../../hooks/useDialogKeyboard';
import { useEntityEditing } from '../../hooks/useEntityEditing';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, Save, Loader2, ArrowRight, ArrowLeft, Plus, Trash2, Box, Package, MapPin, FileText, ChevronDown, Calculator, Fuel, AlertTriangle, TrendingUp, TrendingDown, CheckCircle2, ShieldAlert, HelpCircle } from 'lucide-react';
import api from '../../lib/api';
import toast from 'react-hot-toast';
import AddressAutocomplete from '../AddressAutocomplete';
import CompanyAutocomplete from '../CompanyAutocomplete';
import CustomDatePicker from '../CustomDatePicker';
import AppointmentSemantics from '../AppointmentSemantics';
import { summariseAppointment } from '../../lib/stopAppointment';
import PalletIcon from '../icons/PalletIcon';
import WeightKgIcon from '../icons/WeightKgIcon';
import AdrCargoSection from './AdrCargoSection';
import ClientFormDrawer, { EMPTY_CLIENT_FORM } from '../ClientFormDrawer';
import { calculateLdm, calculateVolumeCbm, hasNoCapacityData } from '../../lib/cargoCalc';
import { fmtMoney } from '../../lib/format';
import { moveFieldFocus } from '../../lib/fieldNavigation';
import AdvanceStopAction from '../trips/AdvanceStopAction';
import { normalizeTransportType } from '../../lib/transportType';
import { COST_ESTIMATE, MISSING_FIELDS, translateMissing, useCompactT } from '../../lib/financeExtraI18n';
import { currencyPlainOptions } from '../../lib/currencyOptions';
import { useAuthStore } from '../../store/authStore';
import { canSeeFinancials } from '../../lib/navPermissions';
export interface OrderWizardPrefill {
  pickupAddress?: string;
  deliveryAddress?: string;
  pickupDate?: string;
  contactPerson?: string;
  contactPhone?: string;
  clientName?: string;
  notes?: string;
  /** Price proposed by the quick calculator (same engine as the website). */
  price?: string | number;
  weightKg?: number | string;
  pallets?: number | string;
  adr?: boolean;
}
interface OrderWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Called after a stop checkpoint moved, so the list behind the modal reloads. */
  onStopsAdvanced?: () => void;
  orderId?: string | null;
  initialStep?: number;
  highlightSection?: string | null;
  isPortal?: boolean;
  prefill?: OrderWizardPrefill | null;
}
// Step titles live in the wizard: the interface keeps seven languages, and a
// missing catalogue entry used to fall back to English on the visible labels.
const STEP_TITLES: Record<string, Record<string, string>> = {
  stepGeneral: {
    ro: 'Informații generale', en: 'General Info', nl: 'Algemene informatie',
    de: 'Allgemeine Informationen', fr: 'Informations générales',
    es: 'Información general', pl: 'Informacje ogólne',
  },
  stepRoute: {
    ro: 'Ridicare și livrare', en: 'Pickup & Delivery', nl: 'Ophalen & leveren',
    de: 'Abholung & Lieferung', fr: 'Enlèvement & livraison',
    es: 'Recogida y entrega', pl: 'Załadunek i dostawa',
  },
  stepCargo: {
    ro: 'Articole de marfă', en: 'Cargo Items', nl: 'Ladingartikelen',
    de: 'Frachtstücke', fr: 'Articles de fret',
    es: 'Artículos de carga', pl: 'Pozycje ładunku',
  },
};

const STEPS = [{
  id: 'general',
  titleKey: 'stepGeneral',
  fallbackTitle: 'General Info',
  icon: FileText
}, {
  id: 'route',
  titleKey: 'stepRoute',
  fallbackTitle: 'Pickup & Delivery',
  icon: MapPin
}, {
  id: 'cargo',
  titleKey: 'stepCargo',
  fallbackTitle: 'Cargo Items',
  icon: Box
}];
interface SelectOpt {
  value: string;
  label: string;
}
function ModalSelect({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  id
}: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOpt[];
  placeholder?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dropPos, setDropPos] = useState({
    top: 0,
    left: 0,
    width: 0
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (btnRef.current && !btnRef.current.contains(e.target as Node) && dropRef.current && !dropRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const [openIndex, setOpenIndex] = useState(-1);
  const closeMenu = (restoreFocus = true) => {
    setOpen(false);
    setOpenIndex(-1);
    if (restoreFocus) btnRef.current?.focus();
  };
  const toggle = () => {
    if (open) {
      closeMenu();
      return;
    }
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const dropdownHeight = Math.min(250, options.length * 40 + 8); // cap height estimate at 250px since we might have scrollbar
      const spaceBelow = window.innerHeight - r.bottom;
      const spaceAbove = r.top;
      let top = r.bottom + 4;
      if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
        // Position above the button, ensuring we account for actual dropdown max height
        top = r.top - dropdownHeight - 4;
      }
      setDropPos({
        top,
        left: r.left,
        width: r.width
      });
    }
    setOpenIndex(Math.max(0, options.findIndex(o => o.value === value)));
    setOpen(true);
  };

  // While the menu is open every arrow belongs to it: without this the focus
  // stays on the dialog and the browser scrolls the page behind it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const navKeys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Escape', ' '];
      const isTypeAhead =
        e.key.length === 1 && /\S/.test(e.key) && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!navKeys.includes(e.key) && !isTypeAhead) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'ArrowDown') {
        setOpenIndex(i => (i + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        setOpenIndex(i => (i - 1 + options.length) % options.length);
      } else if (e.key === 'Home') {
        setOpenIndex(0);
      } else if (e.key === 'End') {
        setOpenIndex(options.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        const opt = options[openIndex];
        if (opt) {
          onChange(opt.value);
          closeMenu();
        }
      } else if (e.key === 'Escape') {
        closeMenu();
      } else if (isTypeAhead) {
        const start = openIndex >= 0 ? openIndex : 0;
        const ordered = [...options.slice(start + 1), ...options.slice(0, start + 1)];
        const match = ordered.find(o => String(o.label).toLowerCase().startsWith(e.key.toLowerCase()));
        if (match) setOpenIndex(options.indexOf(match));
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, openIndex, options, onChange]);

  useEffect(() => {
    if (!open || openIndex < 0) return;
    const el = dropRef.current?.querySelectorAll('[role="option"]')[openIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, openIndex]);
  const selected = options.find(o => o.value === value);
  return <>
      <button id={id} type="button" ref={btnRef} onClick={toggle} aria-haspopup="listbox" aria-expanded={open} onKeyDown={(e) => {
      if (open) return;
      // Enter/Space opens the list; arrows move to the next/previous field so a
      // dropdown chosen with Enter does not reopen on the way to the next input.
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        toggle();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (moveFieldFocus(e.key === 'ArrowDown' ? 1 : -1)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    }} className="input w-full flex items-center justify-between cursor-pointer hover:border-primary/60 transition-colors text-left">
        <span className={selected ? 'text-text font-medium' : 'text-text-secondary'}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-text-secondary flex-shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && typeof document !== 'undefined' && createPortal(<div ref={dropRef} className="fixed z-[25000] bg-card border border-border rounded-xl shadow-2xl overflow-hidden" style={{
      top: dropPos.top,
      left: dropPos.left,
      width: dropPos.width
    }}>
      <div role="listbox" className="overflow-y-auto max-h-[250px] custom-scrollbar py-1">
          {options.map((opt, optIndex) => <div key={opt.value} role="option" data-kb-active={optIndex === openIndex ? 'true' : undefined} aria-selected={opt.value === value} onMouseDown={e => {
        e.preventDefault();
        onChange(opt.value);
        closeMenu();
      }} className={`px-4 py-2.5 text-sm cursor-pointer transition-colors flex items-center gap-2 border-l-2
                ${opt.value === value ? 'bg-primary/10 border-primary text-primary font-semibold' : optIndex === openIndex ? 'bg-primary/5 border-primary/40 text-text' : 'border-transparent hover:bg-primary/5 hover:border-primary/30 text-text'}`}>
              {opt.label}
            </div>)}
      </div>
        </div>, document.body)}
    </>;
}

const normalizeAddr = (str?: string) => (str || '').toLowerCase().trim().replace(/[,\s.-]+/g, ' ');

const isSameLocation = (
  loc1?: { address?: string; latitude?: number | null; longitude?: number | null } | null,
  loc2?: { address?: string; latitude?: number | null; longitude?: number | null } | null
) => {
  if (!loc1 || !loc2) return false;
  const a1 = normalizeAddr(loc1.address);
  const a2 = normalizeAddr(loc2.address);
  if (a1 && a2 && a1 === a2) return true;
  if (loc1.latitude && loc1.longitude && loc2.latitude && loc2.longitude) {
    const latDiff = Math.abs(Number(loc1.latitude) - Number(loc2.latitude));
    const lngDiff = Math.abs(Number(loc1.longitude) - Number(loc2.longitude));
    if (latDiff < 0.0005 && lngDiff < 0.0005) return true;
  }
  return false;
};

// The wizard is mounted fresh each time it opens (its key includes the order,
// step and highlight). Re-requesting the whole client list and the diesel price
// on every open delayed the modal, so both are reused for the session.
let clientsCache: any[] | null = null;
let clientsRequest: Promise<any[]> | null = null;

function fetchClientsCached(): Promise<any[]> {
  if (clientsCache) return Promise.resolve(clientsCache);
  if (!clientsRequest) {
    clientsRequest = api.get('/clients')
      .then((res) => {
        clientsCache = Array.isArray(res.data) ? res.data : [];
        return clientsCache;
      })
      .catch((error) => {
        clientsRequest = null;
        throw error;
      });
  }
  return clientsRequest;
}

const DIESEL_PRICE_TTL_MS = 10 * 60 * 1000;
let dieselPriceCache: { value: number | null; at: number } | null = null;

function fetchDieselPriceCached(): Promise<number | null> {
  if (dieselPriceCache && Date.now() - dieselPriceCache.at < DIESEL_PRICE_TTL_MS) {
    return Promise.resolve(dieselPriceCache.value);
  }
  return api.get('/routing/diesel-prices').then((res) => {
    const raw = res.data?.find((p: any) => p.country === 'NL')?.price;
    const value = raw == null ? null : Number(raw);
    dieselPriceCache = { value: Number.isFinite(value as number) ? value : null, at: Date.now() };
    return dieselPriceCache.value;
  });
}

// Using CustomDatePicker instead of inline DateTimeInput

export default function OrderWizard({
  isOpen,
  onClose,
  onSaved,
  onStopsAdvanced,
  orderId,
  initialStep,
  highlightSection,
  isPortal,
  prefill,
}: OrderWizardProps) {
  const {
    t,
    i18n,
  } = useTranslation();
  const stepTitle = (step: (typeof STEPS)[number]) => {
    const language = String(i18n?.language || 'en').slice(0, 2).toLowerCase();
    return STEP_TITLES[step.titleKey]?.[language] || step.fallbackTitle;
  };
  const [loading, setLoading] = useState(false);
  // The cost estimator shows company costs and profit, so it is financial data.
  // Accounts without Financial access see the order price only.
  const user = useAuthStore((s) => s.user);
  const showFinancials = canSeeFinancials(user);
  const [clients, setClients] = useState<any[]>([]);
  // Stops of the trip that carries this order. They stay read-only here: the
  // footer only advances the next checkpoint the driver app reports.
  const [tripStops, setTripStops] = useState<any[]>([]);
  const [tripStatus, setTripStatus] = useState<string | null>(null);

  // Co-editing: the record version this form loaded, the colleagues who have
  // the same form open, and the last refusal from the server. These three drive
  // one thin strip in the header, nothing more.
  const versionRef = useRef<number | null>(null);
  const [editConflict, setEditConflict] = useState<any>(null);
  const [staleCopy, setStaleCopy] = useState(false);
  const editingPeers = useEntityEditing('Order', orderId || null);

  // A client can be created without leaving the wizard: the same drawer the
  // clients page uses opens on top, and the new client is selected on save.
  const [showClientForm, setShowClientForm] = useState(false);
  const [clientForm, setClientForm] = useState<any>({ ...EMPTY_CLIENT_FORM });
  const [savingClient, setSavingClient] = useState(false);

  const resolveTargetStep = (h?: string | null, s?: number | null) => {
    if (h) {
      const lower = String(h).toLowerCase();
      if (['cargo', 'weight', 'ldm', 'volume', 'pallet', 'quantity', 'box', 'item', 'kg', 'cbm', 'adr', 'temp'].some(k => lower.includes(k))) return 2;
      if (['stop', 'pickup', 'delivery', 'route', 'gps', 'time', 'date', 'address', 'window', 'late', 'loc'].some(k => lower.includes(k))) return 1;
      if (['general', 'client', 'price', 'ref', 'priority', 'type', 'status'].some(k => lower.includes(k))) return 0;
    }
    if (typeof s === 'number' && s >= 0 && s <= 2) {
      return s;
    }
    return 0;
  };

  const [currentStep, setCurrentStep] = useState<number>(() => resolveTargetStep(highlightSection, initialStep));
  const [isHighlightDismissed, setIsHighlightDismissed] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIsHighlightDismissed(false);
      setIsCostRecalculated(false);
      setCurrentStep(resolveTargetStep(highlightSection, initialStep));
    }
  }, [isOpen, initialStep, highlightSection, orderId]);

  // Cost estimator state. Every number comes from the central cost model
  // (truck profile, driver profile, toll rules); nothing is hardcoded here.
  const [costEstimate, setCostEstimate] = useState<any>(null);
  const [costLoading, setCostLoading] = useState(false);
  const [isCostRecalculated, setIsCostRecalculated] = useState(false);
  const [estimateTruckId, setEstimateTruckId] = useState('');
  const [estimateDriverId, setEstimateDriverId] = useState('');
  const [estimateDistanceKm, setEstimateDistanceKm] = useState('');
  const [estimateToll, setEstimateToll] = useState('');
  const [estimateMargin, setEstimateMargin] = useState('');
  const [trucks, setTrucks] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [confirmedUnprofitable, setConfirmedUnprofitable] = useState(false);
  const tc = useCompactT(COST_ESTIMATE);
  const tm = useCompactT(MISSING_FIELDS);


  const [form, setForm] = useState({
    clientId: '',
    customerReference: '',
    internalReference: '',
    priority: 'normal',
    transportType: 'ftl',
    price: '',
    currency: 'EUR',
    notes: '',
    contactPerson: '',
    contactPhone: '',
    equipmentRequirements: [] as string[]
  });
  const currencySymbol = form.currency === 'EUR' ? '€' : form.currency === 'USD' ? '$' : form.currency;
  const emptyStop = {
    companyName: '',
    address: '',
    city: '',
    country: '',
    postalCode: '',
    scheduledDate: '',
    scheduledTime: '',
    latitude: null as number | null,
    longitude: null as number | null,
    contactPerson: '',
    phone: '',
    dateTo: '',
    timeUntil: '',
    reference: '',
    notes: ''
  };
  const emptyCargo = {
    description: '',
    quantity: 1,
    weightKg: '',
    volumeCbm: '',
    ldm: '',
    unit: 'pallet',
    lengthCm: '',
    widthCm: '',
    heightCm: '',
    stackable: false,
    fragile: false,
    isAdr: false,
    adrClass: '',
    adrUnNumber: '',
    unNumber: '',
    properShippingName: '',
    technicalName: '',
    packingGroup: null as string | null,
    tunnelRestrictionCode: '',
    transportCategory: undefined as number | undefined,
    limitedQuantity: false,
    exceptedQuantity: false,
    environmentalHazard: false,
    adrTransportType: 'packages' as 'packages' | 'bulk' | 'tank',
    adrPackagingCode: '',
    adrPackagingDescription: '',
    adrPackagingCount: undefined as number | undefined,
    adrNetMassKg: '',
    adrGrossMassKg: '',
    adrVolumeLiters: '',
    adrBatteryDetails: undefined as any,
    adrWaste: false,
    adrEmptyUncleaned: false,
    isTemperatureControlled: false,
    requiredTemperature: ''
  };
  const [pickup, setPickup] = useState({
    ...emptyStop
  });
  const [dropoff, setDropoff] = useState({
    ...emptyStop
  });
  const [extraStops, setExtraStops] = useState<any[]>([]);
  const [cargoItems, setCargoItems] = useState<any[]>([]);
  useEffect(() => {
    if (isOpen) {
      if (!isPortal) {
        fetchClientsCached().then(setClients).catch(() => undefined);
      }

      if (!isPortal) {
        fetchDieselPriceCached().then((nlPrice) => {
          if (nlPrice) setFuelPrice(nlPrice);
        }).catch(() => undefined);
      }

      if (orderId) {
        (async () => {
          const targetApi = isPortal ? (await import('../../lib/portalApi')).default : api;
          const endpoint = isPortal ? `/portal/orders/${orderId}` : `/orders/${orderId}`;
          targetApi.get(endpoint).then(res => {
          const order = res.data;
          setTripStops(Array.isArray(order?.trip?.stops) ? order.trip.stops : []);
          setTripStatus(order?.trip?.status || null);
          versionRef.current = order?.version ?? null;
          setEditConflict(null);
          setStaleCopy(false);
          setForm({
            clientId: order?.client?.id || order?.clientId || '',
            customerReference: order?.customerReference || '',
            internalReference: order?.internalReference || '',
            priority: order?.priority || 'normal',
            transportType: normalizeTransportType(order?.transportType),
            price: order?.price?.toString() || '',
            currency: order?.currency || 'EUR',
            notes: order?.notes || '',
            contactPerson: order?.contactPerson || '',
            contactPhone: order?.contactPhone || '',
            equipmentRequirements: Array.isArray(order?.equipmentRequirements) ? order.equipmentRequirements : (typeof order?.equipmentRequirements === 'string' ? [order.equipmentRequirements] : [])
          });
          const stopsArray = Array.isArray(order?.stops) ? order.stops : [];
          const p = stopsArray.find((s: any) => s.type === 'pickup') || {};
          const d = stopsArray.find((s: any) => s.type === 'dropoff') || {};
          setPickup({
            companyName: p.companyName || '',
            address: p.address || '',
            city: p.city || '',
            country: p.country || '',
            postalCode: p.postalCode || '',
            scheduledDate: p.dateFrom || (p.scheduledDate ? String(p.scheduledDate).slice(0, 10) : ''),
            scheduledTime: p.timeFrom || p.scheduledTime || '',
            latitude: p.latitude ? parseFloat(p.latitude) : null,
            longitude: p.longitude ? parseFloat(p.longitude) : null,
            contactPerson: p.contactPerson || '',
            phone: p.phone || '',
            dateTo: p.dateTo || '',
            timeUntil: p.timeUntil || '',
            reference: p.reference || '',
            notes: p.notes || ''
          });
          setDropoff({
            companyName: d.companyName || '',
            address: d.address || '',
            city: d.city || '',
            country: d.country || '',
            postalCode: d.postalCode || '',
            scheduledDate: d.dateFrom || (d.scheduledDate ? String(d.scheduledDate).slice(0, 10) : ''),
            scheduledTime: d.timeFrom || d.scheduledTime || '',
            latitude: d.latitude ? parseFloat(d.latitude) : null,
            longitude: d.longitude ? parseFloat(d.longitude) : null,
            contactPerson: d.contactPerson || '',
            phone: d.phone || '',
            dateTo: d.dateTo || '',
            timeUntil: d.timeUntil || '',
            reference: d.reference || '',
            notes: d.notes || ''
          });
          setCargoItems(Array.isArray(order?.cargoItems) && order.cargoItems.length > 0 ? order.cargoItems.map((c: any) => ({
            id: c.id,
            description: c.description || '',
            quantity: c.quantity || 1,
            weightKg: c.weightKg?.toString() || '',
            volumeCbm: c.volumeCbm?.toString() || '',
            ldm: c.ldm?.toString() || '',
            unit: c.unit || 'pallet',
            lengthCm: c.lengthCm?.toString() || '',
            widthCm: c.widthCm?.toString() || '',
            heightCm: c.heightCm?.toString() || '',
            stackable: Boolean(c.stackable),
            fragile: Boolean(c.fragile),
            isAdr: Boolean(c.isAdr || c.adrClass || c.unNumber || c.adrUnNumber),
            unNumber: c.unNumber || c.adrUnNumber || '',
            adrUnNumber: c.adrUnNumber || c.unNumber || '',
            properShippingName: c.properShippingName || '',
            technicalName: c.technicalName || '',
            adrClass: c.adrClass || '',
            classificationCode: c.classificationCode || '',
            packingGroup: c.packingGroup || null,
            tunnelRestrictionCode: c.tunnelRestrictionCode || '',
            transportCategory: c.transportCategory,
            dangerLabels: c.dangerLabels || '',
            specialProvisions: c.specialProvisions || '',
            limitedQuantity: Boolean(c.limitedQuantity),
            exceptedQuantity: Boolean(c.exceptedQuantity),
            environmentalHazard: Boolean(c.environmentalHazard),
            adrTransportType: c.adrTransportType || 'packages',
            adrPackagingCode: c.adrPackagingCode || '',
            adrPackagingDescription: c.adrPackagingDescription || '',
            adrPackagingCount: c.adrPackagingCount,
            adrNetMassKg: c.adrNetMassKg?.toString() || '',
            adrGrossMassKg: c.adrGrossMassKg?.toString() || '',
            adrVolumeLiters: c.adrVolumeLiters?.toString() || '',
            adrBatteryDetails: c.adrBatteryDetails || undefined,
            adrWaste: Boolean(c.adrWaste),
            adrEmptyUncleaned: Boolean(c.adrEmptyUncleaned),
            isTemperatureControlled: Boolean(c.isTemperatureControlled || c.requiresTemperatureControl),
            requiredTemperature: (c.requiredTemperature ?? c.temperatureMin ?? '')?.toString(),
            temperatureMin: c.temperatureMin?.toString() || '',
            temperatureMax: c.temperatureMax?.toString() || '',
          })) : [{
            ...emptyCargo
          }]);
          const sortedStops = [...stopsArray].sort((a: any, b: any) => (a.sequence || 0) - (b.sequence || 0));
          const middle = sortedStops.length > 2 ? sortedStops.slice(1, -1) : [];
          setExtraStops(middle.map((s: any) => ({
            companyName: s.companyName || '',
            address: s.address || '',
            city: s.city || '',
            country: s.country || '',
            postalCode: s.postalCode || '',
            scheduledDate: s.dateFrom || (s.scheduledDate ? String(s.scheduledDate).slice(0, 10) : ''),
            scheduledTime: s.timeFrom || s.scheduledTime || '',
            latitude: s.latitude ? parseFloat(s.latitude) : null,
            longitude: s.longitude ? parseFloat(s.longitude) : null,
            contactPerson: s.contactPerson || '',
            phone: s.phone || '',
            dateTo: s.dateTo || '',
            timeUntil: s.timeUntil || '',
            reference: s.reference || '',
            notes: s.notes || ''
          })));
          if (order.estimatedCost !== undefined && order.estimatedCost !== null) {
            setCostEstimate({
              totalCost: Number(order.estimatedCost),
              profit: Number(order.estimatedProfit ?? 0),
              distanceKm: Number(order.distanceKm ?? 0),
              fuelCost: 0,
              tollCost: 0
            });
          }
        }).catch(() => {
            toast.error(t('order_load_failed', 'Failed to load order details.'));
          });
        })();
      } else {
        (async () => {
          try {
            const refApi = isPortal ? (await import('../../lib/portalApi')).default : api;
            const endpoint = isPortal ? '/portal/orders/next-reference' : '/orders/next-reference';
            const res = await refApi.get(`${endpoint}?t=${Date.now()}`);
            const nextRef = res.data?.nextReference || '';
            setForm(prev => ({ ...prev, internalReference: nextRef, orderNumber: nextRef }));
          } catch {
            // The reference is assigned by the server on save; a failed
            // preview must not write anything to the console.
          }
        })();

        setForm({
          clientId: '',
          customerReference: '',
          internalReference: '',
          priority: 'normal',
          transportType: 'ftl',
          price: '',
          currency: 'EUR',
          notes: '',
          contactPerson: '',
          contactPhone: '',
          equipmentRequirements: []
        });
        setPickup({
          ...emptyStop
        });
        setDropoff({
          ...emptyStop
        });
        setExtraStops([]);
        setTripStops([]);
        setTripStatus(null);
        setCargoItems([{
          ...emptyCargo
        }]);

        if (prefill) {
          setPickup(prev => ({ ...prev, address: prefill.pickupAddress || '', scheduledDate: prefill.pickupDate || '' }));
          setDropoff(prev => ({ ...prev, deliveryAddress: prefill.deliveryAddress || '' }));
          setForm(prev => ({
            ...prev,
            contactPerson: prefill.contactPerson || '',
            contactPhone: prefill.contactPhone || '',
            notes: prefill.notes || '',
            price: prefill.price !== undefined && prefill.price !== null ? String(prefill.price) : prev.price,
          }));
          if (prefill.weightKg || prefill.pallets || prefill.adr) {
            setCargoItems(prev => prev.map((c, i) => i === 0 ? ({
              ...c,
              weightKg: prefill.weightKg ? String(prefill.weightKg) : c.weightKg,
              quantity: prefill.pallets ? Number(prefill.pallets) : c.quantity,
              isAdr: Boolean(prefill.adr) || c.isAdr,
            }) : c));
          }
        }
      }
      // Removed setCurrentStep(0) so the modal respects initialStep / highlightSection
    }
  }, [isOpen, orderId, prefill]);

  // A colleague saved this order while the form is open. The fields the user is
  // typing in are never replaced: the header just says the copy is stale.
  useEffect(() => {
    if (!isOpen || !orderId) {
      setStaleCopy(false);
      return;
    }
    const onEntityUpdated = (event: any) => {
      const detail = event?.detail;
      if (detail?.entityType !== 'Order' || String(detail.entityId) !== String(orderId)) return;
      setStaleCopy(true);
    };
    window.addEventListener('hapcargo:entity-updated', onEntityUpdated);
    return () => window.removeEventListener('hapcargo:entity-updated', onEntityUpdated);
  }, [isOpen, orderId]);
  useEffect(() => {
    setCostEstimate((prev: any) => {
      if (!prev) return prev;
      const agreedPrice = parseFloat(form.price) || 0;
      const profit = prev.totalCost !== null && agreedPrice > 0 ? agreedPrice - prev.totalCost : null;
      if (prev.agreedPrice === agreedPrice && prev.profit === profit) return prev;
      return { ...prev, agreedPrice, profit };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.price]);

  useEffect(() => {
    if (!isOpen) return;
    api.get('/trucks')
      .then(r => setTrucks(Array.isArray(r.data) ? r.data : (r.data?.trucks || [])))
      .catch(() => {});
    api.get('/drivers')
      .then(r => setDrivers(Array.isArray(r.data) ? r.data : (r.data?.drivers || [])))
      .catch(() => {});
    // The internal margin is not part of the public tariff any more: it is
    // read from the dated rules (authenticated endpoint) instead.
    api.get('/pricing/rules')
      .then(r => {
        const rule = (r.data?.rules || []).find((x: any) => x.key === 'default_margin_pct');
        const configured = Number(rule?.value);
        if (rule?.state === 'active' && Number.isFinite(configured)) setEstimateMargin(String(configured));
      })
      .catch(() => {});
  }, [isOpen]);

  const handleCalculateCost = async () => {
    if (!(Number(estimateDistanceKm) > 0) && (!pickup.latitude || !pickup.longitude || !dropoff.latitude || !dropoff.longitude)) {
      toast.error(t('cost_calc_no_coords', 'Please validate pickup and delivery addresses first (Step 2).'));
      return;
    }
    try {
      setCostLoading(true);
      const totalWeightKg = cargoItems.reduce((sum: number, c: any) => sum + (parseFloat(c.weightKg) || 0), 0);
      const totalPallets = cargoItems.reduce((sum: number, c: any) => sum + (parseInt(c.quantity) || 0), 0);
      const hasAdr = cargoItems.some((c: any) => c.isAdr);
      const manualKm = Number(estimateDistanceKm);
      let distanceKm = manualKm > 0 ? manualKm : 0;
      let durationText = '';
      let tollAvailable = false;
      let parsedToll: number | null = null;
      if (!(manualKm > 0)) {
        const res = await api.get('/routing/estimate', {
          params: {
            fromLat: pickup.latitude,
            fromLng: pickup.longitude,
            toLat: dropoff.latitude,
            toLng: dropoff.longitude,
            weightKg: totalWeightKg || undefined,
          },
        });
        distanceKm = Number(res.data?.distanceKm) || 0;
        durationText = String(res.data?.durationText || '');
        const tollStatus = res.data?.tollStatus;
        const tollCost = res.data?.tollCost;
        tollAvailable = tollStatus === 'calculated' && Number.isFinite(Number(tollCost));
        parsedToll = tollAvailable ? Number(tollCost) : null;
      }

      // Internal cost: the central model, fed only with TMS data.
      const [costRes, priceRes] = await Promise.all([
        api.post('/finance/cost-estimate', {
          distanceKm,
          tollCost: parsedToll === null && estimateToll !== '' ? Number(estimateToll) || 0 : parsedToll,
          truckId: estimateTruckId || undefined,
          driverId: estimateDriverId || undefined,
          revenue: parseFloat(form.price) || undefined,
          targetMarginPercent: estimateMargin === '' ? undefined : Number(estimateMargin),
        }).then(r => r.data).catch(() => null),
        api.post('/pricing/quote', {
          distanceKm,
          weightKg: totalWeightKg || 5000,
          pallets: totalPallets || 10,
          // The selected transport type is the business classification; the
          // engine must not infer FTL/groupage from the pallet count.
          transportMode: normalizeTransportType(form.transportType),
          adr: hasAdr,
          urgent: form.priority === 'critical',
          profitMarginPercent: estimateMargin === '' ? undefined : Number(estimateMargin),
        }).then(r => r.data).catch(() => null),
      ]);

      if (!costRes && !priceRes) {
        toast.error(t('cost_calc_error', 'Cost calculation failed. Please try again.'));
        return;
      }

      const totalCost = costRes?.costComplete ? Number(costRes.total) : null;
      const agreedPrice = parseFloat(form.price) || 0;
      setCostEstimate({
        distanceKm,
        durationText,
        tollCost: parsedToll,
        tollAvailable,
        fuelCost: costRes?.components?.fuel?.value ?? null,
        fuelIncluded: Boolean(costRes?.components?.fuel?.includedInRate),
        maintenanceCost: costRes?.components?.maintenance?.value ?? null,
        fixedCost: costRes?.components?.fixed?.value ?? null,
        vehicleCost: costRes?.components?.vehicle?.value ?? null,
        driverCost: costRes?.components?.driver?.value ?? null,
        totalCost,
        partialTotal: costRes && costRes.total !== null && costRes.total !== undefined ? Number(costRes.total) : null,
        costComplete: Boolean(costRes?.costComplete),
        missingFields: costRes?.missingFields || [],
        truckLabel: costRes?.truck?.plate || null,
        // One pricing source for every flow: the client price comes from the
        // Pricing Engine, never from a second formula over the internal cost.
        priceRange: priceRes?.success
          ? { min: priceRes.minEstimate, max: priceRes.maxEstimate, recommended: priceRes.recommendedPrice, margin: priceRes.marginPercent, basis: 'tariff' as const }
          : null,
        agreedPrice,
        profit: totalCost !== null && agreedPrice > 0 ? agreedPrice - totalCost : null,
      });
      setIsCostRecalculated(true);
      setConfirmedUnprofitable(false);
    } catch (err) {
      toast.error(t('cost_calc_error', 'Cost calculation failed. Please try again.'));
    } finally {
      setCostLoading(false);
    }
  };

  const handleNext = () => {
    if (currentStep === 0) {
      if (!isPortal && !form.clientId) {
        toast.error(t('select_client_required', 'Vă rugăm să selectați un client înainte de a continua.'));
        return;
      }
    }
    if (currentStep === 1) {
      // Validate pickup
      if (!pickup.address?.trim()) {
        toast.error(t('pickup_address_required', 'Adresa de preluare este obligatorie.'));
        return;
      }
      if (!pickup.latitude || !pickup.longitude) {
        toast.error(t('pickup_no_gps', 'Locația de preluare nu are coordonate GPS valide. Vă rugăm să selectați o adresă din listă.'));
        return;
      }
      if (!pickup.scheduledDate) {
        toast.error(t('pickup_date_required', 'Data de preluare este obligatorie.'));
        return;
      }
      // Validate dropoff
      if (!dropoff.address?.trim()) {
        toast.error(t('dropoff_address_required', 'Adresa de livrare este obligatorie.'));
        return;
      }
      if (!dropoff.latitude || !dropoff.longitude) {
        toast.error(t('dropoff_no_gps', 'Locația de livrare nu are coordonate GPS valide. Vă rugăm să selectați o adresă din listă.'));
        return;
      }
      if (!dropoff.scheduledDate) {
        toast.error(t('dropoff_date_required', 'Data de livrare este obligatorie.'));
        return;
      }
      if (isSameLocation(pickup, dropoff)) {
        toast.error(t('same_pickup_dropoff_error', 'Adresa de încărcare și adresa de descărcare nu pot fi identice în același order!'));
        return;
      }
      // Validate intermediate stops
      for (let i = 0; i < extraStops.length; i++) {
        const s = extraStops[i];
        if (!s.address?.trim() || !s.latitude || !s.longitude) {
          toast.error(`${t('stop_address_required', 'Adresa pentru toate opririle intermediare este obligatorie.')} (${i + 1})`);
          return;
        }
      }
    }
    if (currentStep === 2) {
      // On cargo step, require cost calculation acknowledgement if showing unprofitable
      if (costEstimate && costEstimate.agreedPrice > 0 && costEstimate.profit < 0 && !confirmedUnprofitable) {
        toast.error(t('cost_confirm_required', 'Please confirm that you accept the unprofitable order.'));
        return;
      }
    }
    if (currentStep < STEPS.length - 1) setCurrentStep(c => c + 1);
  };
  const handlePrev = () => {
    if (currentStep > 0) setCurrentStep(c => c - 1);
  };

  // A step change replaces the visible fields: the focused input disappears with
  // them and focus falls to the page behind, where the arrows scroll the TMS
  // instead of the wizard. Put it back on the first field of the new step.
  useEffect(() => {
    if (!isOpen) return;
    const id = window.setTimeout(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (document.activeElement && dialog.contains(document.activeElement)) return;
      const first = dialog.querySelector<HTMLElement>(
        '[data-autofocus], input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [aria-haspopup]',
      );
      (first || dialog).focus();
    }, 40);
    return () => window.clearTimeout(id);
  }, [currentStep, isOpen]);
  const handleAddCargo = () => setCargoItems([...cargoItems, {
    ...emptyCargo
  }]);
  const handleAddAdrCargo = () => setCargoItems([...cargoItems, {
    ...emptyCargo,
    isAdr: true,
    description: t('adr_cargo_item_default_desc', 'ADR Dangerous Goods Item')
  }]);
  const handleRemoveCargo = (i: number) => setCargoItems(cargoItems.filter((_, idx) => idx !== i));

  const handleCreateClient = async () => {
    if (!String(clientForm.name || '').trim()) {
      toast.error(t('client_name_required', 'Client name is required.'));
      return;
    }
    try {
      setSavingClient(true);
      const res = await api.post('/clients', clientForm);
      const created = res.data;
      if (created?.id) {
        // Both the open wizard and the session cache get the new client, so it
        // is already in the order list and in the next wizard opened.
        clientsCache = [created, ...(clientsCache || []).filter((c: any) => c.id !== created.id)];
        clientsRequest = null;
        setClients(prev => [created, ...prev.filter((c: any) => c.id !== created.id)]);
        setForm(prev => ({ ...prev, clientId: created.id }));
        toast.success(t('clientAdded', 'Client added'));
      }
      setShowClientForm(false);
      setClientForm({ ...EMPTY_CLIENT_FORM });
    } catch {
      toast.error(t('error', 'Error'));
    } finally {
      setSavingClient(false);
    }
  };

  // Bi-directional synchronization between cargo items (ADR / Frigo) and form.equipmentRequirements
  useEffect(() => {
    const hasAdr = cargoItems.some((c: any) => c.isAdr || c.unNumber);
    const hasFrigo = cargoItems.some((c: any) => c.isTemperatureControlled);

    setForm(prev => {
      const curReqs = new Set(Array.isArray(prev.equipmentRequirements) ? prev.equipmentRequirements : []);
      let changed = false;

      if (hasAdr && !curReqs.has('adr')) {
        curReqs.add('adr');
        changed = true;
      } else if (!hasAdr && curReqs.has('adr')) {
        curReqs.delete('adr');
        changed = true;
      }

      if (hasFrigo && !curReqs.has('frigo')) {
        curReqs.add('frigo');
        changed = true;
      } else if (!hasFrigo && curReqs.has('frigo')) {
        curReqs.delete('frigo');
        changed = true;
      }

      if (!changed) return prev;
      return { ...prev, equipmentRequirements: Array.from(curReqs) };
    });
  }, [cargoItems]);

  // Composite ADR 1.1.3.6 Order-Level Assessment
  const adrCargoItems = useMemo(() => cargoItems.filter((c: any) => c.isAdr), [cargoItems]);

  // Step 1 shows the ADR form as soon as ADR is selected, so the classification
  // is entered where the requirement is chosen instead of only in Cargo.
  const adrTargetIndex = cargoItems.findIndex((c: any) => c.isAdr);
  const adrTargetItem = adrTargetIndex >= 0 ? cargoItems[adrTargetIndex] : null;
  const classifiedAdrItems = useMemo(() => cargoItems.filter((c: any) => c.isAdr && c.unNumber), [cargoItems]);

  const compositeAdr = useMemo(() => {
    let totalPoints = 0;
    let hasCat0 = false;
    let hasTank = false;
    let hasDamagedBattery = false;
    let allExemptByProvision = classifiedAdrItems.length > 0;

    for (const c of classifiedAdrItems) {
      const cat = c.transportCategory !== undefined ? Number(c.transportCategory) : 3;
      if (cat === 0) hasCat0 = true;
      if (c.adrTransportType === 'tank' || c.adrTransportType === 'bulk') hasTank = true;

      let mult = 1;
      if (cat === 0) mult = Infinity;
      else if (cat === 1) mult = 50;
      else if (cat === 2) mult = 3;
      else if (cat === 3) mult = 1;
      else if (cat === 4) mult = 0;

      if (c.adrEmptyUncleaned && [1, 2, 3].includes(cat)) mult = 0;

      const isClass1 = (c.adrClass || '').startsWith('1');
      const isCompGas = (c.adrClass || '').startsWith('2') && ['1A', '1O', '1F', '1'].some((x: string) => (c.classificationCode || '').includes(x));

      let qty = 0;
      if (isClass1 && Number(c.netExplosiveMassKg || 0) > 0) qty = Number(c.netExplosiveMassKg);
      else if (isCompGas && Number(c.receptacleCapacityLiters || 0) > 0) qty = Number(c.receptacleCapacityLiters);
      else if (Number(c.adrVolumeLiters || 0) > 0) qty = Number(c.adrVolumeLiters);
      else qty = Number(c.adrNetMassKg || 0) || Number(c.adrGrossMassKg || 0) || Number(c.weightKg || 0);

      const isLq = Boolean(c.limitedQuantity);
      const isEq = Boolean(c.exceptedQuantity);
      const isLithium = c.unNumber && ['UN 3480', 'UN 3481', 'UN 3090', 'UN 3091'].some((u: string) => c.unNumber?.includes(u));
      const bDet = c.adrBatteryDetails;
      if (bDet?.condition === 'damaged_defective') hasDamagedBattery = true;

      const isSp188 = Boolean(isLithium && bDet && bDet.condition === 'normal' && bDet.unTestPassed !== false && (
        (bDet.chemistry === 'lithium_ion' && ((bDet.cellOrBattery === 'cell' && (bDet.wattHours || 0) <= 20) || (bDet.cellOrBattery === 'battery' && (bDet.wattHours || 0) <= 100))) ||
        (bDet.chemistry === 'lithium_metal' && ((bDet.cellOrBattery === 'cell' && (bDet.lithiumGrams || 0) <= 1) || (bDet.cellOrBattery === 'battery' && (bDet.lithiumGrams || 0) <= 2)))
      ));

      if (isLq || isEq || isSp188) {
        // Exempt from point accumulation
      } else {
        allExemptByProvision = false;
        totalPoints += (qty * mult);
      }
    }

    const roundedPoints = hasCat0 ? Infinity : Math.round(totalPoints * 100) / 100;
    const isExempt1136 = !hasCat0 && !hasTank && !hasDamagedBattery && roundedPoints <= 1000 && !allExemptByProvision && classifiedAdrItems.length > 0;
    const isFullRegime = hasCat0 || hasTank || hasDamagedBattery || roundedPoints > 1000;

    return {
      totalPoints: roundedPoints,
      hasCat0,
      hasTank,
      hasDamagedBattery,
      allExemptByProvision,
      isExempt1136,
      isFullRegime,
      itemsCount: classifiedAdrItems.length
    };
  }, [classifiedAdrItems]);
  const handleAddExtraStop = () => setExtraStops([...extraStops, {
    ...emptyStop
  }]);
  const handleRemoveExtraStop = (i: number) => setExtraStops(extraStops.filter((_, idx) => idx !== i));
  const handleExtraStopChange = (i: number, patch: any) => {
    const n = [...extraStops];
    n[i] = { ...n[i], ...patch };
    setExtraStops(n);
  };
  const handleExtraStopSelect = (i: number, label: string, city: string, country: string, lat: number | null, lng: number | null, postalCode?: string) => {
    const n = [...extraStops];
    n[i] = {
      ...n[i],
      address: label,
      city: city || n[i].city,
      country: country || n[i].country,
      postalCode: postalCode || n[i].postalCode,
      latitude: lat || null,
      longitude: lng || null
    };
    setExtraStops(n);
  };
  // Fields that were derived automatically; they may be recalculated, while
  // manually entered values are never overwritten.
  const autoVolumeFields = useRef<Set<string>>(new Set());
  const autoLdmFields = useRef<Set<string>>(new Set());
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(isOpen, dialogRef);

  const handleCargoChange = (i: number, field: string, value: any) => {
    setIsHighlightDismissed(true);
    const n = [...cargoItems];
    const next = { ...n[i], [field]: value };
    const structural = ['lengthCm', 'widthCm', 'heightCm', 'quantity'].includes(field);

    if (structural) {
      const volumeKey = `${i}:volume`;
      const ldmKey = `${i}:ldm`;
      const maySetVolume = !next.volumeCbm || autoVolumeFields.current.has(volumeKey);
      const maySetLdm = !next.ldm || autoLdmFields.current.has(ldmKey);
      const volume = calculateVolumeCbm(next);
      const ldm = calculateLdm(next);
      if (volume !== null && maySetVolume) {
        next.volumeCbm = String(volume);
        autoVolumeFields.current.add(volumeKey);
      }
      if (ldm !== null && maySetLdm) {
        next.ldm = String(ldm);
        autoLdmFields.current.add(ldmKey);
      }
    } else if (field === 'volumeCbm') {
      autoVolumeFields.current.delete(`${i}:volume`);
    } else if (field === 'ldm') {
      autoLdmFields.current.delete(`${i}:ldm`);
    }

    n[i] = next;
    setCargoItems(n);
    // Reset cost estimate when modal closes
    setCostEstimate(null);
    setConfirmedUnprofitable(false);
  };
  const handleCargoPatch = (i: number, patch: Partial<any>) => {
    setIsHighlightDismissed(true);
    const n = [...cargoItems];
    n[i] = { ...n[i], ...patch };
    setCargoItems(n);
    setCostEstimate(null);
    setConfirmedUnprofitable(false);
  };
  const handleSubmit = async () => {
    if (!isPortal && !form.clientId) {
      toast.error(t('select_client_required', 'Please select a client before saving the order.'));
      return;
    }
    if (!pickup.address?.trim() || !dropoff.address?.trim()) {
      toast.error(t('addresses_required', 'Pickup and delivery addresses are required.'));
      return;
    }
    if (!pickup.latitude || !pickup.longitude || !dropoff.latitude || !dropoff.longitude) {
      toast.error(t('both_addresses_need_gps', 'Both addresses must have valid GPS coordinates (geocoded) to save the order.'));
      return;
    }
    if (!pickup.scheduledDate) {
      toast.error(t('pickup_date_required', 'Data de preluare este obligatorie.'));
      return;
    }
    if (!dropoff.scheduledDate) {
      toast.error(t('dropoff_date_required', 'Data de livrare este obligatorie.'));
      return;
    }
    // A maximum earlier than its minimum is rejected here and on the server;
    // it is never swapped or expanded into an apparently valid window.
    const appointmentChecks = [
      { label: t('jsx_pickupDetails', 'Pickup'), value: summariseAppointment({ dateFrom: pickup.scheduledDate, timeFrom: pickup.scheduledTime, dateTo: pickup.dateTo, timeUntil: pickup.timeUntil }) },
      ...extraStops.map((s, i) => ({ label: `${t('stop_intermediate', 'Oprire intermediară')} ${i + 1}`, value: summariseAppointment({ dateFrom: s.scheduledDate, timeFrom: s.scheduledTime, dateTo: s.dateTo, timeUntil: s.timeUntil }) })),
      { label: t('jsx_deliveryDetail', 'Delivery'), value: summariseAppointment({ dateFrom: dropoff.scheduledDate, timeFrom: dropoff.scheduledTime, dateTo: dropoff.dateTo, timeUntil: dropoff.timeUntil }) },
    ];
    const invalidAppointment = appointmentChecks.find((entry) => entry.value.kind === 'invalid');
    if (invalidAppointment) {
      toast.error(`${invalidAppointment.label}: ${t('tw_invalid', 'The maximum cannot be earlier than the minimum.')}`);
      return;
    }
    if (isSameLocation(pickup, dropoff)) {
      toast.error(t('same_pickup_dropoff_error', 'Adresa de încărcare și adresa de descărcare nu pot fi identice în același order!'));
      return;
    }
    for (let i = 0; i < extraStops.length; i++) {
      const s = extraStops[i];
      if (!s.address?.trim() || !s.latitude || !s.longitude) {
        toast.error(`${t('stop_address_required', 'Adresa pentru toate opririle intermediare este obligatorie.')} (${i + 1})`);
        return;
      }
    }
    if (!cargoItems || cargoItems.length === 0) {
      toast.error(t('cargo_desc_required', 'Descrierea mărfii este obligatorie.'));
      return;
    }
    for (let idx = 0; idx < cargoItems.length; idx++) {
      const c = cargoItems[idx];
      if (!c.description?.trim()) {
        toast.error(`${t('cargo_desc_required', 'Descrierea mărfii este obligatorie.')} (#${idx + 1})`);
        return;
      }
      if (c.isAdr) {
        if (!c.unNumber) {
          toast.error(`${t('adr_un_required', 'Selectarea unei substanțe / cod UN este obligatorie pentru marfa ADR.')} (#${idx + 1})`);
          return;
        }
        if (!c.adrPackagingCount || Number(c.adrPackagingCount) <= 0) {
          toast.error(`${t('adr_packages_required', 'Numărul de colete este obligatoriu pentru marfa ADR.')} (#${idx + 1})`);
          return;
        }
        if ((!c.adrVolumeLiters || Number(c.adrVolumeLiters) <= 0) && (!c.adrNetMassKg || Number(c.adrNetMassKg) <= 0) && (!c.weightKg || Number(c.weightKg) <= 0)) {
          toast.error(`${t('adr_quantity_required', 'Introduceți volumul (L) sau masa (kg) pentru calculul ADR.')} (#${idx + 1})`);
          return;
        }
      }
    }
    try {
      setLoading(true);
      const {
        customerReference,
        contactPerson,
        contactPhone,
        ...cleanForm
      } = form;
      const costPayload: any = {};
      if (!orderId && costEstimate) {
        if (costEstimate.totalCost !== null) {
          costPayload.estimatedCost = costEstimate.totalCost;
          if (costEstimate.profit !== null) costPayload.estimatedProfit = costEstimate.profit;
        }
      } else if (orderId && isCostRecalculated && costEstimate) {
        costPayload.estimatedCost = costEstimate.totalCost;
        costPayload.estimatedProfit = costEstimate.profit;
      }

      const payload = {
        ...cleanForm,
        // The version this form loaded: the server refuses the save when the
        // order moved on in the meantime.
        version: versionRef.current ?? undefined,
        orderNumber: (form as any).orderNumber || form.internalReference || undefined,
        internalReference: form.internalReference || null,
        clientId: isPortal ? undefined : (form.clientId || null),
        price: form.price ? parseFloat(form.price) : null,
        customerReference: form.customerReference || pickup.reference || null,
        contactPerson: form.contactPerson || pickup.contactPerson || null,
        contactPhone: form.contactPhone || pickup.phone || null,
        ...costPayload,
        stops: [{
          type: 'pickup',
          sequence: 1,
          ...pickup,
          scheduledDate: pickup.scheduledDate || null
        }, ...extraStops.map((s, i) => ({
          type: 'delivery',
          sequence: i + 2,
          ...s,
          scheduledDate: s.scheduledDate || null
        })), {
          type: 'dropoff',
          sequence: extraStops.length + 2,
          ...dropoff,
          scheduledDate: dropoff.scheduledDate || null
        }],
        cargoItems: cargoItems.map(c => ({
          ...c,
          quantity: c.quantity ? parseInt(c.quantity) : null,
          weightKg: c.weightKg ? parseFloat(c.weightKg) : null,
          volumeCbm: c.volumeCbm ? parseFloat(c.volumeCbm) : null,
          ldm: c.ldm ? parseFloat(c.ldm) : null,
          lengthCm: c.lengthCm ? parseFloat(c.lengthCm) : null,
          widthCm: c.widthCm ? parseFloat(c.widthCm) : null,
          heightCm: c.heightCm ? parseFloat(c.heightCm) : null,
          isAdr: Boolean(c.isAdr),
          adrClass: c.isAdr ? (c.adrClass || null) : null,
          adrUnNumber: c.isAdr ? (c.unNumber || c.adrUnNumber || null) : null,
          unNumber: c.isAdr ? (c.unNumber || c.adrUnNumber || null) : null,
          properShippingName: c.isAdr ? (c.properShippingName || null) : null,
          technicalName: c.isAdr ? (c.technicalName || null) : null,
          classificationCode: c.isAdr ? (c.classificationCode || null) : null,
          packingGroup: c.isAdr ? (c.packingGroup || null) : null,
          tunnelRestrictionCode: c.isAdr ? (c.tunnelRestrictionCode || null) : null,
          transportCategory: c.isAdr && c.transportCategory !== undefined ? Number(c.transportCategory) : null,
          dangerLabels: c.isAdr ? (c.dangerLabels || null) : null,
          specialProvisions: c.isAdr ? (c.specialProvisions || null) : null,
          limitedQuantity: c.isAdr ? Boolean(c.limitedQuantity) : false,
          exceptedQuantity: c.isAdr ? Boolean(c.exceptedQuantity) : false,
          environmentalHazard: c.isAdr ? Boolean(c.environmentalHazard) : false,
          adrTransportType: c.isAdr ? (c.adrTransportType || 'packages') : 'packages',
          adrPackagingCode: c.isAdr ? (c.adrPackagingCode || null) : null,
          adrPackagingDescription: c.isAdr ? (c.adrPackagingDescription || null) : null,
          adrPackagingCount: c.isAdr && c.adrPackagingCount ? parseInt(c.adrPackagingCount as any) : null,
          adrNetMassKg: c.isAdr && c.adrNetMassKg ? parseFloat(c.adrNetMassKg as any) : null,
          adrGrossMassKg: c.isAdr && c.adrGrossMassKg ? parseFloat(c.adrGrossMassKg as any) : null,
          adrVolumeLiters: c.isAdr && c.adrVolumeLiters ? parseFloat(c.adrVolumeLiters as any) : null,
          adrWaste: c.isAdr ? Boolean(c.adrWaste) : false,
          adrEmptyUncleaned: c.isAdr ? Boolean(c.adrEmptyUncleaned) : false,
          adrBatteryDetails: c.isAdr ? c.adrBatteryDetails : null,
          isTemperatureControlled: Boolean(c.isTemperatureControlled),
          requiresTemperatureControl: Boolean(c.isTemperatureControlled),
          requiredTemperature: c.isTemperatureControlled && c.requiredTemperature ? parseFloat(c.requiredTemperature) : null,
          temperatureMin: c.isTemperatureControlled && (c.temperatureMin || c.requiredTemperature) ? parseFloat((c.temperatureMin || c.requiredTemperature) as any) : null,
          temperatureMax: c.isTemperatureControlled && (c.temperatureMax || c.requiredTemperature) ? parseFloat((c.temperatureMax || c.requiredTemperature) as any) : null
        }))
      };
      
      const targetApi = isPortal ? (await import('../../lib/portalApi')).default : api;
      const endpoint = isPortal ? '/portal/orders' : '/orders';
      
      if (orderId && !isPortal) {
        const response = await targetApi.patch(`${endpoint}/${orderId}`, payload);
        versionRef.current = response?.data?.version ?? null;
        toast.success(t('saved', 'Order updated'));
      } else {
        await targetApi.post(endpoint, payload);
        toast.success(t('saved', 'Order created'));
      }
      onSaved();
      onClose();
    } catch (err: any) {
      // A refused save keeps the form open: the user chooses between their copy
      // and the colleague's, so neither of them loses the work silently.
      if (err.response?.status === 409 && err.response?.data?.code === 'EDIT_CONFLICT') {
        setEditConflict(err.response.data);
        setStaleCopy(true);
        return;
      }
      const msg = err.response?.data?.message || err.message || t('error', 'Error');
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setLoading(false);
    }
  };
  // Explicit choice: save this copy on top of the version the colleague wrote.
  // Nothing is merged behind the user's back.
  const saveOverColleague = () => {
    if (editConflict?.currentVersion) versionRef.current = editConflict.currentVersion;
    setEditConflict(null);
    setStaleCopy(false);
    void handleSubmit();
  };
  const clientOptions: SelectOpt[] = [{
    value: '',
    label: t('select_client_default', 'Select a client...')
  }, ...clients.map(c => ({
    value: c.id,
    label: c.name
  }))];
  const transportOptions: SelectOpt[] = [{
    value: 'ftl',
    label: t('transport_ftl', 'FTL (Full Truckload)')
  }, {
    value: 'groupage',
    label: t('transport_groupage', 'Groupage (LTL)')
  }, {
    value: 'express',
    label: t('transport_express', 'Express')
  }];
  const priorityOptions: SelectOpt[] = [{
    value: 'low',
    label: t('priority_low', 'Low')
  }, {
    value: 'normal',
    label: t('priority_normal', 'Normal')
  }, {
    value: 'high',
    label: t('priority_high', 'High')
  }, {
    value: 'critical',
    label: t('priority_critical', '🔴 Critical')
  }];
  // Same shape as the currency list in the client drawer: code plus symbol, so
  // every option reads the same instead of "€", "$ USD" and "RON".
  // One list for every currency field in the TMS.
  const currencyOptions: SelectOpt[] = currencyPlainOptions();
  const unitOptions: SelectOpt[] = [{
    value: 'pallet',
    label: t('unit_pallets', 'Pallets')
  }, {
    value: 'kg',
    label: t('unit_kg', 'Kilograms')
  }, {
    value: 'ton',
    label: t('unit_tons', 'Tons')
  }, {
    value: 'box',
    label: t('unit_boxes', 'Boxes')
  }, {
    value: 'package',
    label: t('unit_packages', 'Packages')
  }, {
    value: 'container',
    label: t('unit_container', 'Container')
  }, {
    value: 'machine',
    label: 'Machine'
  }, {
    value: 'other',
    label: t('unit_other', 'Other')
  }];

  if (!isOpen) return null;

  const modalContent = <div
    ref={dialogRef}
    role="dialog"
    aria-modal="true"
    tabIndex={-1}
    onKeyDown={(e) => {
      // The client drawer opens above the wizard and owns its own keys.
      if (showClientForm) return;
      // Ctrl/Cmd+Enter and Ctrl/Cmd+S press Save from anywhere in the wizard;
      // Alt+←/→ press the Back and Next buttons of the step footer.
      if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        e.stopPropagation();
        handleSubmit();
        return;
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        handleNext();
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        handlePrev();
      }
    }}
    className="fixed inset-0 z-[20000] flex items-center justify-center p-3 md:p-5" style={{
    backdropFilter: 'blur(6px)',
    backgroundColor: 'rgba(0,0,0,0.65)'
  }}>
      <div className="relative z-[20001] w-full max-w-6xl h-[92vh] max-h-[950px] bg-card shadow-2xl flex flex-col rounded-2xl overflow-hidden border border-border" style={{
      animation: 'wizardIn 0.25s cubic-bezier(0.34,1.56,0.64,1)'
    }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="px-4 py-2 border-b border-border bg-surface/50 flex justify-between items-center shrink-0">
          <div>
            <h2 className="text-lg font-bold text-text-primary">
              {orderId ? t('editOrder', 'Edit Order') : t('createOrder', 'Create New Order')}
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">{t("jsx_step")} {currentStep + 1}/{STEPS.length} — {stepTitle(STEPS[currentStep])}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-surface rounded-xl transition-colors text-text-secondary">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* One thin line for co-editing. Shown only when it has something to say. */}
        {(editingPeers.length > 0 || editConflict || staleCopy) && (
          <div className="px-4 py-1.5 border-b border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 flex items-center gap-2 text-[11px] shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            <span className="text-amber-800 dark:text-amber-200 truncate">
              {editConflict
                ? t('edit_conflict_short', '{{name}} saved this order first', { name: editConflict.lastEditedBy || t('someone', 'A colleague') })
                : staleCopy
                  ? t('edit_stale_short', 'This order changed while you edit')
                  : t('edit_presence_short', '{{name}} is editing this order', { name: editingPeers.map((peer) => peer.name).join(', ') })}
            </span>
            <div className="ml-auto flex items-center gap-1 shrink-0">
              {editConflict && (
                <>
                  <button type="button" onClick={saveOverColleague} className="px-2 py-0.5 rounded-md bg-amber-600 text-white font-semibold">
                    {t('keep_mine', 'Keep mine')}
                  </button>
                  <button type="button" onClick={() => { onSaved(); onClose(); }} className="px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 font-semibold">
                    {t('discard_mine', 'Discard mine')}
                  </button>
                </>
              )}
              {!editConflict && staleCopy && (
                <button type="button" onClick={() => { setStaleCopy(false); onSaved(); onClose(); }} className="px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 font-semibold">
                  {t('show_latest', 'Show latest')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Step indicators with responsive CSS connector */}
        <div className="px-4 py-2 border-b border-border bg-white dark:bg-card shrink-0">
          <div className="flex items-start justify-between relative">
            {/* Gray full connector */}
            <div
              className="absolute bg-border pointer-events-none"
              style={{
                top: '14px',
                left: 'calc(100% / 6)',
                width: 'calc(100% * 2 / 3)',
                height: 2,
                zIndex: 0
              }}
            />
            {/* Orange progress */}
            <div
              className="absolute bg-primary transition-all duration-300 pointer-events-none"
              style={{
                top: '14px',
                left: 'calc(100% / 6)',
                width: `calc((100% * 2 / 3) * (${currentStep} / ${STEPS.length - 1}))`,
                height: 2,
                zIndex: 0
              }}
            />

            {STEPS.map((step, idx) => {
              const StepIcon = step.icon;
              const isActive = idx === currentStep;
              const isPast = idx < currentStep;
              return (
                <div
                  key={step.id}
                  className="flex flex-col items-center flex-1"
                  style={{
                    position: 'relative',
                    zIndex: 2
                  }}
                >
                  <div className="bg-white dark:bg-card rounded-full ring-4 ring-white dark:ring-card">
                    <button
                      type="button"
                      onClick={() => (orderId || idx <= currentStep) && setCurrentStep(idx)}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-300 focus:outline-none ${
                        isActive
                          ? 'bg-primary text-white shadow-lg shadow-primary/30 scale-110'
                          : (orderId || isPast)
                            ? 'bg-primary/20 text-primary cursor-pointer hover:bg-primary/30'
                            : 'bg-surface border-2 border-border text-text-muted cursor-default'
                      }`}
                    >
                      <StepIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <span className={`text-[10px] mt-1.5 font-semibold text-center leading-tight ${isActive ? 'text-primary' : 'text-text-secondary'}`}>
                    {stepTitle(step)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 md:px-6 md:py-4 custom-scrollbar">

          {/* STEP 1: General Info */}
          {currentStep === 0 && <div className="space-y-5" style={{
          animation: 'stepIn 0.2s ease-out'
        }}>
              {!isPortal && (
              <div className="bg-surface/40 p-5 rounded-xl border border-border space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-widest text-text-secondary">{t("jsx_clientInformat")}</h3>
                <div>
                  <label className="block text-sm font-medium mb-1.5" htmlFor="wiz-client">
                    {t("jsx_client")}
                  </label>
                  <div className="flex items-stretch gap-2">
                    <div className="flex-1 min-w-0">
                      <ModalSelect
                        id="wiz-client"
                        value={form.clientId}
                        onChange={v => setForm({
                          ...form,
                          clientId: v
                        })}
                        options={clientOptions}
                        placeholder={t('select_client_placeholder', 'Select a client...')}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setClientForm({ ...EMPTY_CLIENT_FORM });
                        setShowClientForm(true);
                      }}
                      className="btn-secondary flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      title={t('add_client_from_order_hint', 'The new client is saved and selected for this order.')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {t('addClient', 'Add client')}
                    </button>
                  </div>
                  <p className="text-[11px] text-text-secondary mt-1">
                    {t('add_client_from_order_hint', 'The new client is saved and selected for this order.')}
                  </p>
                </div>
              </div>
              )}

              <div className="bg-surface/40 p-5 rounded-xl border border-border space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-widest text-text-secondary">{t("jsx_transportDetai")}</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t("jsx_transportType")}</label>
                    <ModalSelect value={form.transportType} onChange={v => setForm({
                  ...form,
                  transportType: v
                })} options={transportOptions} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t("jsx_priority")}</label>
                    <ModalSelect value={form.priority} onChange={v => setForm({
                  ...form,
                  priority: v
                })} options={priorityOptions} />
                  </div>
                </div>
                {!isPortal && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t("jsx_agreedPrice")}</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary font-medium">{currencySymbol}</span>
                      <input type="number" step="0.01" value={form.price} onChange={e => setForm({
                    ...form,
                    price: e.target.value
                  })} className="input w-full pl-8" placeholder="0.00" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t("jsx_currency")}</label>
                    <ModalSelect value={form.currency} onChange={v => setForm({
                  ...form,
                  currency: v
                })} options={currencyOptions} />
                  </div>
                </div>
                )}
                
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-semibold text-text-primary">
                      {t("jsx_equipmentRequi", "Equipment & Special Requirements")}
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                    {[
                      { id: 'adr', icon: '⚠️', labelKey: 'eq_adr', fallback: 'ADR', descKey: 'eq_adr_desc', fallbackDesc: 'Dangerous goods' },
                      { id: 'frigo', icon: '❄️', labelKey: 'eq_frigo', fallback: 'Frigo', descKey: 'eq_frigo_desc', fallbackDesc: 'Controlled temp' },
                      { id: 'urgent', icon: '⚡', labelKey: 'eq_urgent', fallback: 'Express', descKey: 'eq_urgent_desc', fallbackDesc: 'Critical priority' },
                      { id: 'tail_lift', icon: '🏗️', labelKey: 'eq_tail_lift', fallback: 'Tail-lift', descKey: 'eq_tail_lift_desc', fallbackDesc: 'Hydraulic lift' },
                      { id: 'tilt', icon: '🚚', labelKey: 'eq_tilt', fallback: 'Tilt', descKey: 'eq_tilt_desc', fallbackDesc: 'Curtainsider' },
                      { id: 'mega', icon: '📏', labelKey: 'eq_mega', fallback: 'Mega', descKey: 'eq_mega_desc', fallbackDesc: '3m load height' }
                    ].map(eq => {
                      const selected = form.equipmentRequirements.includes(eq.id);
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => {
                            const reqsArray = Array.isArray(form.equipmentRequirements) ? form.equipmentRequirements : [];
                            const isAdding = !selected;
                            const newReqs = selected ? reqsArray.filter(r => r !== eq.id) : [...reqsArray, eq.id];

                            // Direct synchronization with Step 3 cargo items
                            if (eq.id === 'adr') {
                              setCargoItems(prev => {
                                if (isAdding) {
                                  if (prev.length > 0 && !prev.some((c: any) => c.isAdr)) {
                                    return prev.map((c, idx) => idx === 0 ? { ...c, isAdr: true } : c);
                                  }
                                } else {
                                  return prev.map(c => !c.unNumber ? { ...c, isAdr: false } : c);
                                }
                                return prev;
                              });
                            }

                            if (eq.id === 'frigo') {
                              setCargoItems(prev => {
                                if (isAdding) {
                                  if (prev.length > 0 && !prev.some((c: any) => c.isTemperatureControlled)) {
                                    return prev.map((c, idx) => idx === 0 ? { ...c, isTemperatureControlled: true } : c);
                                  }
                                } else {
                                  return prev.map(c => ({ ...c, isTemperatureControlled: false }));
                                }
                                return prev;
                              });
                            }

                            setForm(prev => ({
                              ...prev,
                              equipmentRequirements: newReqs,
                              priority: eq.id === 'urgent' && isAdding ? 'critical' : (eq.id === 'urgent' && !isAdding && prev.priority === 'critical' ? 'normal' : prev.priority)
                            }));
                          }}
                          className={`p-3 text-left rounded-xl border transition-all duration-200 flex flex-col justify-between ${
                            selected
                              ? 'bg-primary/10 border-primary ring-2 ring-primary/40 shadow-sm'
                              : 'bg-card border-border/80 hover:border-primary/40 hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-lg">{eq.icon}</span>
                            {selected && (
                              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                            )}
                          </div>
                          <div>
                            <div className={`text-xs font-bold leading-tight ${selected ? 'text-primary' : 'text-text-primary'}`}>
                              {t(eq.labelKey, eq.fallback)}
                            </div>
                            <div className="text-[10px] text-text-secondary mt-0.5 line-clamp-1">
                              {t(eq.descKey, eq.fallbackDesc)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {adrTargetItem && (
                <div className="bg-amber-500/5 border border-amber-500/30 rounded-xl p-4 space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      {t('adr_step1_title', 'ADR dangerous goods details')}
                    </h4>
                    <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                      {t('adr_step1_hint', 'Enter the UN code, packaging and quantities here — this is the same ADR record shown in Cargo.')}
                    </p>
                  </div>
                  <AdrCargoSection
                    item={adrTargetItem}
                    onChange={patch => handleCargoPatch(adrTargetIndex, patch)}
                    isPortal={isPortal}
                  />
                </div>
                )}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">{t("jsx_internalReference", "Internal Reference")}</label>
                    <input type="text" value={form.internalReference} readOnly={isPortal} onChange={e => setForm({
                  ...form,
                  internalReference: e.target.value
                })} className="input w-full" placeholder={t("jsx_autoGenerated", "Auto-generated on save")} />
                  </div>
                </div>
              </div>

              <div className="bg-surface/40 p-5 rounded-xl border border-border">
                <label className="block text-sm font-medium mb-1.5">{t("jsx_internalNotes")}</label>
                <textarea value={form.notes} onChange={e => setForm({
              ...form,
              notes: e.target.value
            })} className="input w-full min-h-[80px] resize-none" placeholder={t('additionalNotesPlaceholder', 'Additional instructions or notes...')} />
              </div>
            </div>}

          {/* STEP 2: Pickup & Delivery */}
          {currentStep === 1 && <div className="space-y-4" style={{
          animation: 'stepIn 0.2s ease-out'
        }}>
              <div className="mb-1">
                <h3 className="text-lg font-semibold text-text-primary">{t("jsx_pickupDelive")}</h3>
                <p className="text-sm text-text-secondary">{t("jsx_whereIsTheCa")}</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Pickup */}
                <div className="bg-blue-50/50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-xl p-5 relative lg:col-start-1 lg:row-start-1">
                  <div className="absolute -left-3 top-6 w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900 border-4 border-card flex items-center justify-center font-bold text-xs text-blue-600">A</div>
                  <h4 className="text-blue-600 dark:text-blue-400 font-bold mb-4 flex items-center gap-2">
                    <MapPin className="w-4 h-4" />{t("jsx_pickupDetails")}</h4>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_companyLocat", "Company / Location Name")}</label>
                      <CompanyAutocomplete value={pickup.companyName} onChange={val => setPickup({
                    ...pickup,
                    companyName: val
                  })} onSelectFull={(companyName, address, lat, lng, city, country, postalCode) => {
                    setPickup(p => ({
                      ...p,
                      companyName,
                      address,
                      latitude: lat || null,
                      longitude: lng || null,
                      city: city || p.city,
                      country: country || p.country,
                      postalCode: postalCode || p.postalCode
                    }));
                  }} className="input w-full bg-white dark:bg-card" placeholder={t('company_placeholder_pickup', 'e.g. Supplier Warehouse')} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                        {t("jsx_fullAddress")}
                      </label>
                      <AddressAutocomplete value={pickup.address} onChange={val => setPickup({
                    ...pickup,
                    address: val
                  })} onSelectFull={(label, city, country, lat, lng, postalCode) => {
                    if (dropoff.address && isSameLocation({ address: label, latitude: lat, longitude: lng }, dropoff)) {
                      toast.error(t('same_pickup_dropoff_error', 'Adresa de încărcare și adresa de descărcare nu pot fi identice în același order!'));
                      return;
                    }
                    setPickup(p => ({
                      ...p,
                      address: label,
                      city: city || p.city,
                      country: country || p.country,
                      postalCode: postalCode || p.postalCode,
                      latitude: lat || null,
                      longitude: lng || null
                    }));
                  }} placeholder={t('address_placeholder', 'Street, Number, Zip Code')} className="input w-full bg-white dark:bg-card" required />
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-semibold text-text-secondary">{t("jsx_geocoding")}</span>
                        {pickup.latitude && pickup.longitude ? <span className="text-xs font-semibold text-green-600 flex items-center gap-1">{t("jsx_Geocoded")}{pickup.latitude.toFixed(4)}, {pickup.longitude.toFixed(4)})
                          </span> : <span className="text-xs font-semibold text-red-500">{t("jsx_CoordinatesM")}</span>}
                        {pickup.postalCode && (
                          <span className="text-xs font-semibold text-text-primary">· {pickup.postalCode}{pickup.city ? ` ${pickup.city}` : ''}</span>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_contactPerson")}</label>
                        <input type="text" value={pickup.contactPerson} onChange={e => setPickup({
                      ...pickup,
                      contactPerson: e.target.value
                    })} className="input w-full bg-white dark:bg-card" placeholder={t('contact_name_placeholder', 'Name')} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_phoneNumber")}</label>
                        <input type="text" value={pickup.phone} onChange={e => setPickup({
                      ...pickup,
                      phone: e.target.value
                    })} className="input w-full bg-white dark:bg-card" placeholder={t('contact_phone_placeholder', 'Phone')} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <CustomDatePicker
                        label={t('pickup_date_min', 'Pickup Time Window (Min)')}
                        dateValue={pickup.scheduledDate}
                        timeValue={pickup.scheduledTime || ''}
                        onDateChange={v => setPickup({
                          ...pickup,
                          scheduledDate: v
                        })}
                        onTimeChange={v => setPickup({
                          ...pickup,
                          scheduledTime: v
                        })}
                      />
                      <CustomDatePicker
                        label={t('pickup_date_max', 'Pickup Time Window (Max)')}
                        dateValue={pickup.dateTo}
                        timeValue={pickup.timeUntil || ''}
                        onDateChange={v => setPickup({
                          ...pickup,
                          dateTo: v
                        })}
                        onTimeChange={v => setPickup({
                          ...pickup,
                          timeUntil: v
                        })}
                      />
                    </div>
                    <AppointmentSemantics
                      dateFrom={pickup.scheduledDate}
                      timeFrom={pickup.scheduledTime}
                      dateTo={pickup.dateTo}
                      timeUntil={pickup.timeUntil}
                    />
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_referencePO")}</label>
                      <input type="text" value={pickup.reference} onChange={e => setPickup({
                    ...pickup,
                    reference: e.target.value
                  })} className="input w-full bg-white dark:bg-card" placeholder={t('pickup_ref_placeholder', 'e.g. PO-99812 / Loading Instructions')} />
                    </div>
                  </div>
                </div>

                {/* Intermediate stops */}
                {extraStops.map((stop, i) => <div key={`extra-${i}`} className="lg:col-span-2 bg-purple-50/40 dark:bg-purple-900/5 border border-purple-200 dark:border-purple-800 rounded-xl p-5 relative">
                  <div className="absolute -left-3 top-6 w-6 h-6 rounded-full bg-purple-100 dark:bg-purple-900 border-4 border-card flex items-center justify-center font-bold text-xs text-purple-600">
                    {i + 2}
                  </div>
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="text-purple-600 dark:text-purple-400 font-bold flex items-center gap-2">
                      <MapPin className="w-4 h-4" />{t('stop_intermediate', 'Oprire intermediară')} {i + 1}
                    </h4>
                    <button onClick={() => handleRemoveExtraStop(i)} className="p-1.5 text-text-secondary hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors" title={t('remove_stop', 'Șterge oprirea')}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_companyLocat", "Company / Location Name")}</label>
                      <CompanyAutocomplete value={stop.companyName} onChange={val => handleExtraStopChange(i, {
                    companyName: val
                  })} onSelectFull={(companyName, address, lat, lng, city, country, postalCode) => {
                    handleExtraStopSelect(i, address, city, country, lat, lng, postalCode);
                    handleExtraStopChange(i, { companyName });
                  }} className="input w-full bg-white dark:bg-card" placeholder={t('stop_company_placeholder', 'e.g. Cross-dock warehouse')} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                        {t("jsx_fullAddress")}
                      </label>
                      <AddressAutocomplete value={stop.address} onChange={val => handleExtraStopChange(i, { address: val })} onSelectFull={(label, city, country, lat, lng, postalCode) => handleExtraStopSelect(i, label, city, country, lat, lng, postalCode)} placeholder={t('address_placeholder', 'Street, Number, Zip Code')} className="input w-full bg-white dark:bg-card" />
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-semibold text-text-secondary">{t("jsx_geocoding")}</span>
                        {stop.latitude && stop.longitude ? <span className="text-xs font-semibold text-green-600 flex items-center gap-1">{t("jsx_Geocoded")}{stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)})
                          </span> : <span className="text-xs font-semibold text-red-500">{t("jsx_CoordinatesM")}</span>}
                        {stop.postalCode && (
                          <span className="text-xs font-semibold text-text-primary">· {stop.postalCode}{stop.city ? ` ${stop.city}` : ''}</span>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <CustomDatePicker label={t('stop_date_min', 'Stop Time Window (Min)')} dateValue={stop.scheduledDate} timeValue={stop.scheduledTime || ''} onDateChange={v => handleExtraStopChange(i, { scheduledDate: v })} onTimeChange={v => handleExtraStopChange(i, { scheduledTime: v })} />
                      <CustomDatePicker label={t('stop_date_max', 'Stop Time Window (Max)')} dateValue={stop.dateTo} timeValue={stop.timeUntil || ''} onDateChange={v => handleExtraStopChange(i, { dateTo: v })} onTimeChange={v => handleExtraStopChange(i, { timeUntil: v })} />
                    </div>
                    <AppointmentSemantics
                      dateFrom={stop.scheduledDate}
                      timeFrom={stop.scheduledTime}
                      dateTo={stop.dateTo}
                      timeUntil={stop.timeUntil}
                    />
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_referencePO")}</label>
                      <input type="text" value={stop.reference} onChange={e => handleExtraStopChange(i, { reference: e.target.value })} className="input w-full bg-white dark:bg-card" placeholder={t('stop_ref_placeholder', 'e.g. Reference / Instructions')} />
                    </div>
                  </div>
                </div>)}

                <div className="lg:col-span-2">
                  <button onClick={handleAddExtraStop} className="w-full py-2.5 text-sm font-bold text-purple-600 dark:text-purple-400 bg-purple-50/60 dark:bg-purple-900/10 border-2 border-dashed border-purple-300 dark:border-purple-800 rounded-xl hover:bg-purple-50 dark:hover:bg-purple-900/20 transition-colors flex items-center justify-center gap-2">
                    <Plus className="w-4 h-4" />{t('add_stop', 'Adaugă oprire intermediară')}
                  </button>
                </div>

                {/* Delivery */}
                <div className="bg-green-50/50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-xl p-5 relative lg:col-start-2 lg:row-start-1">
                  <div className="absolute -left-3 top-6 w-6 h-6 rounded-full bg-green-100 dark:bg-green-900 border-4 border-card flex items-center justify-center font-bold text-xs text-green-600">B</div>
                  <h4 className="text-green-600 dark:text-green-400 font-bold mb-4 flex items-center gap-2">
                    <MapPin className="w-4 h-4" />{t("jsx_deliveryDetail")}</h4>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_companyLocat", "Company / Location Name")}</label>
                      <CompanyAutocomplete value={dropoff.companyName} onChange={val => setDropoff({
                    ...dropoff,
                    companyName: val
                  })} onSelectFull={(companyName, address, lat, lng, city, country, postalCode) => {
                    if (pickup.address && isSameLocation(pickup, { address, latitude: lat, longitude: lng })) {
                      toast.error(t('same_pickup_dropoff_error', 'Adresa de încărcare și adresa de descărcare nu pot fi identice în același order!'));
                      return;
                    }
                    setDropoff(d => ({
                      ...d,
                      companyName,
                      address,
                      latitude: lat || null,
                      longitude: lng || null,
                      city: city || d.city,
                      country: country || d.country,
                      postalCode: postalCode || d.postalCode
                    }));
                  }} className="input w-full bg-white dark:bg-card" placeholder={t('company_placeholder_delivery', 'e.g. Client Destination')} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                        {t("jsx_fullAddress")}
                      </label>
                      <AddressAutocomplete value={dropoff.address} onChange={val => setDropoff({
                    ...dropoff,
                    address: val
                  })} onSelectFull={(label, city, country, lat, lng, postalCode) => {
                    if (pickup.address && isSameLocation(pickup, { address: label, latitude: lat, longitude: lng })) {
                      toast.error(t('same_pickup_dropoff_error', 'Adresa de încărcare și adresa de descărcare nu pot fi identice în același order!'));
                      return;
                    }
                    setDropoff(d => ({
                      ...d,
                      address: label,
                      city: city || d.city,
                      country: country || d.country,
                      postalCode: postalCode || d.postalCode,
                      latitude: lat || null,
                      longitude: lng || null
                    }));
                  }} placeholder={t('address_placeholder', 'Street, Number, Zip Code')} className="input w-full bg-white dark:bg-card" required />
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-semibold text-text-secondary">{t("jsx_geocoding")}</span>
                        {dropoff.latitude && dropoff.longitude ? <span className="text-xs font-semibold text-green-600 flex items-center gap-1">{t("jsx_Geocoded")}{dropoff.latitude.toFixed(4)}, {dropoff.longitude.toFixed(4)})
                          </span> : <span className="text-xs font-semibold text-red-500">{t("jsx_CoordinatesM")}</span>}
                        {dropoff.postalCode && (
                          <span className="text-xs font-semibold text-text-primary">· {dropoff.postalCode}{dropoff.city ? ` ${dropoff.city}` : ''}</span>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_contactPerson")}</label>
                        <input type="text" value={dropoff.contactPerson} onChange={e => setDropoff({
                      ...dropoff,
                      contactPerson: e.target.value
                    })} className="input w-full bg-white dark:bg-card" placeholder={t('contact_name_placeholder', 'Name')} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_phoneNumber")}</label>
                        <input type="text" value={dropoff.phone} onChange={e => setDropoff({
                      ...dropoff,
                      phone: e.target.value
                    })} className="input w-full bg-white dark:bg-card" placeholder={t('contact_phone_placeholder', 'Phone')} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <CustomDatePicker
                        label={t('delivery_date_min', 'Delivery Time Window (Min)')}
                        dateValue={dropoff.scheduledDate}
                        timeValue={dropoff.scheduledTime || ''}
                        onDateChange={v => setDropoff({
                          ...dropoff,
                          scheduledDate: v
                        })}
                        onTimeChange={v => setDropoff({
                          ...dropoff,
                          scheduledTime: v
                        })}
                      />
                      <CustomDatePicker
                        label={t('delivery_date_max', 'Delivery Time Window (Max)')}
                        dateValue={dropoff.dateTo}
                        timeValue={dropoff.timeUntil || ''}
                        onDateChange={v => setDropoff({
                          ...dropoff,
                          dateTo: v
                        })}
                        onTimeChange={v => setDropoff({
                          ...dropoff,
                          timeUntil: v
                        })}
                      />
                    </div>
                    <AppointmentSemantics
                      dateFrom={dropoff.scheduledDate}
                      timeFrom={dropoff.scheduledTime}
                      dateTo={dropoff.dateTo}
                      timeUntil={dropoff.timeUntil}
                    />
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_referenceUnl")}</label>
                      <input type="text" value={dropoff.reference} onChange={e => setDropoff({
                    ...dropoff,
                    reference: e.target.value
                  })} className="input w-full bg-white dark:bg-card" placeholder={t('delivery_ref_placeholder', 'e.g. Gate 3 / Unloading Instructions')} />
                    </div>
                  </div>
                </div>
              </div>
            </div>}

          {/* STEP 3: Cargo Items */}
          {currentStep === 2 && <div className="space-y-4" style={{
          animation: 'stepIn 0.2s ease-out'
        }}>
              <div className="mb-2">
                <h3 className="text-lg font-semibold text-text-primary">{t("jsx_cargoItems")}</h3>
                <p className="text-sm text-text-secondary">{t("jsx_whatAreWeTra")}</p>
              </div>

              <div className="space-y-3">
                {cargoItems.map((cargo, index) => {
                  const isHighlighted = Boolean(highlightSection && !isHighlightDismissed);
                  const isWeightTarget = isHighlighted && (highlightSection === 'weight' || highlightSection === 'cargo');
                  const isPalletsTarget = isHighlighted && (highlightSection === 'pallets' || highlightSection === 'quantity' || highlightSection === 'cargo');
                  const isLdmTarget = isHighlighted && (highlightSection === 'ldm' || highlightSection === 'cargo');
                  const isVolumeTarget = isHighlighted && (highlightSection === 'volume' || highlightSection === 'cargo');

                  return (
                    <div
                      key={index}
                      className="border border-border rounded-xl p-4 relative group bg-surface/50 transition-all"
                    >
                      {isHighlighted && (
                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase text-orange-600 bg-orange-500/20 px-2.5 py-0.5 rounded-full animate-bounce">
                            ⚠️ Conflict Target — Adjust {highlightSection === 'weight' ? 'Weight (kg)' : highlightSection === 'ldm' ? 'LDM' : highlightSection === 'volume' ? 'Volume (m³)' : highlightSection === 'pallets' ? 'Quantity (Pallets)' : 'Cargo Specs'}
                          </span>
                        </div>
                      )}

                      {/* Header: Physical cargo dimensions for item */}
                      <div className="flex items-center justify-between pb-2 mb-3 border-b border-border/60">
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 text-primary" />
                          <span className="font-bold text-xs uppercase tracking-wider text-text-primary">
                            {cargoItems.length > 1
                              ? `${t('jsx_cargoItem', 'Cargo Item')} #${index + 1}`
                              : t('order_cargo_main_header', 'Marfă Generală & Specificații Fizice')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {cargo.isAdr && (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold uppercase bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              {cargo.unNumber || 'ADR'}
                            </span>
                          )}
                          {cargoItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCargo(index)}
                              className="px-2.5 py-1 text-xs font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 rounded-lg transition-colors flex items-center gap-1.5 shrink-0"
                              title={t('jsx_removeCargoItem', 'Remove cargo item')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t('btn_delete', 'Șterge')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-7 gap-3">
                        <div className="col-span-2">
                          <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                            {t("jsx_cargoDescripti")} <span className="text-red-500 font-bold">*</span>
                          </label>
                          <input
                            type="text"
                            value={cargo.description}
                            onChange={e => handleCargoChange(index, 'description', e.target.value)}
                            className="input w-full"
                            placeholder={t('cargo_desc_placeholder', 'e.g. Pallets of electronics')}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-text-secondary mb-1.5 flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5"><PalletIcon className="w-3.5 h-3.5" />{t("cargo_quantity", "Cantitate")}</span>
                            {isPalletsTarget && <span className="text-[9px] text-orange-500 font-bold uppercase">Target</span>}
                          </label>
                          <input
                            type="number"
                            value={cargo.quantity != null ? cargo.quantity : ''}
                            onChange={e => handleCargoChange(index, 'quantity', e.target.value)}
                            className={`input w-full transition-all ${isPalletsTarget ? 'border-2 border-orange-500 ring-4 ring-orange-500/50 shadow-md shadow-orange-500/30 animate-pulse font-bold' : ''}`}
                            min="1"
                            placeholder="1"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("cargo_unit_type", "Tip unitate")}</label>
                          <ModalSelect value={cargo.unit || 'pallet'} onChange={v => handleCargoChange(index, 'unit', v)} options={unitOptions} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-text-secondary mb-1.5 flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5"><WeightKgIcon className="w-3.5 h-3.5" />{t("cargo_weight_kg", "Greutate (kg)")}</span>
                            {isWeightTarget && <span className="text-[9px] text-orange-500 font-bold uppercase">Target</span>}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={cargo.weightKg || ''}
                            onChange={e => handleCargoChange(index, 'weightKg', e.target.value)}
                            className={`input w-full transition-all ${isWeightTarget ? 'border-2 border-orange-500 ring-4 ring-orange-500/50 shadow-md shadow-orange-500/30 animate-pulse font-bold' : ''}`}
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-text-secondary mb-1.5 flex items-center justify-between">
                            <span>{t("cargo_volume_cbm", "Volum (m³)")}</span>
                            {isVolumeTarget && <span className="text-[9px] text-orange-500 font-bold uppercase">Target</span>}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={cargo.volumeCbm || ''}
                            onChange={e => handleCargoChange(index, 'volumeCbm', e.target.value)}
                            className={`input w-full transition-all ${isVolumeTarget ? 'border-2 border-orange-500 ring-4 ring-orange-500/50 shadow-md shadow-orange-500/30 animate-pulse font-bold' : ''}`}
                            placeholder="0.00"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-text-secondary mb-1.5 flex items-center justify-between">
                            <span>{t("cargo_ldm", "LDM")}</span>
                            {isLdmTarget && <span className="text-[9px] text-orange-500 font-bold uppercase">Target</span>}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={cargo.ldm || ''}
                            onChange={e => handleCargoChange(index, 'ldm', e.target.value)}
                            className={`input w-full transition-all ${isLdmTarget ? 'border-2 border-orange-500 ring-4 ring-orange-500/50 shadow-md shadow-orange-500/30 animate-pulse font-bold' : ''}`}
                            placeholder="0.00"
                          />
                        </div>
                      </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3 pt-3 border-t border-border/40">
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1.5">{t("jsx_cargoDimension")}</label>
                        <div className="grid grid-cols-3 gap-1">
                          <input type="number" value={cargo.lengthCm || ''} onChange={e => handleCargoChange(index, 'lengthCm', e.target.value)} className="input p-1 text-center" placeholder={t('dim_l', 'L')} />
                          <input type="number" value={cargo.widthCm || ''} onChange={e => handleCargoChange(index, 'widthCm', e.target.value)} className="input p-1 text-center" placeholder={t('dim_w', 'W')} />
                          <input type="number" value={cargo.heightCm || ''} onChange={e => handleCargoChange(index, 'heightCm', e.target.value)} className="input p-1 text-center" placeholder={t('dim_h', 'H')} />
                        </div>
                      </div>
                      <div className="flex flex-col justify-center">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-text-secondary">
                          <input type="checkbox" checked={cargo.stackable} onChange={e => handleCargoChange(index, 'stackable', e.target.checked)} className="checkbox" />
                          <span>{t("jsx_stackable")}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-text-secondary mt-1">
                          <input type="checkbox" checked={cargo.fragile} onChange={e => handleCargoChange(index, 'fragile', e.target.checked)} className="checkbox" />
                          <span>{t("jsx_fragile")}</span>
                        </label>
                      </div>
                      <div className="border-l border-border/60 pl-3">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-text-secondary">
                          <input type="checkbox" checked={cargo.isTemperatureControlled} onChange={e => handleCargoChange(index, 'isTemperatureControlled', e.target.checked)} className="checkbox" />
                          <span>{t("jsx_tempControlled")}</span>
                        </label>
                        {cargo.isTemperatureControlled && <input type="number" step="0.5" value={cargo.requiredTemperature || ''} onChange={e => handleCargoChange(index, 'requiredTemperature', e.target.value)} className="input p-1 text-xs mt-1 w-full" placeholder={t('temp_c_placeholder', 'Temp °C')} />}
                      </div>
                    </div>

                    {hasNoCapacityData(cargo) && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2 py-1 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>{t('up_cargo_missing_dims', 'Cargo measurements are incomplete. LDM and volume cannot be validated reliably for this order.')}</span>
                      </p>
                    )}
                    {(cargo.volumeCbm || cargo.ldm) && (cargo.lengthCm || cargo.widthCm || cargo.heightCm) && (
                      <p className="mt-2 text-[9px] text-text-muted">
                        {t('up_cargo_auto_calc', 'Calculated automatically from dimensions and quantity. You can overwrite it.')}
                      </p>
                    )}

                    {/* ADR Hazardous Goods Section */}
                    <div className="mt-4 pt-4 border-t border-border/60">
                      <AdrCargoSection
                        item={cargo}
                        onChange={(patch) => handleCargoPatch(index, patch)}
                        isPortal={isPortal}
                      />
                    </div>
                  </div>
                );
              })}
              </div>

              {/* Order-Level Composite ADR Assessment Banner */}
              {adrCargoItems.length > 0 && (
                <div className="bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-orange-500/10 border border-amber-500/40 rounded-2xl p-4 shadow-sm animate-in fade-in space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      <span className="font-bold text-xs text-amber-950 dark:text-amber-200">
                        {t('adr_multi_un_summary_title', 'ADR Composite Order Assessment (UNECE ADR 1.1.3.6)')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-900 dark:text-amber-200 border border-amber-500/30">
                        {t('adr_multi_un_items_count', '{{count}} Dangerous Goods item(s)', { count: classifiedAdrItems.length })}
                      </span>
                      <span className={`text-[11px] font-mono font-black px-2.5 py-0.5 rounded-full ${
                        compositeAdr.hasCat0 || compositeAdr.totalPoints > 1000
                          ? 'bg-red-500 text-white'
                          : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                      }`}>
                        {compositeAdr.hasCat0 ? 'CAT 0 (∞)' : `${compositeAdr.totalPoints} / 1,000 pts`}
                      </span>
                    </div>
                  </div>

                  {/* Badges for each UN code in the order */}
                  {classifiedAdrItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-500/20">
                      {classifiedAdrItems.map((item: any, idx: number) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-card/80 border border-border/70 text-[11px] font-mono">
                          <span className="font-black text-amber-600 dark:text-amber-400">{item.unNumber}</span>
                          <span className="truncate max-w-[140px] text-text-secondary">{item.properShippingName}</span>
                          <span className="text-text-muted">· Cls {item.adrClass}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Composite Status verdict */}
                  <div className="text-xs font-semibold">
                    {compositeAdr.isExempt1136 ? (
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/20">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{t('adr_overall_status_exempt', 'Order Partial Exemption Active (ADR 1.1.3.6) — Orange plates and driver ADR certification exempt')}</span>
                      </div>
                    ) : compositeAdr.isFullRegime ? (
                      <div className="flex items-center gap-2 text-red-700 dark:text-red-300 bg-red-500/10 p-2.5 rounded-xl border border-red-500/20">
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        <span>{t('adr_overall_status_full', 'Full ADR Regime Mandatory for this Order — Certified driver, orange plates, and full safety equipment required')}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/20">
                        <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>{t('adr_res_need_data', 'Enter volume or mass to calculate ADR 1.1.3.6 points.')}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleAddCargo}
                  className="flex-1 py-3 border-2 border-dashed border-border rounded-xl text-text-secondary hover:text-primary hover:border-primary/50 hover:bg-primary/5 transition-all flex items-center justify-center gap-2 font-medium text-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t("jsx_addCargoItem")}</span>
                </button>
                {adrCargoItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAddAdrCargo}
                    className="flex-1 py-3 border-2 border-dashed border-amber-500/40 hover:border-amber-500 rounded-xl text-amber-800 dark:text-amber-200 hover:bg-amber-500/10 transition-all flex items-center justify-center gap-2 font-bold text-xs shadow-sm"
                  >
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>{t("adr_add_another_un", "Add another UN Code / Dangerous Goods Item to this Order")}</span>
                  </button>
                )}
              </div>

              {/* ============ COST ESTIMATOR ============ */}
              {!isPortal && showFinancials && (
              <div className="mt-4 bg-gradient-to-br from-blue-950/5 to-primary/5 border border-primary/20 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                  <h3 className="font-bold text-base flex items-center gap-2 text-text-primary">
                    <Calculator className="w-5 h-5 text-primary" />
                    {t('cost_estimator_title', 'Cost Estimator')}
                  </h3>
                  <button
                    type="button"
                    onClick={handleCalculateCost}
                    disabled={costLoading || !pickup.latitude || !dropoff.latitude}
                    className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg font-semibold text-sm hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm hover:shadow-md active:scale-95"
                  >
                    {costLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calculator className="w-4 h-4" />}
                    {t('cost_calculate_btn', 'Calculate Costs')}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 bg-black/5 p-3 rounded-xl">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1 uppercase tracking-wider">
                      {tc('ce_truck')}
                    </label>
                    <ModalSelect
                      id="estimate-truck"
                      value={estimateTruckId}
                      onChange={(v) => { setEstimateTruckId(v); setIsCostRecalculated(false); }}
                      options={[{ value: '', label: tc('ce_none') }, ...trucks.map((tr: any) => ({ value: tr.id, label: tr.plateNumber || tr.plate || tr.name || tr.id }))]}
                      placeholder={tc('ce_none')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1 uppercase tracking-wider">
                      {tc('ce_driver')}
                    </label>
                    <ModalSelect
                      id="estimate-driver"
                      value={estimateDriverId}
                      onChange={(v) => { setEstimateDriverId(v); setIsCostRecalculated(false); }}
                      options={[{ value: '', label: tc('ce_none') }, ...drivers.filter((dr: any) => dr && dr.id).map((dr: any) => ({ value: dr.id, label: ((dr.firstName || dr.user?.firstName || '') + ' ' + (dr.lastName || dr.user?.lastName || '')).trim() || dr.user?.name || dr.name || dr.user?.email || dr.id }))]}
                      placeholder={tc('ce_none')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1 uppercase tracking-wider">
                      {tc('ce_distance')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={estimateDistanceKm}
                      onChange={e => setEstimateDistanceKm(e.target.value)}
                      placeholder={tc('ce_distance_hint')}
                      className="input w-full text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1 uppercase tracking-wider">
                      {tc('ce_toll')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={estimateToll}
                      onChange={e => setEstimateToll(e.target.value)}
                      placeholder={tc('ce_toll_hint')}
                      className="input w-full text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1 uppercase tracking-wider">
                      {tc('ce_margin')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={estimateMargin}
                      onChange={e => setEstimateMargin(e.target.value)}
                      placeholder={tc('ce_margin_hint')}
                      className="input w-full text-sm"
                    />
                  </div>
                  <p className="sm:col-span-2 text-[11px] text-text-secondary">{tc('ce_tms_note')}</p>
                </div>

                {!pickup.latitude || !dropoff.latitude ? (
                  <p className="text-xs text-text-secondary text-center py-3">
                    {t('cost_need_addresses', '⚠ Validate pickup & delivery addresses in Step 2 to enable cost calculation.')}
                  </p>
                ) : !costEstimate ? (
                  <p className="text-xs text-text-secondary text-center py-3">
                    {t('cost_click_calculate', 'Click "Calculate Costs" to estimate transport costs for this route.')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between bg-white/60 dark:bg-card/60 rounded-xl p-3">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-primary" />
                        <span className="text-sm font-semibold">{t('cost_route_distance', 'Route')}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-black text-base text-primary">{costEstimate.distanceKm ? `${costEstimate.distanceKm} km` : '—'}</span>
                        {costEstimate.durationText && <span className="text-xs text-text-secondary ml-2">({costEstimate.durationText})</span>}
                      </div>
                    </div>

                    <div className="bg-white/60 dark:bg-card/60 rounded-xl p-3 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-text-secondary flex items-center gap-1.5">
                          <Fuel className="w-3.5 h-3.5 text-orange-500" />
                          {t('cost_fuel_cost', 'Fuel Cost')}
                        </span>
                        <span className="font-semibold">{costEstimate.fuelCost === null
                          ? (costEstimate.fuelIncluded ? tc('ce_included') : '—')
                          : fmtMoney(costEstimate.fuelCost, form.currency || 'EUR')}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-text-secondary flex items-center gap-1.5">
                          <span className="text-base">🔧</span>
                          {tc('ce_vehicle')}
                        </span>
                        <span className="font-semibold">{costEstimate.vehicleCost === null ? '—' : fmtMoney(costEstimate.vehicleCost, form.currency || 'EUR')}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-text-secondary flex items-center gap-1.5">
                          <span className="text-base">👤</span>
                          {t('fc_driver')}
                        </span>
                        <span className="font-semibold">{costEstimate.driverCost === null ? '—' : fmtMoney(costEstimate.driverCost, form.currency || 'EUR')}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-text-secondary flex items-center gap-1.5">
                          <span className="text-base">🛣</span>
                          {t('cost_toll', 'Road Toll')}
                        </span>
                        <span className={'font-semibold ' + (costEstimate.tollAvailable === false ? 'text-xs italic text-amber-600' : '')}>
                          {costEstimate.tollAvailable === false
                            ? t('toll_unavailable', 'Toll calculation unavailable')
                            : (costEstimate.tollCost === null ? '—' : fmtMoney(costEstimate.tollCost, form.currency || 'EUR'))}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm pt-2 border-t border-border/50 font-bold">
                        <span className="text-text-primary">{costEstimate.totalCost === null ? tc('ce_partial_total') : t('cost_total_cost', 'Total Estimated Cost')}</span>
                        <span className={costEstimate.totalCost === null ? 'text-amber-600' : 'text-red-500'}>
                          {costEstimate.totalCost === null
                            ? (costEstimate.partialTotal === null ? '—' : fmtMoney(costEstimate.partialTotal, form.currency || 'EUR'))
                            : fmtMoney(costEstimate.totalCost, form.currency || 'EUR')}
                        </span>
                      </div>
                      {costEstimate.totalCost === null && (
                        <p className="text-[11px] font-semibold text-amber-600">
                          {tc('ce_incomplete')}
                          {costEstimate.missingFields?.length ? ': ' + translateMissing(tm, costEstimate.missingFields) : ''}
                        </p>
                      )}
                    </div>

                    {costEstimate.priceRange && (
                      <div className="bg-emerald-500/5 border border-emerald-500/25 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">{tc('ce_client_price')}</span>
                          <span className="text-[10px] text-text-secondary">{costEstimate.priceRange.basis === 'cost' ? tc('ce_from_cost') : tc('ce_from_tariff')}</span>
                        </div>
                        <div className="flex justify-between text-[11px] text-text-secondary">
                          <span>{tc('ce_margin_applied')}</span>
                          <span className="font-semibold text-text">{costEstimate.priceRange.margin ?? '—'}{costEstimate.priceRange.margin === null || costEstimate.priceRange.margin === undefined ? '' : '%'}</span>
                        </div>
                        {costEstimate.priceRange.basis === 'cost' ? (
                          <div className="flex justify-between text-sm">
                            <span className="text-text-secondary">{tc('ce_break_even')}</span>
                            <span className="font-semibold">{fmtMoney(costEstimate.priceRange.min, 'EUR')}</span>
                          </div>
                        ) : (
                          <div className="flex justify-between text-sm">
                            <span className="text-text-secondary">{tc('ce_range')}</span>
                            <span className="font-semibold">
                              {fmtMoney(costEstimate.priceRange.min, 'EUR')} — {fmtMoney(costEstimate.priceRange.max, 'EUR')}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-emerald-700">{costEstimate.priceRange.recommended ? fmtMoney(costEstimate.priceRange.recommended, 'EUR') : '—'}</span>
                          {costEstimate.priceRange.recommended > 0 && (
                            <button
                              type="button"
                              onClick={() => setForm(prev => ({ ...prev, price: String(costEstimate.priceRange.recommended) }))}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                            >
                              {tc('ce_apply_price')}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {costEstimate.totalCost !== null && (
                      <div className={'rounded-xl p-4 border-2 ' + (costEstimate.agreedPrice <= 0 ? 'bg-amber-500/10 border-amber-500/30' : costEstimate.profit >= 0 ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/40')}>
                        <div className="flex justify-between items-center mb-2">
                          <span className="text-sm font-semibold text-text-secondary">{t('cost_agreed_price', 'Agreed Price')}</span>
                          <span className="font-bold">{fmtMoney(costEstimate.agreedPrice, form.currency || 'EUR')}</span>
                        </div>
                        {costEstimate.agreedPrice > 0 && costEstimate.profit !== null && (
                          <div className="flex justify-between items-center">
                            <span className={'text-sm font-bold flex items-center gap-1.5 ' + (costEstimate.profit >= 0 ? 'text-green-600' : 'text-red-600')}>
                              {costEstimate.profit >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                              {t('cost_estimated_profit', 'Estimated Profit')}
                            </span>
                            <span className={'font-black text-lg ' + (costEstimate.profit >= 0 ? 'text-green-600' : 'text-red-600')}>
                              {costEstimate.profit >= 0 ? '+' : ''}{fmtMoney(costEstimate.profit, form.currency || 'EUR')}
                            </span>
                          </div>
                        )}
                        {costEstimate.agreedPrice <= 0 ? (
                          <p className="text-xs text-amber-600 dark:text-amber-400 mt-2 flex items-center gap-1 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {t('cost_enter_price_prompt', 'Introduceți prețul agreat în Pasul 1 pentru a calcula profitul și marja.')}
                          </p>
                        ) : costEstimate.profit !== null && costEstimate.profit >= 0 ? (
                          <p className="text-xs text-green-600 mt-2 flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {t('cost_profitable', 'This order is profitable. Margin: {{margin}}%', {
                              margin: Math.min(99.9, Math.max(0.1, (costEstimate.profit / costEstimate.agreedPrice) * 100)).toFixed(1)
                            })}
                          </p>
                        ) : null}
                        {costEstimate.agreedPrice > 0 && costEstimate.profit !== null && costEstimate.profit < 0 && (
                          <div className="mt-3 bg-red-500/10 border border-red-400/40 rounded-lg p-3">
                            <p className="text-xs font-bold text-red-600 flex items-center gap-1.5 mb-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {t('cost_unprofitable_title', '⚠ Warning: Unprofitable Order!')}
                            </p>
                            <p className="text-xs text-red-500">
                              {t('cost_unprofitable_desc', 'The agreed price is lower than estimated transport costs. You can still proceed, but this order will operate at a loss.')}
                            </p>
                            <label className="flex items-center gap-2 mt-3 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={confirmedUnprofitable}
                                onChange={e => setConfirmedUnprofitable(e.target.checked)}
                                className="checkbox"
                              />
                              <span className="text-xs font-semibold text-red-600">
                                {t('cost_unprofitable_confirm', 'I understand and accept this unprofitable order')}
                              </span>
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              )}

            </div>}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-border bg-surface/50 flex justify-between items-center shrink-0 flex-wrap gap-3">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <button type="button" onClick={onClose} className="btn-secondary !px-3 !py-1.5 !text-xs">{t("jsx_cancel")}</button>
            {orderId && !isPortal && (
              <AdvanceStopAction
                stops={tripStops}
                tripStatus={tripStatus}
                onAdvanced={() => onStopsAdvanced?.()}
              />
            )}
          </div>
          <div className="flex gap-3 items-center flex-wrap">
            {/* Unprofitable warning banner in footer */}
            {currentStep === STEPS.length - 1 && showFinancials && costEstimate && costEstimate.profit < 0 && (
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-semibold text-amber-600 bg-amber-50 border border-amber-300 rounded-md px-2 py-1.5">
                <input type="checkbox" checked={confirmedUnprofitable} onChange={e => setConfirmedUnprofitable(e.target.checked)} className="checkbox !w-3.5 !h-3.5" />
                <AlertTriangle className="w-3 h-3" />
                {t('cost_confirm_checkbox', 'Confirm unprofitable order')}
              </label>
            )}
            {currentStep > 0 && <button type="button" onClick={handlePrev} className="btn-secondary flex items-center gap-1.5 !px-3 !py-1.5 !text-xs">
                <ArrowLeft className="w-3.5 h-3.5" />{t("jsx_back")}</button>}
            {currentStep < STEPS.length - 1 ? <button type="button" onClick={handleNext} className="btn-primary flex items-center gap-1.5 shadow-sm hover:shadow-md !px-3 !py-1.5 !text-xs">{t("jsx_nextStep")}<ArrowRight className="w-3.5 h-3.5" />
              </button> : <button type="button" onClick={handleSubmit} disabled={loading || (costEstimate && costEstimate.profit < 0 && !confirmedUnprofitable)} className={`flex items-center gap-1.5 px-4 py-2 text-white rounded-lg font-semibold text-xs shadow-md hover:shadow-lg transition-all duration-150 active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed ${costEstimate && costEstimate.profit < 0 && !confirmedUnprofitable ? 'bg-amber-500 hover:bg-amber-600' : 'bg-green-600 hover:bg-green-700'}`}>
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}{t("jsx_confirmSave")}</button>}
          </div>
        </div>
      </div>

      <ClientFormDrawer
        open={showClientForm}
        form={clientForm}
        setForm={setClientForm}
        onClose={() => setShowClientForm(false)}
        onSubmit={handleCreateClient}
        saving={savingClient}
      />

      <style>{`
        @keyframes wizardIn {
          from { opacity: 0; transform: scale(0.94) translateY(12px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes stepIn {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>;
  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return null;
}
