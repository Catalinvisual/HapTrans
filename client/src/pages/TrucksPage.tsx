import { useSaveConfirm } from "../components/SaveConfirmProvider";
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash2, Search, Truck as TruckIcon, Info, Users, Wrench, Fuel, Battery, Gauge, Boxes, Coins, CalendarDays, CheckCircle2, Settings2, AlertTriangle, User, Mail, Eye, Power, PowerOff } from 'lucide-react';
import api from '../lib/api';
import { useShortcuts } from '../hooks/useShortcuts';
import { focusFirstField } from '../lib/focusFirstField';
import { fmtNumber, fmtMoney, fmtKm } from '../lib/format';
import ConfirmModal from '../components/ConfirmModal';
import toast from 'react-hot-toast';
import { formatDate } from '../lib/dateUtils';
import { useFormStore } from '../store/formStore';
import {
  TRUCK_DIMENSION_FIELDS,
  missingTruckDimensions,
  validateTruckDimensions,
  isMissingTruckDimension,
  truckDimensionInputId,
  safeInternalReturnTo,
  withVehicleUpdated,
  type TruckDimensionKey,
} from '../lib/fleetTruckDeepLink';
import Pagination from '../components/Pagination';
import DataTable from '../components/ui/DataTable';
import type { Column } from '../components/ui/DataTable';
import KpiStrip from '../components/ui/KpiStrip';
import DetailDrawer from '../components/ui/DetailDrawer';
import type { TabDef } from '../components/ui/DetailDrawer';
import BulkBar from '../components/ui/BulkBar';
import StatusBadge from '../components/ui/StatusBadge';
import CustomSelect from '../components/CustomSelect';
import type { SelectOption } from '../components/CustomSelect';
import ExportModal from '../components/ExportModal';
import ExcelIcon from '../components/icons/ExcelIcon';
import PalletIcon from '../components/icons/PalletIcon';
import WeightKgIcon from '../components/icons/WeightKgIcon';
import { useSettingsStore } from '../store/settingsStore';
import { generateTruckPdf } from '../lib/pdfGenerator';
import { PdfLangPicker } from '../components/ui/PdfLangMenu';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { matchesSearch } from '../lib/search';
import { operationalStatusForDisplay, operationalStatusKey } from '../lib/operationalI18n';
import CollabHint from '../components/collab/CollabHint';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';
import { countryNames, countryName } from '../lib/countries';
import {
  TRUCK_FUEL_TYPES,
  normalizeTruckFuelType,
  getTruckFuelProfile,
  fuelTypeLabel,
  fuelConsumptionLabel,
  fuelEnergyPriceLabel,
} from '../lib/truckFuel';
import { FileText, Clock } from 'lucide-react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import DateField from '../components/dashboard/DateField';
import ActivityTimeline from '../components/ActivityTimeline';
import InactiveSection from '../components/ui/InactiveSection';

/** Ownership / variable cost inputs of the central cost model. */
const COST_PROFILE_FIELDS = [
  { key: 'purchasePrice', label: 'truck_cost_purchase_price', fallback: 'Purchase price (€)', step: '0.01' },
  { key: 'purchaseDate', label: 'truck_cost_purchase_date', fallback: 'Purchase date', step: undefined, type: 'date' as const },
  { key: 'residualValue', label: 'truck_cost_residual_value', fallback: 'Estimated residual value (€)', step: '0.01' },
  { key: 'depreciationMonths', label: 'truck_cost_depreciation_months', fallback: 'Depreciation period (months)', step: '1' },
  { key: 'leasingMonthly', label: 'truck_cost_leasing_monthly', fallback: 'Leasing / finance rate (€/month)', step: '0.01' },
  { key: 'leasingInterestMonthly', label: 'truck_cost_leasing_interest', fallback: 'Interest included in the rate (€/month)', step: '0.01' },
  { key: 'insuranceMonthly', label: 'truck_cost_insurance_monthly', fallback: 'Insurance (€/month)', step: '0.01' },
  { key: 'roadTaxAnnual', label: 'truck_cost_road_tax_annual', fallback: 'Road tax (€/year)', step: '0.01' },
  { key: 'apkCostAnnual', label: 'truck_cost_apk_annual', fallback: 'APK / inspections (€/year)', step: '0.01' },
  { key: 'parkingMonthly', label: 'truck_cost_parking_monthly', fallback: 'Parking / storage (€/month)', step: '0.01' },
  { key: 'washingMonthly', label: 'truck_cost_washing_monthly', fallback: 'Washing (€/month)', step: '0.01' },
  { key: 'otherFixedMonthly', label: 'truck_cost_other_fixed', fallback: 'Other fixed costs (€/month)', step: '0.01' },
  { key: 'tireCostPerKm', label: 'truck_cost_tire_per_km', fallback: 'Tyres (€/km)', step: '0.001' },
  { key: 'repairCostPerKm', label: 'truck_cost_repair_per_km', fallback: 'Repairs (€/km)', step: '0.001' },
  { key: 'adBlueConsumptionL100', label: 'truck_cost_adblue_consumption', fallback: 'AdBlue consumption (L/100 km)', step: '0.1' },
  { key: 'adBluePricePerLiter', label: 'truck_cost_adblue_price', fallback: 'AdBlue price (€/L)', step: '0.001' },
] as const;

const TRUCK_TYPES = [
  { value: 'tautliner', label: 'truck_type_tautliner', default: 'Prelată (Tautliner)' },
  { value: 'frigo', label: 'truck_type_frigo', default: 'Frigorific (Frigo)' },
  { value: 'flatbed', label: 'truck_type_flatbed', default: 'Platformă (Flatbed)' },
  { value: 'mega', label: 'truck_type_mega', default: 'Mega Trailer' },
  { value: 'box', label: 'truck_type_box', default: 'Duba (Box)' },
  { value: 'isoterm', label: 'truck_type_isoterm', default: 'Izoterm' },
  { value: 'other', label: 'truck_type_other', default: 'Altul' }
];

const EURONORMS = ['Euro 3', 'Euro 4', 'Euro 5', 'Euro 6'];
const FEATURES = [
  { id: 'adr', label: 'feat_adr', default: 'ADR', icon: AlertTriangle },
  { id: 'lift', label: 'feat_lift', default: 'Lift Hidraulic', icon: Info },
  { id: 'gps', label: 'feat_gps', default: 'GPS Track', icon: Gauge },
  // Mega and Frigo are truck types; they are intentionally not duplicated as
  // selectable features. Existing stored feature values are preserved.
];
const TRUCK_DOC_TYPES = [
  { value: 'apk', label: 'doc_apk', default: 'APK / ITP' },
  { value: 'insurance', label: 'doc_insurance', default: 'Asigurare' },
  { value: 'vignet', label: 'doc_vignet', default: 'Vignet / Tolvignette' },
  { value: 'tir_card', label: 'doc_tir_card', default: 'TIR-caart' },
  { value: 'cmr', label: 'doc_cmr', default: 'CMR' },
  { value: 'other', label: 'doc_other', default: 'Altul' },
];
const TRUCK_STATUSES: SelectOption[] = [
  { value: 'active', label: 'truck_status_active' },
  { value: 'in_trip', label: 'truck_status_in_trip' },
  { value: 'maintenance', label: 'truck_status_maintenance' },
  { value: 'inactive', label: 'truck_status_inactive' },
];

const truckTypeLabel = (truck: any, t: any) => {
  const opt = TRUCK_TYPES.find(o => o.value === (truck.truckType || 'tautliner'));
  return t(opt?.label || 'truck_type_tautliner') || opt?.default || 'Tautliner';
};
const maintWarning = (truck: any) => {
  const next = Number(truck.nextMaintenanceMileage ?? 0);
  const total = Number(truck.totalMileage ?? 0);
  return !!next && total > 0 && (next - total) <= 3000;
};
const maintOverdue = (truck: any) => {
  const next = Number(truck.nextMaintenanceMileage ?? 0);
  const total = Number(truck.totalMileage ?? 0);
  return !!next && total > next;
};
const capLetter = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
function humanName(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (!s.includes('@')) return s;
  const parts = s
    .split('@')[0]
    .split(/[._\-+]+/)
    .map(p => p.replace(/\d+$/g, ''))
    .filter(p => p && !/^(sofer|șofer|driver|drv|user|info|contact|admin|office)$/i.test(p));
  if (parts.length === 2) return `${capLetter(parts[0])} ${capLetter(parts[1])}`;
  if (parts.length > 2) return `${capLetter(parts[0])} ${capLetter(parts[parts.length - 1]).charAt(0)}.`;
  if (parts.length === 1) return capLetter(parts[0]);
  return s;
}
const driverEmail = (d: any) => d?.user?.email || (String(d?.name || '').includes('@') ? d.name : '') || '';
const driverName = (d: any) => {
  const raw = d?.user?.name || d?.name || '';
  if (raw && !String(raw).includes('@')) return raw;
  const mail = driverEmail(d);
  return mail ? humanName(mail) : '—';
};

export default function TrucksPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const confirmSave = useSaveConfirm();
  const formStore = useFormStore();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || 'en').slice(0, 2);
  const company = useSettingsStore(s => s.company);

  const editTruckParam = searchParams.get('editTruck');
  const focusDimensions = searchParams.get('focus') === 'dimensions';
  const returnTo = safeInternalReturnTo(searchParams.get('returnTo'));
  const highlightParam = searchParams.get('highlight');
  const returnToTrip = searchParams.get('returnToTrip');

  const [trucks, setTrucks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [showForm, setShowForm] = useState(editTruckParam ? false : formStore.trucksShowForm);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [trailers, setTrailers] = useState<any[]>([]);
  const [filters, setFilters] = useState<any>({ status: 'all', type: 'all', fuel: 'all' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerTruckId, setDrawerTruckId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState('overview');
  const [showExport, setShowExport] = useState(false);
  const [docForm, setDocForm] = useState({ type: 'apk', documentNumber: '', expiryDate: '' });
  const [formErrors, setFormErrors] = useState<Partial<Record<TruckDimensionKey, { min: number; max: number }>>>({});
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ status: number | null } | null>(null);
  const autoOpenedTruckRef = useRef<string | null>(null);
  const dimensionsHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const heightInputRef = useRef<HTMLInputElement | null>(null);

  const initialForm = {
    plateNumber: '', brand: '', model: '', year: '', vin: '', registrationCountry: '',
    truckType: 'tautliner', euronorm: 'Euro 6', features: [] as string[],
    maxWeightKg: '', maxPallets: '', maxLdm: '', maxVolumeCbm: '', payloadCapacity: '',
    heightCm: '', widthCm: '', lengthCm: '', axleCount: '', fuelType: '', fuelPricePerLiter: '',
    maintenanceCostPerKm: '', fixedCostPerDay: '',
    costPerKm: '', fuelConsumption: '', totalMileage: '', nextMaintenanceMileage: '', driverId: '', trailerId: '', status: 'active',
    ...Object.fromEntries(COST_PROFILE_FIELDS.map(f => [f.key, ''])),
  };

  const [form, setForm] = useState(editTruckParam ? initialForm : formStore.trucksForm || initialForm);
  const [editId, setEditId] = useState<string | null>(editTruckParam ? null : formStore.trucksEditId);
  const missingDimensionFields = missingTruckDimensions(form);
  const dimensionAttention = !!editId && missingDimensionFields.length > 0;
  // A colleague editing the same truck is visible, and a save on an older copy
  // is refused instead of overwriting their change.
  const collab = useRecordCollaboration('Truck', editId || null);

  useEffect(() => {
    formStore.setFormState('trucks', { showForm, editId, form });
  }, [showForm, editId, form]);

  const executeDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete(`/trucks/${deleteId}`);
      toast.success(t('truckDeleted', 'Camion șters cu succes'));
      load();
    } catch {
      toast.error(t('error', 'Eroare'));
    } finally {
      setDeleteId(null);
    }
  };

  const saveTruckDoc = async (truckId: string) => {
    if (!docForm.type || !docForm.expiryDate) {
      toast.error(t('doc_error', 'Completează tipul și data de expirare'));
      return;
    }
    try {
      await api.post('/trucks/' + truckId + '/documents', {
        type: docForm.type,
        documentNumber: docForm.documentNumber,
        expiryDate: docForm.expiryDate,
      });
      toast.success(t('doc_added', 'Document adăugat'));
      setDocForm({ type: 'apk', documentNumber: '', expiryDate: '' });
      load();
    } catch {
      toast.error(t('doc_error_save', 'Eroare la salvarea documentului'));
    }
  };

  const deleteTruckDoc = async (docId: string) => {
    try {
      await api.delete('/trucks/documents/' + docId);
      toast.success(t('doc_deleted', 'Document șters'));
      load();
    } catch {
      toast.error(t('doc_error_delete', 'Eroare la ștergere'));
    }
  };

  const isDocExpired = (d: any) => !!d.expiryDate && new Date(d.expiryDate) < new Date();
  const isDocExpiringSoon = (d: any) => !!d.expiryDate && !isDocExpired(d) && new Date(d.expiryDate) < new Date(Date.now() + 30 * 86400000);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    Promise.all([api.get('/trucks'), api.get('/drivers'), api.get('/trailers')])
      .then(([trucksRes, driversRes, trailersRes]) => {
        setTrucks(trucksRes.data);
        setDrivers(driversRes.data);
        setTrailers(trailersRes.data);
      })
      .catch((err: any) => {
        setLoadError({ status: err?.response?.status ?? null });
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const leaveEditor = (savedTruckId?: string): boolean => {
    setShowForm(false);
    setEditId(null);
    setFormErrors({});
    if (returnTo) {
      navigate((savedTruckId && withVehicleUpdated(returnTo, savedTruckId)) || returnTo);
      return true;
    }
    if (returnToTrip) {
      navigate(`/planning?openTrip=${encodeURIComponent(returnToTrip)}`);
      return true;
    }
    if (editTruckParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('editTruck');
      next.delete('focus');
      next.delete('returnTo');
      setSearchParams(next, { replace: true });
    }
    return false;
  };

  const updateDimension = (key: TruckDimensionKey, value: string) => {
    setForm((current: any) => ({ ...current, [key]: value }));
    setFormErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const dimensionInputClass = (key: TruckDimensionKey) => {
    if (formErrors[key]) return 'input border-red-500 ring-2 ring-red-400/30';
    if (dimensionAttention && missingDimensionFields.includes(key)) {
      return 'input border-amber-500 bg-amber-50/60 ring-2 ring-amber-400/30 dark:bg-amber-950/20';
    }
    return 'input';
  };

  const handleSubmit = async (e?: any) => {
    if (e?.preventDefault) e.preventDefault();
    if (!editId && !form.fuelType) {
      toast.error(t('truck_fuel_type_required', 'Fuel / energy type is required.'));
      return;
    }
    const dimensionErrors = validateTruckDimensions(form);
    if (Object.keys(dimensionErrors).length > 0) {
      setFormErrors(dimensionErrors);
      toast.error(t('truck_dimension_invalid_title', 'Check the highlighted dimension values.'));
      const firstInvalid = TRUCK_DIMENSION_FIELDS.find(field => dimensionErrors[field.key]);
      if (firstInvalid) {
        window.setTimeout(() => document.getElementById(truckDimensionInputId(firstInvalid.key))?.focus(), 0);
      }
      return;
    }
    setFormErrors({});
    if (!await confirmSave()) return;
    try {
      const payload = {
        ...form,
        maxWeightKg: form.maxWeightKg ? Number(form.maxWeightKg) : null,
        maxPallets: form.maxPallets ? Number(form.maxPallets) : null,
        maxLdm: form.maxLdm ? Number(form.maxLdm) : null,
        maxVolumeCbm: form.maxVolumeCbm ? Number(form.maxVolumeCbm) : null,
        payloadCapacity: form.payloadCapacity ? Number(form.payloadCapacity) : null,
        heightCm: form.heightCm ? Number(form.heightCm) : null,
        widthCm: form.widthCm ? Number(form.widthCm) : null,
        lengthCm: form.lengthCm ? Number(form.lengthCm) : null,
        axleCount: form.axleCount ? Number(form.axleCount) : null,
        fuelType: form.fuelType || null,
        fuelPricePerLiter: form.fuelPricePerLiter ? Number(form.fuelPricePerLiter) : null,
        maintenanceCostPerKm: form.maintenanceCostPerKm ? Number(form.maintenanceCostPerKm) : null,
        fixedCostPerDay: form.fixedCostPerDay ? Number(form.fixedCostPerDay) : null,
        costPerKm: form.costPerKm ? Number(form.costPerKm) : null,
        fuelConsumption: form.fuelConsumption ? Number(form.fuelConsumption) : null,
        totalMileage: form.totalMileage ? Number(form.totalMileage) : null,
        nextMaintenanceMileage: form.nextMaintenanceMileage ? Number(form.nextMaintenanceMileage) : null,
        ...Object.fromEntries(COST_PROFILE_FIELDS.map(f => [f.key,
          f.type === 'date'
            ? ((form as any)[f.key] || null)
            : ((form as any)[f.key] === '' || (form as any)[f.key] === null ? null : Number((form as any)[f.key])),
        ])),
        year: form.year ? Number(form.year) : null,
        vin: form.vin?.trim().toUpperCase() || null,
        registrationCountry: form.registrationCountry?.trim().toUpperCase() || null,
        trailerId: form.trailerId || null,
      };

      const savedTruckId = editId;
      if (savedTruckId) {
        await collab.save('patch', `/trucks/${savedTruckId}`, payload);
        toast.success(t('truckUpdated', 'Camion actualizat'));
      } else {
        await api.post('/trucks', payload);
        toast.success(t('truckAdded', 'Camion adăugat'));
      }
      setForm(initialForm);
      setFormErrors({});
      if (leaveEditor(savedTruckId || undefined)) return;
      load();
    } catch (err: any) {
      // Refused because a colleague saved first: keep the form open.
      if (collab.captureConflict(err)) return;
      if (err.response?.status === 403) {
        toast.error(t('fleet_no_permission', 'You do not have permission to edit this truck.'));
      } else {
        toast.error(err.response?.data?.message || t('saveError', 'Eroare la salvare'));
      }
    }
  };

  const typeOptions: SelectOption[] = useMemo(() => [
    { value: 'all', label: t('all_types', 'All types') },
    ...TRUCK_TYPES.map(o => ({ value: o.value, label: t(o.label) || o.default })),
  ], [t]);

  const statusOptions: SelectOption[] = useMemo(() => [
    { value: 'all', label: t('all_statuses', 'All statuses') },
    ...TRUCK_STATUSES.filter(s => s.value !== 'inactive').map(s => ({ value: s.value, label: t(s.label as string, s.value.replace(/_/g, ' ')) as string })),
  ], [t]);

  const fuelOptions: SelectOption[] = useMemo(() => [
    { value: 'all', label: t('all_fuel_types', 'All fuel types') },
    ...TRUCK_FUEL_TYPES.map(value => ({ value, label: fuelTypeLabel(value, t) })),
  ], [t]);

  const formFuelTypeOptions: SelectOption[] = useMemo(() => [
    ...(editId ? [{ value: '', label: t('truck_fuel_not_configured', 'Fuel type not configured') }] : []),
    ...TRUCK_FUEL_TYPES.map(value => ({ value, label: fuelTypeLabel(value, t) })),
  ], [editId, t]);

  const trailerOptions: SelectOption[] = useMemo(() => [
    { value: '', label: t('no_trailer', 'No trailer') },
    ...trailers.map(tr => {
      const assignedTruck = trucks.find(t => t.trailer?.id === tr.id && t.id !== editId);
      return {
        value: tr.id,
        label: tr.plateNumber,
        subLabel: assignedTruck ? `${t('assigned_to', 'Atribuit la')} ${assignedTruck.plateNumber}` : undefined,
        disabled: !!assignedTruck,
      };
    }),
  ], [trailers, trucks, editId, t]);

  const filtered = useMemo(() => {
    return trucks.filter(tr => {
      if (tr.status === 'inactive') return false;
      if (filters.status !== 'all' && tr.status !== filters.status) return false;
      if (filters.type !== 'all' && (tr.truckType || 'tautliner') !== filters.type) return false;
      if (filters.fuel !== 'all' && normalizeTruckFuelType(tr.fuelType) !== filters.fuel) return false;
      return matchesSearch(search, tr.plateNumber, tr.brand, tr.model, tr.vin, tr.registrationCountry, tr.truckType, tr.euronorm, driverName(tr.driver), fuelTypeLabel(tr.fuelType, t));
    });
  }, [trucks, search, filters, t]);

  const inactiveList = useMemo(() => {
    return trucks.filter(tr => {
      if (tr.status !== 'inactive') return false;
      if (filters.type !== 'all' && (tr.truckType || 'tautliner') !== filters.type) return false;
      if (filters.fuel !== 'all' && normalizeTruckFuelType(tr.fuelType) !== filters.fuel) return false;
      return matchesSearch(search, tr.plateNumber, tr.brand, tr.model, tr.vin, tr.registrationCountry, tr.truckType, tr.euronorm, driverName(tr.driver), fuelTypeLabel(tr.fuelType, t));
    });
  }, [trucks, search, filters, t]);

  const sorted = useMemo(() => [...filtered].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()), [filtered]);
  const paginated = sorted.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const inTripCount = trucks.filter(tr => tr.status === 'in_trip').length;
  const availCount = trucks.filter(tr => tr.status === 'active').length;
  const inactiveCount = trucks.filter(tr => tr.status === 'inactive').length;
  const maintCount = trucks.filter(tr => maintOverdue(tr) || maintWarning(tr)).length;
  const withCost = trucks.filter(tr => Number(tr.costPerKm || 0) > 0);
  const avgCost = withCost.length ? withCost.reduce((s, tr) => s + Number(tr.costPerKm), 0) / withCost.length : 0;
  const kpiActiveKey = `${filters.status}_${filters.type}_${filters.fuel || 'all'}`;

  const kpis = [
    { key: 'total', label: t('kpi_trucks_total', 'Total trucks'), value: trucks.length, icon: TruckIcon, active: kpiActiveKey === 'all_all_all' && !search, onClick: () => setFilters({ status: 'all', type: 'all', fuel: 'all' }) },
    { key: 'in_trip', label: t('kpi_trucks_in_trip', 'In trip'), value: inTripCount, color: '#6366f1', icon: CalendarDays, active: filters.status === 'in_trip', onClick: () => setFilters(f => ({ ...f, status: 'in_trip', type: 'all' })) },
    { key: 'available', label: t('kpi_trucks_available', 'Available'), value: availCount, color: '#22c55e', icon: CheckCircle2, active: filters.status === 'active', onClick: () => setFilters(f => ({ ...f, status: 'active', type: 'all' })) },
    { key: 'maintenance', label: t('kpi_trucks_maintenance', 'Service due'), value: maintCount, color: maintCount > 0 ? '#ef4444' : '#22c55e', icon: Wrench, onClick: () => setFilters(f => ({ ...f, status: 'maintenance' })) },
    { key: 'inactive', label: t('inactive_section_title', 'Inactive'), value: inactiveCount, color: '#94a3b8', icon: PowerOff },
    { key: 'avg_cost', label: t('kpi_trucks_avg_cost', 'Avg cost/km'), value: avgCost ? fmtMoney(avgCost) : '—', color: '#f97316', icon: Coins },
  ];

  const toggleTruckActive = async (tr: any) => {
    const next = tr.status === 'inactive' ? 'active' : 'inactive';
    try {
      await api.patch(`/trucks/${tr.id}`, { status: next });
      toast.success(t(next === 'active' ? 'inactive_reactivated_toast' : 'inactive_deactivated_toast', next === 'active' ? 'Reactivated' : 'Moved to inactive'));
      load();
    } catch {
      toast.error(t('error', 'Eroare'));
    }
  };

  const setBulkStatus = async (status: string) => {
    const ids = [...selected];
    try {
      await Promise.all(ids.map(id => api.patch(`/trucks/${id}`, { status })));
      toast.success(`${ids.length} ${t('trucks_updated', 'trucks updated')}`);
      setSelected(new Set());
      load();
    } catch {
      toast.error(t('bulk_update_error', 'Bulk update failed'));
    }
  };
  const bulkDelete = async () => {
    const ids = [...selected];
    try {
      await Promise.all(ids.map(id => api.delete(`/trucks/${id}`)));
      toast.success(`${ids.length} ${t('trucks_updated', 'trucks deleted')}`);
      setSelected(new Set());
      load();
    } catch {
      toast.error(t('bulk_delete_error', 'Bulk delete failed'));
    }
  };

  // N starts a new truck from anywhere on the page; Esc backs out of the editor
  // instead of leaving the page.
  useShortcuts({
    'shift+n': () => {
      if (showForm) {
        focusFirstField();
        return;
      }
      if (drawerTruckId) return;
      setForm(initialForm);
      setEditId(null);
      setFormErrors({});
      setShowForm(true);
      focusFirstField();
    },
    'escape': () => {
      if (showForm) {
        setShowForm(false);
        setEditId(null);
        setForm(initialForm);
        return;
      }
      if (drawerTruckId) setDrawerTruckId(null);
    },
  });

  const openEdit = (truck: any) => {
    setForm({
      plateNumber: truck.plateNumber || '', brand: truck.brand || '', model: truck.model || '', year: truck.year || '',
      vin: truck.vin || '', registrationCountry: truck.registrationCountry || '',
      truckType: truck.truckType || 'tautliner', euronorm: truck.euronorm || 'Euro 6', features: truck.features || [],
      maxWeightKg: truck.maxWeightKg || '', maxPallets: truck.maxPallets || '', maxLdm: truck.maxLdm || '', maxVolumeCbm: truck.maxVolumeCbm || '',
      payloadCapacity: truck.payloadCapacity || '',
      heightCm: truck.heightCm || '', widthCm: truck.widthCm || '', lengthCm: truck.lengthCm || '', axleCount: truck.axleCount || '',
      fuelType: normalizeTruckFuelType(truck.fuelType) || '', fuelPricePerLiter: truck.fuelPricePerLiter || '',
      maintenanceCostPerKm: truck.maintenanceCostPerKm || '', fixedCostPerDay: truck.fixedCostPerDay || '',
      costPerKm: truck.costPerKm || '', fuelConsumption: truck.fuelConsumption || '',
      totalMileage: truck.totalMileage || '', nextMaintenanceMileage: truck.nextMaintenanceMileage || '', driverId: truck.driver?.id || '',
      trailerId: truck.trailer?.id || '', status: truck.status || 'active',
      ...Object.fromEntries(COST_PROFILE_FIELDS.map(f => {
        const raw = truck[f.key];
        if (raw === null || raw === undefined) return [f.key, ''];
        return [f.key, f.type === 'date' ? String(raw).slice(0, 10) : raw];
      })),
    });
    setEditId(truck.id);
    setFormErrors({});
    setDeepLinkError(null);
    setShowForm(true);
  };

  // Shows the current copy of the truck being edited, after a colleague saved.
  const reloadRecord = () => {
    const current = trucks.find((item: any) => item.id === editId);
    if (current) {
      openEdit(current);
      return;
    }
    setShowForm(false);
    setEditId(null);
    load();
  };

  useEffect(() => {
    if (!editTruckParam || loading) return;
    if (autoOpenedTruckRef.current === editTruckParam) return;
    if (loadError) {
      setShowForm(false);
      setEditId(null);
      return;
    }
    autoOpenedTruckRef.current = editTruckParam;
    const tr = trucks.find(item => item.id === editTruckParam);
    if (!tr) {
      setShowForm(false);
      setEditId(null);
      setDeepLinkError(t('truck_not_found', 'The selected truck could not be found or you do not have access to edit it.'));
      return;
    }
    openEdit(tr);
  }, [editTruckParam, loading, trucks, loadError, openEdit, t]);

  useEffect(() => {
    if (editTruckParam) return;
    const editIdParam = searchParams.get('editId') || searchParams.get('edit');
    const searchParam = searchParams.get('search');
    if (searchParam && !search) {
      setSearch(searchParam);
    }
    if ((editIdParam || searchParam) && trucks.length > 0) {
      const tr = trucks.find(t => (editIdParam && t.id === editIdParam) || (searchParam && t.plateNumber?.toLowerCase().includes(searchParam.toLowerCase())));
      if (tr) {
        openEdit(tr);
      }
    }
  }, [trucks, searchParams, editTruckParam]);

  useEffect(() => {
    if (!showForm || !editTruckParam || !focusDimensions) return;
    const timer = window.setTimeout(() => {
      dimensionsHeadingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      heightInputRef.current?.focus({ preventScroll: true });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [showForm, editTruckParam, focusDimensions, editId]);

  const toggleFeature = (id: string) => {
    const feats = form.features || [];
    setForm({ ...form, features: feats.includes(id) ? feats.filter((f: string) => f !== id) : [...feats, id] });
  };

  const drawerTruck = drawerTruckId ? trucks.find(tr => tr.id === drawerTruckId) : null;
  const formFuelProfile = getTruckFuelProfile(form.fuelType);
  const registrationCountryOptions: SelectOption[] = useMemo(() => {
    let display: any = null;
    try {
      display = new (Intl as any).DisplayNames([i18n.language || 'en'], { type: 'region' });
    } catch {}
    return [
      { value: '', label: t('not_assigned', '—') },
      ...Object.keys(countryNames)
        .map((code) => ({ value: code, label: display?.of(code) || countryName(code, 'en') }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ];
  }, [i18n.language, t]);
  const countryLabel = (code?: string | null) =>
    code ? (registrationCountryOptions.find((option) => option.value === code)?.label || code) : '—';

  const columns: Column<any>[] = [
    {
      key: 'vehicle', label: t('vehicle', 'Vehicle'), width: '220px',
      render: tr => (
        <div>
          <div className="font-bold text-text-primary flex items-center gap-2">
            <TruckIcon className="w-3.5 h-3.5 text-primary" />{tr.plateNumber}
            {tr.trailer && (
              <span className="text-[10px] bg-primary/10 text-primary border border-primary/20 font-bold px-1.5 py-0.2 rounded-md" title={`${t('trailer', 'Trailer')}: ${tr.trailer.plateNumber}`}>
                T: {tr.trailer.plateNumber}
              </span>
            )}
          </div>
          <div className="text-[11px] text-text-secondary">{tr.brand} {tr.model}{tr.year ? ` · ${tr.year}` : ''}</div>
        </div>
      ),
    },
    {
      key: 'type', label: t('truckType', 'Type'),
      render: tr => (
        <div>
          <div className="text-xs font-semibold">{truckTypeLabel(tr, t)}</div>
          <div className="text-[11px] text-text-secondary">{tr.euronorm || 'Euro 6'}</div>
        </div>
      ),
      hideBelow: 'md',
    },
    {
      key: 'driver', label: t('driver', 'Driver'),
      render: tr => {
        if (!tr.driver) return <span className="text-xs text-text-muted italic">— {t('unassigned', 'Unassigned')}</span>;
        const email = driverEmail(tr.driver);
        return (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-text-primary min-w-0" title={email || driverName(tr.driver)}>
            <User className="w-3 h-3 text-text-muted shrink-0" />
            <span className="truncate">{driverName(tr.driver)}</span>
            {email && <Mail className="w-3 h-3 text-text-muted/60 shrink-0" />}
          </span>
        );
      },
      hideBelow: 'lg',
    },
    {
      key: 'status', label: t('status', 'Status'),
      render: tr => <StatusBadge type="fleet" status={tr.status || 'active'} label={t(`truck_status_${tr.status || 'active'}`, (tr.status || 'active').replace(/_/g, ' ')) as string} />,
    },
    {
      key: 'capacity', label: t('capacity_specs', 'Capacity & specs'), align: 'left', width: '150px',
      render: tr => {
        const w = Number(tr.payloadCapacity || tr.maxWeightKg || 0);
        const pallets = Number(tr.maxPallets || 0);
        const ldm = Number(tr.maxLdm || 0);
        return (
          <div className="text-left leading-tight">
            <div className="text-[12px] font-bold text-text-primary flex items-center justify-start gap-1">
              <WeightKgIcon className="w-3.5 h-3.5" />{w ? `${fmtNumber(w / 1000, 1)}t` : '—'}
            </div>
            <div className="text-[11px] text-text-secondary flex items-center justify-start gap-1 whitespace-nowrap">
              <PalletIcon className="w-3.5 h-3.5" />{pallets ? `${pallets} plt` : '—'}{ldm ? ` • ${fmtNumber(ldm, 1)} LDM` : ''}
            </div>
          </div>
        );
      },
    },
    {
      key: 'fuel', label: t('truck_fuel_type', 'Fuel / energy type'), align: 'left',
      render: tr => {
        const profile = getTruckFuelProfile(tr.fuelType);
        const unit = profile?.unit;
        return (
          <div className="text-left leading-tight">
            <div className="text-[11px] font-bold text-text-primary whitespace-nowrap">
              {tr.fuelType ? fuelTypeLabel(tr.fuelType, t) : <span className="text-amber-600 italic">{t('truck_fuel_not_configured', 'Fuel type not configured')}</span>}
            </div>
            <div className="text-[10px] text-text-secondary whitespace-nowrap">
              {Number(tr.fuelConsumption || 0) ? `${fmtNumber(tr.fuelConsumption, 1)} ${unit || t('truck_fuel_unit_unknown', 'unit not configured')}` : '—'}
            </div>
          </div>
        );
      },
      hideBelow: 'lg',
    },
    {
      key: 'cost', label: t('cost_km', 'Cost/km'), align: 'right',
      render: tr => <span className="text-xs font-bold text-primary">{Number(tr.costPerKm || 0) ? fmtMoney(Number(tr.costPerKm)) : '—'}</span>,
    },
    {
      key: 'service', label: t('next_service', 'Next service'), width: '170px',
      render: tr => {
        // 1. Check if an APK document exists
        const apkDoc = (tr.documents || []).find((d: any) => d.type === 'apk');
        if (apkDoc?.expiryDate) {
          const daysLeft = Math.ceil((new Date(apkDoc.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          const barColor = daysLeft <= 0 || daysLeft < 15 ? 'bg-red-500 animate-pulse' : daysLeft < 30 ? 'bg-amber-500' : 'bg-green-500/60';
          const pct = Math.max(0, Math.min(100, Math.round((daysLeft / 365) * 100)));
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <div className="w-10 bg-surface h-1 rounded-full overflow-hidden shrink-0">
                <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct || 100}%` }} />
              </div>
              <span className="text-[11px] font-semibold text-text-secondary">APK {new Date(apkDoc.expiryDate).toLocaleDateString(i18n.language || 'en-GB')}</span>
              {daysLeft <= 0 ? (
                <span className="text-red-500 font-bold text-[11px]">{t('service_overdue', 'Overdue')}</span>
              ) : (
                <span className={daysLeft < 15 ? 'text-red-500 font-bold text-[11px]' : daysLeft < 30 ? 'text-amber-600 font-semibold text-[11px]' : 'text-green-600 font-semibold text-[11px]'}>
                  {daysLeft}d
                </span>
              )}
            </div>
          );
        }

        // 2. Fall back to mileage-based next service
        const next = Number(tr.nextMaintenanceMileage || 0);
        const total = Number(tr.totalMileage || 0);
        if (!next) return <span className="text-xs text-text-muted">—</span>;
        const left = next - total;
        const pct = next > 0 ? Math.min(100, Math.max(0, Math.round((total / next) * 100))) : 0;
        return (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <div className="w-10 bg-surface h-1 rounded-full overflow-hidden shrink-0">
              <div className={`h-full rounded-full ${left <= 0 ? 'bg-red-500' : left <= 3000 ? 'bg-amber-500' : 'bg-green-500/60'}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[11px] font-semibold text-text-secondary">{fmtKm(total)}</span>
            {left <= 0 ? <span className="text-red-500 font-bold text-[11px]">{t('service_overdue', 'Overdue')}</span> : left <= 3000 ? <span className="text-amber-600 text-[11px]">{t('service_in', 'in')} {fmtKm(left)}</span> : null}
          </div>
        );
      },
    },
    {
      key: 'docs', label: t('documents', 'Docs'), align: 'center',
      render: tr => {
        const expired = (tr.documents || []).filter((d: any) => isDocExpired(d));
        const soon = (tr.documents || []).filter((d: any) => isDocExpiringSoon(d));
        return (
          <div className="flex items-center justify-center gap-1.5">
            {expired.length > 0 && <span title={t('doc_expired', 'Expirat') as string}><AlertTriangle className="w-3.5 h-3.5 text-red-500" /></span>}
            {soon.length > 0 && <span title={t('doc_expiring', 'Expiră curând') as string}><AlertTriangle className="w-3.5 h-3.5 text-amber-500" /></span>}
            <span className="text-xs font-semibold">{tr.documents?.length || 0}</span>
          </div>
        );
      },
      hideBelow: 'lg',
    },
    {
      key: 'actions', label: t('actions', 'Actions'), align: 'right', sticky: 'right', width: '150px',
      render: tr => (
        <div className="flex items-center justify-end gap-0.5" onClick={e => e.stopPropagation()}>
          <PdfLangPicker onPick={async (lang) => {
             try {
               const { blob, filename } = await generateTruckPdf(tr, company, { autoSave: false, lang });
               await archiveAndDownloadPdf({
                 pdfBlob: blob,
                 defaultFilename: filename,
                 sourceType: 'truck',
                 sourceId: tr.id,
                 sourceReference: tr.plateNumber || String(tr.id),
               });
             } catch (err) {
               toast.error(t('error_pdf', 'Failed to generate PDF'));
             }
          }}><button className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('download_truck_pdf', { plate: tr.plateNumber, defaultValue: 'Download truck profile PDF: {{plate}}' })} aria-label={t('download_truck_pdf', { plate: tr.plateNumber, defaultValue: 'Download truck profile PDF: {{plate}}' })}>
            <FileText className="w-3 h-3" aria-hidden="true" />
          </button></PdfLangPicker>
          <button onClick={() => setDrawerTruckId(tr.id)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('details', 'Details')}><Eye className="w-3 h-3" /></button>
          <button onClick={() => openEdit(tr)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('edit', 'Edit')}><Pencil className="w-3 h-3" /></button>
          <button onClick={(e) => { e.stopPropagation(); toggleTruckActive(tr); }} className={`p-1 rounded-lg hover:bg-surface transition-colors ${tr.status === 'inactive' ? 'text-emerald-600 hover:text-emerald-700' : 'text-text-secondary hover:text-amber-600'}`} title={t(tr.status === 'inactive' ? 'inactive_toggle_reactivate' : 'inactive_toggle_deactivate', tr.status === 'inactive' ? 'Reactivate' : 'Move to inactive')}><Power className="w-3 h-3" /></button>
          <button onClick={() => setDeleteId(tr.id)} className="p-1 text-text-secondary hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors" title={t('delete', 'Delete')}><Trash2 className="w-3 h-3" /></button>
        </div>
      ),
    },
  ];

  const footerCells = [
    <td key="vehicle" colSpan={4} className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-text-secondary">{filtered.length} {t('results', 'results')}</td>,
    <td key="capacity" className="px-3 py-2 text-right text-xs font-bold text-text-primary whitespace-nowrap"><span className="inline-flex items-center gap-1 justify-end"><WeightKgIcon className="w-3.5 h-3.5" />{filtered.length ? `${fmtNumber(Math.round(filtered.reduce((s, tr) => s + Number(tr.payloadCapacity || tr.maxWeightKg || 0), 0) / filtered.length) / 1000, 1)}t` : '—'} · <PalletIcon className="w-3.5 h-3.5" />{filtered.reduce((s, tr) => s + Number(tr.maxPallets || 0), 0) || 0} plt</span></td>,
    <td key="fuel" className="px-3 py-2 text-right text-xs font-bold text-text-primary">—</td>,
    <td key="cost" className="px-3 py-2 text-right text-xs font-bold text-primary whitespace-nowrap">{avgCost ? fmtMoney(avgCost) : '—'}</td>,
    <td key="service" className="px-3 py-2" />,
    <td key="docs" className="px-3 py-2 text-center text-xs font-bold text-text-primary">{filtered.reduce((s, tr) => s + (tr.documents?.length || 0), 0)}</td>,
    <td key="actions" className="px-3 py-2" />,
  ];

  const tabs: TabDef[] = drawerTruck ? [
    {
      key: 'overview', label: t('tab_overview', 'Overview'),
      content: (
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-4 bg-surface/50 rounded-xl border border-border">
            <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary"><TruckIcon className="w-6 h-6" /></div>
            <div>
              <div className="font-black text-lg text-text-primary">{drawerTruck.plateNumber}</div>
              <div className="text-sm text-text-secondary">{drawerTruck.brand} {drawerTruck.model}{drawerTruck.year ? ` · ${drawerTruck.year}` : ''}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('truckType', 'Type')}</div><div className="text-sm font-bold mt-0.5">{truckTypeLabel(drawerTruck, t)}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('euronorm', 'Euronorm')}</div><div className="text-sm font-bold mt-0.5">{drawerTruck.euronorm || 'Euro 6'}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('truck_fuel_type', 'Fuel / energy type')}</div><div className="text-sm font-bold mt-0.5">{drawerTruck.fuelType ? fuelTypeLabel(drawerTruck.fuelType, t) : <span className="text-amber-600 italic">{t('truck_fuel_not_configured', 'Fuel type not configured')}</span>}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('truck_fuel_consumption', 'Consumption')}</div><div className="text-sm font-bold mt-0.5">{drawerTruck.fuelConsumption ? `${fmtNumber(drawerTruck.fuelConsumption, 1)} ${getTruckFuelProfile(drawerTruck.fuelType)?.unit || t('truck_fuel_unit_unknown', 'unit not configured')}` : '—'}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('vin', 'VIN')}</div><div className="text-sm font-bold mt-0.5 font-mono">{drawerTruck.vin || '—'}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('registration_country', 'Registration country')}</div><div className="text-sm font-bold mt-0.5">{countryLabel(drawerTruck.registrationCountry)}</div></div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <StatusBadge type="fleet" status={drawerTruck.status || 'active'} label={t(`truck_status_${drawerTruck.status || 'active'}`, (drawerTruck.status || 'active').replace(/_/g, ' ')) as string} size="md" />
            {(drawerTruck.features || []).map((f: string) => (
              <span key={f} className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface border border-border text-text-secondary uppercase">{t(`feat_${f}`, f)}</span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-surface/50 rounded-xl p-3 border border-border">
              <div className="text-[10px] font-bold uppercase text-text-secondary mb-1 flex items-center gap-1"><Users className="w-3 h-3" />{t('driver', 'Driver')}</div>
              {drawerTruck.driver ? <div className="text-sm font-bold text-text-primary">{driverName(drawerTruck.driver)}</div> : <div className="text-sm text-text-muted italic">{t('no_driver_assigned', 'No driver assigned')}</div>}
            </div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border">
              <div className="text-[10px] font-bold uppercase text-text-secondary mb-1 flex items-center gap-1"><TruckIcon className="w-3 h-3" />{t('trailer', 'Trailer')}</div>
              {drawerTruck.trailer ? <div className="text-sm font-bold text-text-primary">{drawerTruck.trailer.plateNumber}</div> : <div className="text-sm text-text-muted italic">{t('no_trailer_assigned', 'No trailer assigned')}</div>}
            </div>
          </div>
          <div className="mt-6 pt-4 border-t border-border/60 grid grid-cols-2 gap-3 text-xs text-text-secondary">
            <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
              <div className="p-1.5 bg-primary/10 rounded-lg text-primary mt-0.5 shrink-0">
                <CalendarDays className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('created_at', 'Created')}</div>
                <div className="font-semibold text-text-primary mt-0.5">{formatDate(drawerTruck.createdAt)}</div>
              </div>
            </div>
            <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
              <div className="p-1.5 bg-blue-100 dark:bg-blue-950/40 rounded-lg text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('last_updated', 'Last updated')}</div>
                <div className="font-semibold text-text-primary mt-0.5">{formatDate(drawerTruck.updatedAt)}</div>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <ActivityTimeline
              entityType="Truck"
              entityId={drawerTruck.id}
              createdAt={drawerTruck.createdAt}
              createdBy={drawerTruck.createdBy?.name || drawerTruck.createdBy?.email}
              updatedAt={drawerTruck.updatedAt}
              updatedBy={drawerTruck.updatedBy?.name || drawerTruck.updatedBy?.email}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'specs', label: t('tab_specs', 'Specifications'),
      content: (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t('payload', 'Payload')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.payloadCapacity ? `${fmtNumber(Number(drawerTruck.payloadCapacity))} ` : '—'}<span className="text-xs text-text-secondary">{drawerTruck.payloadCapacity ? 'kg' : ''}</span></div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t('maxWeightKg', 'Max gross weight')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.maxWeightKg ? `${fmtNumber(Number(drawerTruck.maxWeightKg))} ` : '—'}<span className="text-xs text-text-secondary">{drawerTruck.maxWeightKg ? 'kg' : ''}</span></div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><PalletIcon className="w-3.5 h-3.5" />{t('maxPallets', 'Pallets')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.maxPallets || '—'}</div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Gauge className="w-3 h-3" />{t('maxLdm', 'LDM')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.maxLdm ? `${drawerTruck.maxLdm} m` : '—'}</div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Boxes className="w-3 h-3" />{t('maxVolumeCbm', 'Volume')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.maxVolumeCbm ? `${drawerTruck.maxVolumeCbm} m³` : '—'}</div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Fuel className="w-3 h-3" />{t('truck_fuel_consumption', 'Consumption')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.fuelConsumption ? `${fmtNumber(drawerTruck.fuelConsumption, 1)} ${getTruckFuelProfile(drawerTruck.fuelType)?.unit || t('truck_fuel_unit_unknown', 'unit not configured')}` : '—'}</div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Coins className="w-3 h-3" />{t('cost_km', 'Cost/km')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.costPerKm ? fmtMoney(Number(drawerTruck.costPerKm)) : '—'}</div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border">
            <div className="text-[10px] font-bold uppercase text-text-secondary">{t('truck_dimensions', 'Dimensions L × W × H')}</div>
            <div className="text-lg font-black mt-0.5">
              {drawerTruck.lengthCm || drawerTruck.widthCm || drawerTruck.heightCm
                ? `${drawerTruck.lengthCm || '—'} × ${drawerTruck.widthCm || '—'} × ${drawerTruck.heightCm || '—'}`
                : '—'}
              {(drawerTruck.lengthCm || drawerTruck.widthCm || drawerTruck.heightCm) && <span className="text-xs text-text-secondary"> cm</span>}
            </div>
          </div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border">
            <div className="text-[10px] font-bold uppercase text-text-secondary">{t('axleCount', 'Axles')}</div>
            <div className="text-lg font-black mt-0.5">{drawerTruck.axleCount || '—'}</div>
          </div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border">
            <div className="text-[10px] font-bold uppercase text-text-secondary">{t('truck_energy_price', 'Energy price')}</div>
            <div className="text-lg font-black mt-0.5">
              {drawerTruck.fuelPricePerLiter
                ? `${fmtNumber(Number(drawerTruck.fuelPricePerLiter), 3)} €/${getTruckFuelProfile(drawerTruck.fuelType)?.unit?.split('/')[0] || ''}`
                : '—'}
            </div>
          </div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border">
            <div className="text-[10px] font-bold uppercase text-text-secondary">{t('totalMileage', 'Total mileage')}</div>
            <div className="text-lg font-black mt-0.5">{drawerTruck.totalMileage ? `${fmtNumber(Number(drawerTruck.totalMileage))} km` : '—'}</div>
          </div>
        </div>
      ),
    },
    {
      // A trip can carry several orders. This tab flattens every order of the
      // truck's trips (the API returns them per trip, not just the first one),
      // so the fleet view shows the same orders as Trip Details and Planning.
      key: 'orders', label: `${t('orders', 'Orders')} (${(drawerTruck.orders || []).length})`,
      content: (
        <div className="space-y-2">
          {(drawerTruck.orders || []).length === 0 ? (
            <div className="p-6 text-center text-sm text-text-muted italic bg-surface/40 rounded-xl border border-border">
              {t('no_orders_assigned', 'No orders assigned to this truck')}
            </div>
          ) : (
            (drawerTruck.orders || []).map((order: any) => (
              <div key={order.id} className="rounded-xl border border-border bg-surface/40 p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-text-primary truncate">{order.orderNumber || order.id}</span>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-surface border border-border text-text-secondary">
                      {t(operationalStatusKey(order), operationalStatusForDisplay(order))}
                    </span>
                  </div>
                  <div className="text-xs text-text-secondary mt-0.5 truncate">
                    {order.client?.name || '—'}
                    {order.trip?.tripNumber ? ` · ${order.trip.tripNumber}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0 text-xs font-bold text-text-secondary tabular-nums">
                  <div className="inline-flex items-center gap-1 justify-end"><WeightKgIcon className="w-3.5 h-3.5" />{fmtNumber(Math.round((order.cargoItems || []).reduce((sum: number, item: any) => sum + Number(item.weightKg || 0), 0)))} kg</div>
                  <div className="inline-flex items-center gap-1 justify-end mt-0.5"><PalletIcon className="w-3.5 h-3.5" />{(order.cargoItems || []).reduce((sum: number, item: any) => sum + (String(item.unit || 'pallet').toLowerCase() === 'pallet' ? Number(item.quantity || 0) : 0), 0)}</div>
                </div>
              </div>
            ))
          )}
        </div>
      ),
    },
    {
      key: 'maintenance', label: t('tab_maintenance', 'Maintenance'),
      content: (
        <div className="space-y-4">
          {maintOverdue(drawerTruck) || maintWarning(drawerTruck) ? (
            <div className="p-3 rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-900 flex items-start gap-2 text-sm font-semibold text-red-600 dark:text-red-400">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{maintOverdue(drawerTruck) ? t('service_overdue', 'Maintenance overdue') : t('service_due', 'Maintenance due soon')}
            </div>
          ) : null}
          <div className="bg-surface/50 rounded-xl p-4 border border-border">
            <div className="text-[10px] font-bold uppercase text-text-secondary mb-1 flex items-center gap-1"><Gauge className="w-3 h-3" />{t('mileage', 'Mileage')}</div>
            <div className="text-2xl font-black text-text-primary">{fmtNumber(Number(drawerTruck.totalMileage || 0))} <span className="text-xs text-text-secondary">km</span></div>
            {(() => {
              const apkDoc = (drawerTruck.documents || []).find((d: any) => d.type === 'apk');
              if (apkDoc?.expiryDate) {
                const daysLeft = Math.ceil((new Date(apkDoc.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                const barColor = daysLeft <= 0 || daysLeft < 15 ? 'bg-red-500 animate-pulse' : daysLeft < 30 ? 'bg-amber-500' : 'bg-green-500/80';
                const pct = Math.max(0, Math.min(100, Math.round((daysLeft / 365) * 100)));
                return (
                  <>
                    <div className="mt-3 text-[10px] font-bold uppercase text-text-secondary mb-1">
                      {t('next_service', 'Next service')} (APK): {new Date(apkDoc.expiryDate).toLocaleDateString(i18n.language || 'en-GB')} 
                      {daysLeft <= 0 ? (
                        <span className="text-red-500 font-bold ml-1">({t('service_overdue', 'Overdue')})</span>
                      ) : (
                        <span className={daysLeft < 15 ? 'text-red-500 font-bold ml-1' : 'ml-1'}>({daysLeft} days left)</span>
                      )}
                    </div>
                    <div className="w-full bg-surface h-2 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct || 100}%` }} />
                    </div>
                  </>
                );
              }

              const next = Number(drawerTruck.nextMaintenanceMileage || 0);
              const total = Number(drawerTruck.totalMileage || 0);
              const left = next - total;
              const barColor = left <= 0 ? 'bg-red-500' : left <= 3000 ? 'bg-amber-500' : 'bg-green-500/80';
              const pct = next > 0 ? Math.min(100, Math.max(0, Math.round((total / next) * 100))) : 0;
              return (
                <>
                  <div className="mt-3 text-[10px] font-bold uppercase text-text-secondary mb-1">{t('next_service', 'Next service')}: {fmtKm(next)}</div>
                  <div className="w-full bg-surface h-2 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                </>
              );
            })()}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Fuel className="w-3 h-3" />{t('truck_fuel_type', 'Fuel / energy type')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.fuelType ? fuelTypeLabel(drawerTruck.fuelType, t) : <span className="text-amber-600 italic text-sm">{t('truck_fuel_not_configured', 'Fuel type not configured')}</span>}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Coins className="w-3 h-3" />{t('cost_km', 'Cost/km')}</div><div className="text-lg font-black mt-0.5">{drawerTruck.costPerKm ? fmtMoney(Number(drawerTruck.costPerKm)) : '—'}</div></div>
          </div>
        </div>
      ),
    },
    {
      key: 'documents', label: t('tab_documents', 'Documents'), badge: drawerTruck.documents?.length || 0,
      content: (
        <div className="space-y-3">
          <div className="bg-surface/50 rounded-xl p-3 border border-border space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1"><FileText className="w-3.5 h-3.5" />{t('add_document', 'Add Document')}</div>
            <CustomSelect className="w-full" value={docForm.type} onChange={v => setDocForm({ ...docForm, type: v })} options={TRUCK_DOC_TYPES.map(dt => ({ value: dt.value, label: t(dt.label) || dt.default }))} />
            <input className="input" placeholder={t('document_number', 'Document number')} value={docForm.documentNumber} onChange={e => setDocForm({ ...docForm, documentNumber: e.target.value })} />
            
            <DateField
              value={docForm.expiryDate}
              onChange={(v) => setDocForm({ ...docForm, expiryDate: v })}
              lang={lang}
              allowPast={false}
              placeholder={t('expiry_date', 'Expiry Date (DD/MM/YYYY)')}
              title={t('expiry_date', 'Expiry Date')}
            />
            
            <button className="btn-primary w-full text-sm" onClick={() => saveTruckDoc(drawerTruck.id)}><Plus className="w-3.5 h-3.5 inline mr-1" />{t('save', 'Save')}</button>
          </div>
          {drawerTruck.documents?.length ? (
            <div className="space-y-2">
              {drawerTruck.documents.map((d: any) => (
                <div key={d.id} className="flex items-center justify-between p-3 bg-surface/50 rounded-xl border border-border">
                  <div>
                    <div className="text-sm font-bold text-text-primary">{t(`doc_${d.type || 'other'}`, d.type || 'Document') as string}</div>
                    <div className="text-[11px] text-text-secondary">{(d.documentNumber || '—')}{d.expiryDate ? ` · ${formatDate(d.expiryDate)}` : ''}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {d.expiryDate && <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${isDocExpired(d) ? 'bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400' : isDocExpiringSoon(d) ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400' : 'bg-green-100 text-green-600 dark:bg-green-950/40 dark:text-green-400'}`}>{isDocExpired(d) ? t('doc_expired', 'Expirat') : isDocExpiringSoon(d) ? t('doc_expiring', 'Expiră curând') : t('doc_valid', 'Valid')}</span>}
                    <button onClick={() => deleteTruckDoc(d.id)} className="p-1.5 text-text-secondary hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors" title={t('delete', 'Delete')}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          ) : <div className="text-sm text-text-secondary p-4 text-center">{t('no_documents', 'Niciun document')}</div>}
        </div>
      ),
    },
    {
      key: 'telematics',
      label: t('tab_telematics', 'Telematică & Tahograf'),
      content: (
        <div className="space-y-4">
          {/* Telematics Header */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-surface/60 border border-border">
            <div>
              <div className="text-[10px] font-black uppercase text-text-secondary tracking-wider">Status Conexiune CAN-bus</div>
              <div className="flex items-center gap-2 mt-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE (Test Simulator / FMS)
                </span>
              </div>
            </div>
            <button
              onClick={async () => {
                try {
                  const res = await api.post('/telematics/test-connection', {
                    provider: 'test_simulator',
                    truckId: drawerTruck.id,
                  });
                  if (res.data.success) {
                    toast.success(res.data.message || 'Conexiune validă!');
                  } else {
                    toast.error(res.data.message || 'Conexiune eșuată');
                  }
                } catch (e) {
                  toast.error(t('connection_test_error', 'Eroare la testarea conexiunii'));
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold shadow-sm hover:bg-primary/90 transition-all"
            >
              Test Connection
            </button>
          </div>

          {/* Device & Tachograph Info */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-surface/50 border border-border space-y-1">
              <div className="text-[10px] font-black uppercase text-text-secondary">Dispozitiv Telematic</div>
              <div className="font-black text-sm text-text-primary">TEL-{drawerTruck.plateNumber.replace(/\s+/g, '')}</div>
              <div className="text-xs text-text-secondary">Tip: OBD-II / FMS Gateway</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-surface/50 border border-border space-y-1">
              <div className="text-[10px] font-black uppercase text-text-secondary">Tahograf Digital</div>
              <div className="font-black text-sm text-text-primary">VDO DTCO 4.1b</div>
              <div className="text-xs text-emerald-600 font-bold">Smart Tachograph Gen 2</div>
            </div>
          </div>

          {/* Live Telemetry */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-3 rounded-xl bg-surface/40 border border-border">
              <div className="text-[10px] font-bold text-text-secondary uppercase">Viteză Live</div>
              <div className="text-base font-black text-text-primary mt-0.5">82 km/h</div>
            </div>
            <div className="p-3 rounded-xl bg-surface/40 border border-border">
              <div className="text-[10px] font-bold text-text-secondary uppercase">Activitate</div>
              <div className="text-base font-black text-emerald-600 mt-0.5">DRIVING</div>
            </div>
            <div className="p-3 rounded-xl bg-surface/40 border border-border">
              <div className="text-[10px] font-bold text-text-secondary uppercase">Pauză în</div>
              <div className="text-base font-black text-amber-600 mt-0.5">2h 15m</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium flex items-center justify-between">
            <span>Card Șofer: <strong className="text-slate-900">E123456789000100 (Valid)</strong></span>
            <button
              onClick={() => navigate('/telematics/simulator')}
              className="text-primary font-bold hover:underline"
            >
              Deschide în Simulator →
            </button>
          </div>
        </div>
      ),
    },
] : [];

  return (
    <div className="space-y-4 animate-fade-in max-w-[1600px] mx-auto pb-10">
      <KpiStrip items={kpis} dense />

      {loadError && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex flex-wrap items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="font-semibold flex-1">
            {loadError.status === 403
              ? t('fleet_no_permission', 'You do not have permission to edit this truck.')
              : t('fleet_load_error', 'Fleet & Equipment could not be loaded. Try again.')}
          </span>
          <button type="button" onClick={load} className="font-bold underline">{t('retry', 'Retry')}</button>
        </div>
      )}

      {deepLinkError && (
        <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="font-semibold">{deepLinkError}</span>
        </div>
      )}

      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="px-2.5 py-2 border-b border-border flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <div className="relative w-[200px] shrink-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-secondary" />
              <input className="input pl-8 pr-3 py-1.5 text-xs w-full" placeholder={t('search_trucks', 'Search truck, driver...')} value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <div className="w-[130px] shrink-0"><CustomSelect size="sm" title={t('status', 'Status')} value={filters.status} onChange={v => setFilters(f => ({ ...f, status: v }))} options={statusOptions.map((o, i) => i === 0 ? { ...o, label: t('status', 'Status') } : o)} /></div>
            <div className="w-[130px] shrink-0"><CustomSelect size="sm" title={t('truckType', 'Type')} value={filters.type} onChange={v => setFilters(f => ({ ...f, type: v }))} options={typeOptions.map((o, i) => i === 0 ? { ...o, label: t('truckType', 'Type') } : o)} /></div>
            <div className="w-[165px] shrink-0"><CustomSelect size="sm" title={t('truck_fuel_type', 'Fuel / energy type')} value={filters.fuel || 'all'} onChange={v => setFilters(f => ({ ...f, fuel: v }))} options={fuelOptions.map((o, i) => i === 0 ? { ...o, label: t('truck_fuel_type', 'Fuel / energy type') } : o)} /></div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-text-secondary whitespace-nowrap">{filtered.length} {t('results', 'results')}</span>
            <button type="button" onClick={() => setShowExport(true)} className="p-1 hover:opacity-85 hover:scale-110 active:scale-95 transition-transform duration-150 shrink-0 cursor-pointer flex items-center justify-center" title={t('export', 'Export')}>
              <ExcelIcon className="w-8 h-8" />
            </button>
            <button onClick={() => { setForm(initialForm); setShowForm(true); setEditId(null); setFormErrors({}); }} className="btn-primary py-1.5 px-2.5 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shadow-md shadow-primary/20">
              <Plus className="w-3.5 h-3.5" /> {t('addTruck', 'Add Truck')}
            </button>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={paginated}
          rowKey={(tr: any) => tr.id}
          minWidth="1040px"
          dense
          loading={loading}
          selectable
          selected={selected}
          onSelectionChange={setSelected}
          onRowClick={(tr: any) => setDrawerTruckId(tr.id)}
          footer={<>{footerCells}</>}
          highlightRow={(tr: any) => maintOverdue(tr) ? 'bg-red-50/40 dark:bg-red-950/20' : ''}
          emptyState={
            <div className="p-16 text-center">
              <TruckIcon className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-40" />
              <h3 className="text-lg font-bold text-text-primary mb-1">{t('noData', 'No data')}</h3>
              <p className="text-text-secondary">{t('noResult', 'No trucks found. Add a new one.')}</p>
            </div>
          }
        />
      </div>

      {filtered.length > itemsPerPage && (
        <Pagination currentPage={currentPage} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
      )}

      <InactiveSection count={inactiveList.length}>
        <DataTable
          columns={columns}
          data={inactiveList}
          rowKey={(tr: any) => tr.id}
          minWidth="1040px"
          dense
          onRowClick={(tr: any) => setDrawerTruckId(tr.id)}
        />
      </InactiveSection>

      <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
        <button onClick={() => setBulkStatus('maintenance')} className="px-3 py-1 rounded-lg bg-amber-500/90 hover:bg-amber-500 text-white text-xs font-bold transition-colors"><Wrench className="w-3.5 h-3.5 inline mr-1" />{t('bulk_set_maintenance', 'Service')}</button>
        <button onClick={() => setBulkStatus('active')} className="px-3 py-1 rounded-lg bg-green-500/90 hover:bg-green-500 text-white text-xs font-bold transition-colors"><CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />{t('bulk_set_active', 'Active')}</button>
        <button onClick={() => setConfirmBulkDelete(true)} className="px-3 py-1 rounded-lg bg-red-500/90 hover:bg-red-500 text-white text-xs font-bold transition-colors"><Trash2 className="w-3.5 h-3.5 inline mr-1" />{t('delete', 'Delete')}</button>
      </BulkBar>

      <ConfirmModal
        isOpen={confirmBulkDelete}
        title={t('bulk_delete_confirm_title', 'Confirm bulk delete')}
        message={t('bulk_delete_confirm_message', 'Are you sure you want to delete {{count}} selected items? This action cannot be undone.', { count: selected.size })}
        onConfirm={() => { setConfirmBulkDelete(false); bulkDelete(); }}
        onCancel={() => setConfirmBulkDelete(false)}
        type="danger"
      />

      <DetailDrawer
        open={!!drawerTruck}
        onClose={() => { setDrawerTruckId(null); setDrawerTab('overview'); }}
        title={drawerTruck?.plateNumber || ''}
        subtitle={drawerTruck ? `${drawerTruck.brand} ${drawerTruck.model}` : ''}
        tabs={tabs}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        footer={
          drawerTruck ? (
            <div className="flex items-center gap-2 justify-end w-full">
              <PdfLangPicker onPick={async (lang) => {
                const company = useSettingsStore.getState().company;
                try {
                  const { blob, filename } = await generateTruckPdf(drawerTruck, company, { autoSave: false, lang });
                  await archiveAndDownloadPdf({
                    pdfBlob: blob,
                    defaultFilename: filename,
                    sourceType: 'truck',
                    sourceId: drawerTruck.id,
                    sourceReference: drawerTruck.plateNumber || String(drawerTruck.id),
                  });
                } catch {
                  toast.error(t('error_pdf', 'Failed to generate PDF'));
                }
              }}>
                <button
                  className="btn-secondary flex items-center gap-1.5 text-sm"
                  title={t('download_truck_pdf', { plate: drawerTruck.plateNumber, defaultValue: 'Download truck profile PDF: {{plate}}' })}
                  aria-label={t('download_truck_pdf', { plate: drawerTruck.plateNumber, defaultValue: 'Download truck profile PDF: {{plate}}' })}
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />{t('pdf', 'PDF')}
                </button>
              </PdfLangPicker>
              <button
                onClick={() => {
                  const tr = drawerTruck;
                  setDrawerTruckId(null);
                  openEdit(tr);
                }}
                className="btn-secondary text-sm flex items-center gap-1.5"
              >
                <Pencil className="w-4 h-4" />{t('edit', 'Edit')}
              </button>
              <button
                onClick={() => {
                  const id = drawerTruck.id;
                  setDrawerTruckId(null);
                  setDeleteId(id);
                }}
                className="btn-secondary text-sm flex items-center gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />{t('delete', 'Delete')}
              </button>
            </div>
          ) : null
        }
      />

      <DetailDrawer
        open={showForm}
        onClose={() => { leaveEditor(); }}
        title={
          <span className="flex items-center gap-2">
            <TruckIcon className="w-5 h-5 text-primary" />
            {editId ? t('editTruck', 'Edit Truck') : t('addTruck', 'Add Truck')}
          </span>
        }
        footer={
          <div className="flex gap-3 justify-end w-full">
            <button
              type="button"
              onClick={() => { leaveEditor(); }}
              className="btn-secondary !px-4 !py-1.5 text-sm font-bold"
            >
              {t('cancel', 'Cancel')}
            </button>
            <button type="button" onClick={handleSubmit} className="btn-primary !px-4 !py-1.5 text-sm font-bold shadow-md shadow-primary/20">{t('save', 'Save')}</button>
          </div>
        }
      >
        <form onSubmit={handleSubmit} className="p-2">
          <CollabHint collab={collab} onReload={reloadRecord} className="mb-3" />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-5">
            <div className="xl:col-span-4 pb-2 mb-2 border-b border-border/50">
              <h4 className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Info className="w-4 h-4"/>{t('section_identification_registration', '1. Identification & Registration')}</h4>
            </div>
            <div>
              <label className="label font-semibold">{t('plateNumber', 'License Plate')} <span className="text-red-500">*</span></label>
              <input type="text" className="input uppercase" value={form.plateNumber} onChange={e => setForm({...form, plateNumber: e.target.value.toUpperCase()})} required autoFocus />
            </div>
            <div><label className="label font-semibold">{t('brand', 'Brand')} <span className="text-red-500">*</span></label><input type="text" className="input" value={form.brand} onChange={e => setForm({...form, brand: e.target.value})} required /></div>
            <div><label className="label font-semibold">{t('model', 'Model')} <span className="text-red-500">*</span></label><input type="text" className="input" value={form.model} onChange={e => setForm({...form, model: e.target.value})} required /></div>
            <div><label className="label font-semibold">{t('year', 'Year')}</label><input type="number" className="input" value={form.year} onChange={e => setForm({...form, year: e.target.value})} /></div>
            <div className="xl:col-span-2">
              <label className="label font-semibold">{t('vin', 'VIN')}</label>
              <input type="text" className="input uppercase font-mono tracking-wider" maxLength={17} value={form.vin || ''} onChange={e => setForm({...form, vin: e.target.value.toUpperCase()})} placeholder={t('vin', 'VIN')} />
              <p className="mt-1 text-[11px] text-text-muted">{t('vin_hint', '17-character Vehicle Identification Number. Optional for legacy records.')}</p>
            </div>
            <div>
              <label className="label font-semibold">{t('registration_country', 'Registration country')}</label>
              <CustomSelect value={form.registrationCountry || ''} onChange={v => setForm({...form, registrationCountry: v})} options={registrationCountryOptions} placeholder={t('registration_country_placeholder', 'Select country')} />
            </div>
            <div className={`transition-all ${highlightParam === 'status' ? 'p-3 rounded-2xl bg-orange-500/10 border-2 border-orange-500 ring-4 ring-orange-500/30 animate-pulse shadow-lg shadow-orange-500/20' : ''}`}>
              <div className="flex items-center justify-between mb-1">
                <label className="label font-semibold mb-0">{t('status', 'Status')}</label>
                {highlightParam === 'status' && (
                  <span className="text-[10px] font-black uppercase text-orange-600 bg-orange-500/20 px-2 py-0.5 rounded-full animate-bounce">
                    ⚠️ Conflict Target
                  </span>
                )}
              </div>
              <CustomSelect value={form.status || 'active'} onChange={v => setForm({...form, status: v})} options={TRUCK_STATUSES.map(st => ({ value: st.value, label: t(st.label as string, st.value) as string }))} />
            </div>

            <div className="xl:col-span-4 pb-2 mb-2 mt-4 border-b border-border/50">
              <h4 className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Users className="w-4 h-4"/>{t('section_driver_equipment', '2. Driver & Equipment Allocation')}</h4>
            </div>
            <div className="xl:col-span-2">
              <label className="label font-semibold">{t('driver', 'Driver')}</label>
              <CustomSelect value={form.driverId} onChange={val => setForm({ ...form, driverId: val })} options={[{ value: '', label: t('no_driver', 'No driver') }, ...drivers.map(dr => ({ value: dr.id, label: driverName(dr) }))]} />
            </div>
            <div className="xl:col-span-2">
              <label className="label font-semibold">{t('trailer', 'Trailer')}</label>
              <CustomSelect value={form.trailerId} onChange={val => setForm({ ...form, trailerId: val })} options={trailerOptions} />
            </div>
            <p className="xl:col-span-4 text-[11px] text-text-muted">{t('permanent_assignment_hint', 'Permanent vehicle allocation. Temporary trip assignments are managed separately in Planning.')}</p>

            <div className="xl:col-span-4 pb-2 mb-2 mt-4 border-b border-border/50">
              <h4 className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Settings2 className="w-4 h-4"/>{t('section_technical_specs', '3. Technical Specifications')}</h4>
            </div>
            <div>
              <label className="label font-semibold">{t('truckType', 'Truck Type')}</label>
              <CustomSelect value={form.truckType} onChange={v => setForm({...form, truckType: v})} options={TRUCK_TYPES.map(tOption => ({ value: tOption.value, label: t(tOption.label) || tOption.default }))} />
            </div>
            <div>
              <label className="label font-semibold">{t('euronorm', 'Emission Standard / Euronorm')}</label>
              <CustomSelect value={form.euronorm} onChange={v => setForm({...form, euronorm: v})} options={EURONORMS.map(en => ({ value: en, label: en }))} />
            </div>
            <div>
              <label className="label font-semibold">{t('features', 'Features / Equipment')}</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {FEATURES.map(feat => {
                  const active = form.features?.includes(feat.id);
                  return (
                    <button type="button" key={feat.id} onClick={() => toggleFeature(feat.id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1.5 ${active ? 'bg-primary/10 border-primary/40 text-primary' : 'bg-surface border-border text-text-secondary hover:border-text-muted'}`}>
                      <feat.icon className="w-3.5 h-3.5" />
                      {t(feat.label) || feat.default}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="xl:col-span-4 pb-2 mb-2 mt-4 border-b border-border/50">
              <h4 ref={dimensionsHeadingRef} className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Boxes className="w-4 h-4"/>{t('section_load_capacity', '4. Load Capacity & Dimensions')}</h4>
            </div>
            {editId && missingDimensionFields.length > 0 && (
              <div className="xl:col-span-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-amber-900 dark:text-amber-200" role="status">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold">{t('truck_dimensions_missing_title', 'HGV restriction data incomplete')}</p>
                    <p className="text-[11px] leading-relaxed">{t('truck_dimensions_missing_hint', 'Height, width, length and axle count are used for bridge, tunnel and width-restricted HGV routing. Enter the real values; no defaults are assumed.')}</p>
                    <p className="text-[11px] font-semibold">
                      {t('truck_dimensions_missing_fields', 'Missing: {{fields}}', {
                        fields: missingDimensionFields.map(key => t(key, key)).join(', '),
                      })}
                    </p>
                  </div>
                </div>
              </div>
            )}
            <div>
              <label className="label font-semibold flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t('maxWeightKg', 'Max Gross Weight (kg)')}</label>
              <input type="number" min="0" className="input" value={form.maxWeightKg} onChange={e => setForm({...form, maxWeightKg: e.target.value})} />
              <p className="mt-1 text-[11px] text-text-muted">{t('max_gross_weight_hint', 'Maximum permissible gross vehicle weight, not payload.')}</p>
            </div>
            <div>
              <label className="label font-semibold flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t('payloadCapacity', 'Payload Capacity (kg)')}</label>
              <input type="number" min="0" className="input" value={form.payloadCapacity} onChange={e => setForm({...form, payloadCapacity: e.target.value})} />
              <p className="mt-1 text-[11px] text-text-muted">{t('payload_capacity_hint', 'Maximum cargo mass the vehicle may carry.')}</p>
            </div>
            <div><label className="label font-semibold flex items-center gap-1"><PalletIcon className="w-3.5 h-3.5" />{t('maxPallets', 'Max Pallets')}</label><input type="number" min="0" className="input" value={form.maxPallets} onChange={e => setForm({...form, maxPallets: e.target.value})} /></div>
            <div><label className="label font-semibold">{t('maxLdm', 'Max Loading Metres (LDM)')}</label><input type="number" step="0.1" min="0" className="input" value={form.maxLdm} onChange={e => setForm({...form, maxLdm: e.target.value})} /></div>
            <div><label className="label font-semibold">{t('maxVolumeCbm', 'Max Volume (m³)')}</label><input type="number" step="0.1" min="0" className="input" value={form.maxVolumeCbm} onChange={e => setForm({...form, maxVolumeCbm: e.target.value})} /></div>
            <div>
              <label className="label font-semibold flex items-center gap-1">
                {t('heightCm', 'Height (cm)')}
                {dimensionAttention && isMissingTruckDimension(form.heightCm) && <span className="text-amber-600" aria-hidden="true">*</span>}
              </label>
              <input
                id={truckDimensionInputId('heightCm')}
                ref={heightInputRef}
                type="number"
                step="0.1"
                min={100}
                max={500}
                className={dimensionInputClass('heightCm')}
                value={form.heightCm}
                onChange={e => updateDimension('heightCm', e.target.value)}
                aria-invalid={!!formErrors.heightCm}
                aria-describedby={formErrors.heightCm ? `${truckDimensionInputId('heightCm')}-error` : undefined}
              />
              {formErrors.heightCm && (
                <p id={`${truckDimensionInputId('heightCm')}-error`} role="alert" className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {t('truck_dimension_invalid', '{{field}} must be between {{min}} and {{max}}.', { field: t('heightCm', 'Height (cm)'), min: formErrors.heightCm.min, max: formErrors.heightCm.max })}
                </p>
              )}
            </div>
            <div>
              <label className="label font-semibold flex items-center gap-1">
                {t('widthCm', 'Width (cm)')}
                {dimensionAttention && isMissingTruckDimension(form.widthCm) && <span className="text-amber-600" aria-hidden="true">*</span>}
              </label>
              <input
                id={truckDimensionInputId('widthCm')}
                type="number"
                step="0.1"
                min={100}
                max={400}
                className={dimensionInputClass('widthCm')}
                value={form.widthCm}
                onChange={e => updateDimension('widthCm', e.target.value)}
                aria-invalid={!!formErrors.widthCm}
                aria-describedby={formErrors.widthCm ? `${truckDimensionInputId('widthCm')}-error` : undefined}
              />
              {formErrors.widthCm && (
                <p id={`${truckDimensionInputId('widthCm')}-error`} role="alert" className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {t('truck_dimension_invalid', '{{field}} must be between {{min}} and {{max}}.', { field: t('widthCm', 'Width (cm)'), min: formErrors.widthCm.min, max: formErrors.widthCm.max })}
                </p>
              )}
            </div>
            <div>
              <label className="label font-semibold flex items-center gap-1">
                {t('lengthCm', 'Length (cm)')}
                {dimensionAttention && isMissingTruckDimension(form.lengthCm) && <span className="text-amber-600" aria-hidden="true">*</span>}
              </label>
              <input
                id={truckDimensionInputId('lengthCm')}
                type="number"
                step="0.1"
                min={300}
                max={3000}
                className={dimensionInputClass('lengthCm')}
                value={form.lengthCm}
                onChange={e => updateDimension('lengthCm', e.target.value)}
                aria-invalid={!!formErrors.lengthCm}
                aria-describedby={formErrors.lengthCm ? `${truckDimensionInputId('lengthCm')}-error` : undefined}
              />
              {formErrors.lengthCm && (
                <p id={`${truckDimensionInputId('lengthCm')}-error`} role="alert" className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {t('truck_dimension_invalid', '{{field}} must be between {{min}} and {{max}}.', { field: t('lengthCm', 'Length (cm)'), min: formErrors.lengthCm.min, max: formErrors.lengthCm.max })}
                </p>
              )}
            </div>
            <div>
              <label className="label font-semibold flex items-center gap-1">
                {t('axleCount', 'Axles')}
                {dimensionAttention && isMissingTruckDimension(form.axleCount) && <span className="text-amber-600" aria-hidden="true">*</span>}
              </label>
              <input
                id={truckDimensionInputId('axleCount')}
                type="number"
                step="1"
                min={1}
                max={12}
                className={dimensionInputClass('axleCount')}
                value={form.axleCount}
                onChange={e => updateDimension('axleCount', e.target.value)}
                aria-invalid={!!formErrors.axleCount}
                aria-describedby={formErrors.axleCount ? `${truckDimensionInputId('axleCount')}-error` : undefined}
              />
              {formErrors.axleCount && (
                <p id={`${truckDimensionInputId('axleCount')}-error`} role="alert" className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {t('truck_dimension_invalid', '{{field}} must be between {{min}} and {{max}}.', { field: t('axleCount', 'Axles'), min: formErrors.axleCount.min, max: formErrors.axleCount.max })}
                </p>
              )}
            </div>

            <div className="xl:col-span-4 pb-2 mb-2 mt-4 border-b border-border/50">
              <h4 className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Fuel className="w-4 h-4"/>{t('section_fuel_energy', '5. Fuel & Energy')}</h4>
            </div>
            <div className="xl:col-span-2">
              <label className="label font-semibold">{t('truck_fuel_type', 'Fuel / energy type')} {!editId || form.fuelType ? <span className="text-red-500">*</span> : null}</label>
              <CustomSelect value={form.fuelType} onChange={v => setForm({...form, fuelType: v})} options={formFuelTypeOptions} placeholder={t('truck_fuel_type_placeholder', 'Select fuel / energy type')} />
              {editId && !form.fuelType && (
                <p className="mt-1 text-[11px] font-semibold text-amber-600">{t('truck_fuel_legacy_warning', 'This legacy truck has no fuel type. Select one to enable consumption, cost and emissions calculations.')}</p>
              )}
            </div>
            <div>
              <label className="label font-semibold">{t('average_consumption', 'Average consumption')}</label>
              <input type="number" step="0.1" min="0" className="input" value={form.fuelConsumption} onChange={e => setForm({...form, fuelConsumption: e.target.value})} disabled={!formFuelProfile} />
            </div>
            <div>
              <label className="label font-semibold">{t('consumption_unit', 'Consumption unit')}</label>
              <input type="text" className="input bg-surface/50" value={formFuelProfile?.unit || '—'} readOnly aria-readonly="true" />
            </div>
            <div>
              <label className="label font-semibold">{t('truck_energy_price', 'Energy price')}</label>
              <input type="number" step="0.001" min="0" className="input" value={form.fuelPricePerLiter} onChange={e => setForm({...form, fuelPricePerLiter: e.target.value})} disabled={!formFuelProfile} />
            </div>
            <div>
              <label className="label font-semibold">{t('energy_price_unit', 'Energy price unit')}</label>
              <input type="text" className="input bg-surface/50" value={formFuelProfile ? `€/${formFuelProfile.unit?.split('/')[0] || ''}` : '—'} readOnly aria-readonly="true" />
            </div>
            <p className="xl:col-span-4 text-[11px] text-text-muted">{t('fuel_energy_section_hint', 'Consumption and price are stored in the unit of the selected energy type; values are never converted between fuel types.')}</p>
            {!formFuelProfile && <p className="xl:col-span-4 text-[11px] text-text-muted">{t('truck_fuel_select_for_consumption', 'Select a fuel type to set its consumption unit.')}</p>}

            <div className="xl:col-span-4 pb-2 mb-2 mt-4 border-b border-border/50">
              <h4 className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Coins className="w-4 h-4"/>{t('section_costs_maintenance', '6. Costs & Maintenance')}</h4>
            </div>
            <div><label className="label font-semibold">{t('costPerKm', 'Average cost / km')} (€)</label><input type="number" step="0.01" min="0" className="input" value={form.costPerKm} onChange={e => setForm({...form, costPerKm: e.target.value})} /></div>
            <div><label className="label font-semibold">{t('maintenanceCostPerKm', 'Maintenance €/km')}</label><input type="number" step="0.001" min="0" className="input" value={form.maintenanceCostPerKm} onChange={e => setForm({...form, maintenanceCostPerKm: e.target.value})} /></div>
            <div><label className="label font-semibold">{t('fixedCostPerDay', 'Fixed cost / day (€)')}</label><input type="number" step="0.01" min="0" className="input" value={form.fixedCostPerDay} onChange={e => setForm({...form, fixedCostPerDay: e.target.value})} /></div>
            <div><label className="label font-semibold">{t('totalMileage', 'Total Mileage (km)')}</label><input type="number" min="0" className="input" value={form.totalMileage} onChange={e => setForm({...form, totalMileage: e.target.value})} /></div>
            <div><label className="label font-semibold">{t('nextMaintenanceMileage', 'Next Maintenance (km)')}</label><input type="number" min="0" className="input" value={form.nextMaintenanceMileage} onChange={e => setForm({...form, nextMaintenanceMileage: e.target.value})} /></div>

            <div className="xl:col-span-4 pb-2 mb-2 mt-4 border-b border-border/50">
              <h4 className="text-sm font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5"><Coins className="w-4 h-4"/>{t('section_vehicle_cost_profile', '6b. Ownership & variable cost profile')}</h4>
              <p className="mt-1 text-[11px] text-text-muted">{t('vehicle_cost_profile_hint', 'Used by the central cost engine. Leasing and depreciation are never added together: a financed vehicle counts its lease, an owned one counts depreciation.')}</p>
            </div>
            {COST_PROFILE_FIELDS.map(f => (
              <div key={f.key}>
                <label className="label font-semibold">{t(f.label, f.fallback)}</label>
                <input
                  type={f.type === 'date' ? 'date' : 'number'}
                  step={f.type === 'date' ? undefined : f.step}
                  min={f.type === 'date' ? undefined : 0}
                  className="input"
                  value={(form as any)[f.key] ?? ''}
                  onChange={e => setForm({ ...form, [f.key]: e.target.value })}
                />
              </div>
            ))}
          </div>
        </form>
      </DetailDrawer>

      <ConfirmModal isOpen={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={executeDelete} type="danger" />
      <ExportModal isOpen={showExport} onClose={() => setShowExport(false)} data={filtered} filename="Trucks_HapCargo" title="Trucks" sheetName="Trucks" getDateField={tr => tr.createdAt} headers={[
        { key: 'plateNumber', label: 'Plate Number', transform: (v: any) => v || '' },
        { key: 'brand', label: 'Brand', transform: (v: any) => v || '' },
        { key: 'model', label: 'Model', transform: (v: any) => v || '' },
        { key: 'vin', label: t('vin', 'VIN'), transform: (v: any) => v || '' },
        { key: 'registrationCountry', label: t('registration_country', 'Registration country'), transform: (v: any) => countryLabel(v) },
        { key: 'truckType', label: 'Type', transform: (_v: any, tr: any) => truckTypeLabel(tr, t) },
        { key: 'euronorm', label: 'Euronorm', transform: (v: any) => v || '' },
        { key: 'fuelType', label: t('truck_fuel_type', 'Fuel / energy type'), transform: (_v: any, tr: any) => tr.fuelType ? fuelTypeLabel(tr.fuelType, t) : t('truck_fuel_not_configured', 'Fuel type not configured') },
        { key: 'fuelConsumption', label: t('truck_fuel_consumption', 'Consumption'), transform: (v: any, tr: any) => v ? `${v} ${getTruckFuelProfile(tr.fuelType)?.unit || t('truck_fuel_unit_unknown', 'unit not configured')}` : '' },
        { key: 'fuelPricePerLiter', label: t('truck_energy_price', 'Energy price'), transform: (v: any, tr: any) => v ? `${v} ${getTruckFuelProfile(tr.fuelType)?.priceUnit || ''}`.trim() : '' },
        { key: 'driver', label: 'Driver', transform: (_v: any, tr: any) => driverName(tr.driver) },
        { key: 'status', label: 'Status', transform: (v: any) => v || '' },
        { key: 'payload', label: 'Payload (kg)', transform: (_v: any, tr: any) => tr.payloadCapacity || tr.maxWeightKg },
        { key: 'maxPallets', label: 'Max Pallets', transform: (v: any) => v || '' },
        { key: 'costPerKm', label: 'Cost per km', transform: (v: any) => v || '' },
      ]} />
    </div>
  );
}
