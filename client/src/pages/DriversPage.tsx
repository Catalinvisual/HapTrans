import { useSaveConfirm } from "../components/SaveConfirmProvider";
import { useEffect, useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2, Search, User, Phone, FileText, Calendar, Key, Mail, Truck as TruckIcon, Coins, AlertCircle, BadgeCheck, CalendarDays, Save, Clock, Eye, Activity, Power, PowerOff } from 'lucide-react';
import DateField from '../components/dashboard/DateField';
import api from '../lib/api';
import CollabHint from '../components/collab/CollabHint';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';
import ConfirmModal from '../components/ConfirmModal';
import toast from 'react-hot-toast';
import { formatDate } from '../lib/dateUtils';
import { matchesSearch } from '../lib/search';
import { fmtMoney } from '../lib/format';
import CustomSelect from '../components/CustomSelect';
import type { SelectOption } from '../components/CustomSelect';
import ActivityTimeline from '../components/ActivityTimeline';
import { generateDriverPdf } from '../lib/pdfGenerator';
import { PdfLangPicker } from '../components/ui/PdfLangMenu';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { useSettingsStore } from '../store/settingsStore';
import { useFormStore } from '../store/formStore';
import Pagination from '../components/Pagination';
import { useShortcuts } from '../hooks/useShortcuts';
import { useTableShortcuts } from '../hooks/useTableShortcuts';
import DataTable from '../components/ui/DataTable';
import type { Column } from '../components/ui/DataTable';
import KpiStrip from '../components/ui/KpiStrip';
import DetailDrawer from '../components/ui/DetailDrawer';
import type { TabDef } from '../components/ui/DetailDrawer';
import BulkBar from '../components/ui/BulkBar';
import ExportModal from '../components/ExportModal';
import ExcelIcon from '../components/icons/ExcelIcon';
import { formatDateExcel } from '../lib/exportExcel';
import { humanName } from '../lib/driverName';
import InactiveSection from '../components/ui/InactiveSection';
import StatusBadge from '../components/ui/StatusBadge';

const STATUS_COLORS: Record<string, string> = {
  available: 'text-green-600',
  in_trip: 'text-indigo-600',
  off: 'text-gray-500',
  sick: 'text-red-600',
  vacation: 'text-amber-600'
};
const STATUS_OPTIONS: SelectOption[] = [
  { value: 'available', label: 'available' },
  { value: 'in_trip', label: 'inTrip' },
  { value: 'off', label: 'unavailable' },
  { value: 'sick', label: 'sick' },
  { value: 'vacation', label: 'vacation' },
];
const STATUS_BULLET: Record<string, string> = {
  available: 'bg-green-500',
  in_trip: 'bg-indigo-500',
  off: 'bg-gray-400',
  sick: 'bg-red-500',
  vacation: 'bg-amber-500'
};

export default function DriversPage() {
  const confirmSave = useSaveConfirm();
  const formStore = useFormStore();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || 'en').slice(0, 2);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(formStore.driversShowForm);
  const [editId, setEditId] = useState<string | null>(formStore.driversEditId);
  // Co-editing: who else has this driver open, and whether our copy is stale.
  const collab = useRecordCollaboration('Driver', editId);
  const [trucks, setTrucks] = useState<any[]>([]);
  const [selectedRowIndex, setSelectedRowIndex] = useState(-1);
  const [filters, setFilters] = useState<any>({ status: 'all' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerDriverId, setDrawerDriverId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState('overview');
  const [showExport, setShowExport] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

  const [form, setForm] = useState(formStore.driversForm || {
    name: '',
    email: '',
    password: '',
    phone: '',
    licenseNumber: '',
    dailyRate: '',
    grossSalary: '',
    licenseExpiry: '',
    medicalExpiry: '',
    tachoCardExpiry: '',
    status: 'available',
    isActive: true,
    truckId: ''
  });
  useEffect(() => {
    formStore.setFormState('drivers', { showForm, editId, form });
  }, [showForm, editId, form]);

  const loadDrivers = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get('/drivers');
      setDrivers(r.data);
    } catch (err) {
      toast.error(t("toast_eroareLaNcR"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadTrucks = useCallback(async () => {
    try {
      const r = await api.get('/trucks');
      setTrucks(r.data);
    } catch (err) {}
  }, []);
  useEffect(() => {
    loadDrivers();
    loadTrucks();
  }, [loadDrivers, loadTrucks]);

  const isExpiringSoon = (date: string) => date && new Date(date) < new Date(Date.now() + 30 * 86400000);
  const isExpired = (date: string) => date && new Date(date) < new Date();
  const docState = (date: string) => isExpired(date) ? 'expired' : isExpiringSoon(date) ? 'soon' : 'ok';

  const generatePassword = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+';
    let pass = '';
    for (let i = 0; i < 12; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setForm({ ...form, password: pass });
    toast.success(t('passwordGenerated'));
  };
  const isPastDate = (val: string) => {
    if (editId || !val) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selected = new Date(val);
    selected.setHours(0, 0, 0, 0);
    return selected < today;
  };
  const getErrorMessage = () => {
    const lg = i18n?.language || 'en';
    if (lg === 'ro') return 'Data nu poate fi în trecut.';
    if (lg === 'nl') return 'Datum mag niet in het verleden liggen.';
    if (lg === 'de') return 'Datum darf nicht in der Vergangenheit liegen.';
    if (lg === 'fr') return 'La date ne peut pas être dans le passé.';
    if (lg === 'es') return 'La fecha no puede estar en el pasado.';
    if (lg === 'pl') return 'Data nie może być w przeszłości.';
    return 'Date cannot be in the past.';
  };
  const handleSubmit = async (e?: any) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!await confirmSave()) return;
    if (isPastDate(form.licenseExpiry) || isPastDate(form.medicalExpiry) || isPastDate(form.tachoCardExpiry)) {
      toast.error(getErrorMessage());
      return;
    }
    try {
      if (editId) {
        await collab.save('patch', `/drivers/${editId}`, form);
        toast.success(t("toast_OferActualiza"));
      } else {
        if (!form.email || !form.password) {
          toast.error(t("toast_emailulIParo"));
          return;
        }
        await api.post('/drivers', form);
        toast.success(t("toast_OferCreatCu"));
      }
      setShowForm(false);
      setEditId(null);
      setForm({
        name: '', email: '', password: '', phone: '',
        licenseNumber: '', dailyRate: '', grossSalary: '',
        licenseExpiry: '', medicalExpiry: '', tachoCardExpiry: '',
        status: 'available', isActive: true, truckId: ''
      });
      loadDrivers();
    } catch (err: any) {
      // A colleague saved this driver first: the line under the title explains
      // it and offers a reload; no second toast on top of it.
      if (collab.captureConflict(err)) return;
      const msg = err.response?.data?.message || 'Eroare la salvare.';
      toast.error(msg);
    }
  };
  const handleEdit = (d: any) => {
    setForm({
      name: d.user?.name || '',
      email: d.user?.email || '',
      password: '',
      phone: d.phone || '',
      licenseNumber: d.licenseNumber || '',
      dailyRate: d.dailyRate || d.user?.dailyRate || '',
      grossSalary: d.grossSalary || d.user?.grossSalary || '',
      licenseExpiry: d.licenseExpiry ? d.licenseExpiry.slice(0, 10) : '',
      medicalExpiry: d.medicalExpiry ? d.medicalExpiry.slice(0, 10) : '',
      tachoCardExpiry: d.tachoCardExpiry ? d.tachoCardExpiry.slice(0, 10) : '',
      status: d.status || 'available',
      isActive: d.isActive !== false,
      truckId: d.trucks?.[0]?.id || ''
    });
    setEditId(d.id);
    setShowForm(true);
  };
  // Reloads the current driver into the open form, so a refused save ends in
  // the colleague's version instead of a dead end.
  const reloadEditingDriver = async () => {
    try {
      const { data } = await api.get('/drivers');
      setDrivers(data);
      const fresh = (data || []).find((d: any) => d.id === editId);
      if (fresh) handleEdit(fresh);
    } catch {
      // Keep the form as it is when the reload fails.
    }
  };
  const handleDelete = (id: string) => setDeleteId(id);
  const executeDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete(`/drivers/${deleteId}`);
      toast.success(t('success') || 'Șoferul a fost șters!');
      loadDrivers();
    } catch (err) {
      toast.error(t('error') || 'Eroare la ștergerea șoferului.');
    } finally {
      setDeleteId(null);
    }
  };

  const isDriverActive = (d: any) => d.isActive !== false;
  const toggleDriverActive = async (d: any, e?: any) => {
    if (e?.stopPropagation) e.stopPropagation();
    const next = !isDriverActive(d);
    try {
      await api.patch(`/drivers/${d.id}`, { isActive: next });
      toast.success(t(next ? 'inactive_reactivated_toast' : 'inactive_deactivated_toast', next ? 'Reactivated' : 'Moved to inactive'));
      loadDrivers();
    } catch {
      toast.error(t('error'));
    }
  };

  const setDriverStatus = async (d: any, val: string) => {
    try {
      await api.patch(`/drivers/${d.id}`, { status: val });
      toast.success(t('statusUpdated'));
      loadDrivers();
    } catch {
      toast.error(t('error'));
    }
  };

  const filtered = useMemo(() => drivers.filter(d => {
    if (!isDriverActive(d)) return false;
    if (filters.status === 'off') {
      if (!['off', 'sick', 'vacation'].includes(d.status)) return false;
    } else if (filters.status !== 'all' && d.status !== filters.status) return false;
    return matchesSearch(search, d.user?.name, d.user?.email, d.licenseNumber, d.phone, d.status);
  }).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()), [drivers, search, filters]);

  const inactiveDrivers = useMemo(() => drivers
    .filter(d => !isDriverActive(d))
    .filter(d => matchesSearch(search, d.user?.name, d.user?.email, d.licenseNumber, d.phone, d.status))
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()), [drivers, search]);

  const currentTableItems = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useShortcuts({
    'shift+n': () => {
      if (!showForm) {
        setForm({
          name: '', email: '', password: '', phone: '', licenseNumber: '',
          licenseExpiry: '', medicalExpiry: '', tachoCardExpiry: '',
          status: 'available', isActive: true, truckId: ''
        });
        setEditId(null);
        setShowForm(true);
      }
    },
    'ctrl+s': e => { if (showForm) handleSubmit(e); },
    'escape': () => { if (showForm) setShowForm(false); }
  });
  useTableShortcuts({
    items: currentTableItems,
    selectedIndex: selectedRowIndex,
    setSelectedIndex: setSelectedRowIndex,
    onOpen: d => setDrawerDriverId(d.id),
    onDelete: d => handleDelete(d.id),
    isActive: !showForm
  });

  const statusOptions = useMemo<SelectOption[]>(() => [
    { value: 'all', label: t('all_statuses', 'All statuses') },
    ...STATUS_OPTIONS.map(s => ({ value: s.value, label: t(s.label as string, s.value.replace(/_/g, ' ')) })),
  ], [t]);

  const availCount = drivers.filter(d => d.status === 'available').length;
  const inTripCount = drivers.filter(d => d.status === 'in_trip').length;
  const offCount = drivers.filter(d => isDriverActive(d) && ['off', 'sick', 'vacation'].includes(d.status)).length;
  const inactiveCount = drivers.filter(d => !isDriverActive(d)).length;
  const docDates = (d: any) => [d.licenseExpiry, d.medicalExpiry, d.tachoCardExpiry].filter(Boolean);
  const expiredCount = drivers.filter(d => docDates(d).some(dt => isExpired(dt))).length;
  const soonCount = drivers.filter(d => docDates(d).some(dt => !isExpired(dt) && isExpiringSoon(dt))).length;

  const kpis = [
    { key: 'total', label: t('kpi_drivers_total', 'Total drivers'), value: drivers.length, icon: User, active: filters.status === 'all' && !search, onClick: () => setFilters({ status: 'all' }) },
    { key: 'available', label: t('kpi_drivers_available', 'Available'), value: availCount, color: '#22c55e', icon: BadgeCheck, active: filters.status === 'available', onClick: () => setFilters({ status: 'available' }) },
    { key: 'in_trip', label: t('kpi_drivers_in_trip', 'In trip'), value: inTripCount, color: '#6366f1', icon: CalendarDays, active: filters.status === 'in_trip', onClick: () => setFilters({ status: 'in_trip' }) },
    { key: 'off', label: t('kpi_drivers_off', 'Off / leave'), value: offCount, color: '#f59e0b', icon: TruckIcon, active: ['off', 'sick', 'vacation'].includes(filters.status), onClick: () => setFilters(f => ({ ...f, status: 'off' })) },
    { key: 'expired', label: t('kpi_drivers_expiring', 'Docs expired'), value: expiredCount, color: expiredCount > 0 ? '#ef4444' : '#22c55e', icon: AlertCircle },
    { key: 'soon', label: t('kpi_drivers_expiring_soon', 'Expiring in 30d'), value: soonCount, color: soonCount > 0 ? '#f59e0b' : '#22c55e', icon: Calendar },
    { key: 'inactive', label: t('inactive_section_title', 'Inactive'), value: inactiveCount, color: '#94a3b8', icon: PowerOff },
  ];

  const setBulkStatus = async (status: string) => {
    const ids = [...selected];
    try {
      await Promise.all(ids.map(id => api.patch(`/drivers/${id}`, { status })));
      toast.success(`${ids.length} ${t('drivers_updated', 'drivers updated')}`);
      setSelected(new Set());
      loadDrivers();
    } catch {
      toast.error(t('bulk_update_error', 'Bulk update failed'));
    }
  };
  const bulkDelete = async () => {
    const ids = [...selected];
    try {
      await Promise.all(ids.map(id => api.delete(`/drivers/${id}`)));
      toast.success(`${ids.length} ${t('drivers_updated', 'drivers deleted')}`);
      setSelected(new Set());
      loadDrivers();
    } catch {
      toast.error(t('bulk_delete_error', 'Bulk delete failed'));
    }
  };

  const driverAssignedTruck = (d: any) => d.trucks?.[0] || trucks.find(tr => tr.driver?.id === d.id);

  const docValidity = (date: string) => {
    if (!date) return null;
    const st = docState(date);
    return { text: formatDate(date), cls: st === 'expired' ? 'text-red-500' : st === 'soon' ? 'text-amber-600' : 'text-green-600' };
  };

  const columns: Column<any>[] = [
    {
      key: 'name', label: t('driver_contact', 'Șofer & Contact'), width: '240px',
      render: d => {
        const email = d.user?.email;
        return (
          <div className="leading-tight min-w-0" title={email || undefined}>
            <div className="font-bold text-[13px] text-text-primary truncate flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_BULLET[d.status] || 'bg-slate-400'}`} />
              <span className="truncate">{humanName(d.user?.name) || '—'}</span>
            </div>
            {(d.phone || d.licenseNumber) && (
              <div className="text-[11px] text-text-secondary truncate">
                {d.phone ? `📞 ${d.phone}` : ''}{d.phone && d.licenseNumber ? ' • ' : ''}{d.licenseNumber ? `${t('license_short', 'Permis')}: ${d.licenseNumber}` : ''}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'truck', label: t('truck', 'Truck'),
      render: d => {
        const tr = driverAssignedTruck(d);
        return tr ? <span className="text-xs font-semibold text-primary whitespace-nowrap">{tr.plateNumber}</span> : <span className="text-xs text-text-muted italic">{t('no_truck', 'Free')}</span>;
      },
      hideBelow: 'lg',
    },
    {
      key: 'salary', label: t('salary_package', 'Pachet Salarial'), align: 'right', width: '170px',
      render: d => {
        const gross = d.user?.grossSalary ?? d.grossSalary;
        const daily = d.user?.dailyRate ?? d.dailyRate;
        if (!gross && !daily) return <span className="text-xs text-text-muted">—</span>;
        return (
          <div className="text-right leading-tight whitespace-nowrap">
            <div className="text-[12px] font-bold text-text-primary">{gross ? `${fmtMoney(gross, 'EUR', 0)}${t('per_month', '/lună')}` : '—'}</div>
            {daily ? <div className="text-[11px] text-text-secondary">{t('dailyAllowance', 'Diurnă')}: {fmtMoney(daily, 'EUR', 0)}{t('per_day', '/zi')}</div> : null}
          </div>
        );
      },
      hideBelow: 'lg',
    },
    {
      key: 'validity', label: t('validity', 'Valabilitate Documente'), width: '240px',
      render: d => {
        const lic = docValidity(d.licenseExpiry);
        const med = docValidity(d.medicalExpiry);
        const tch = docValidity(d.tachoCardExpiry);
        if (!lic && !med && !tch) return <span className="text-xs text-text-muted">—</span>;
        return (
          <div className="leading-tight">
            {lic && <div className={`text-[11px] font-semibold whitespace-nowrap ${lic.cls}`}>💳 Permis: {lic.text}</div>}
            {(med || tch) && (
              <div className="text-[11px] text-text-secondary whitespace-nowrap">
                {med && <span className="font-semibold">🏥 Med: <span className={med.cls}>{med.text}</span></span>}
                {med && tch && <span className="mx-1">•</span>}
                {tch && <span className="font-semibold">⏱️ Tacho: <span className={tch.cls}>{tch.text}</span></span>}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'docs', label: t('documents', 'Docs'), align: 'center',
      render: d => <span className="text-xs font-semibold">{d.documents?.length || 0}</span>,
      hideBelow: 'lg',
    },
    {
      key: 'activeState', label: t('status', 'Status'), align: 'center',
      render: d => <StatusBadge status={isDriverActive(d) ? 'active' : 'inactive'} label={t(isDriverActive(d) ? 'inactive_status_active' : 'inactive_status_inactive', isDriverActive(d) ? 'Active' : 'Inactive')} />,
    },
    {
      key: 'status', label: t('status', 'Status'), align: 'center', width: '160px',
      render: d => (
        <div className="flex justify-center" onClick={e => e.stopPropagation()}>
          <CustomSelect className="w-[145px] text-xs" value={d.status || 'available'} onChange={val => setDriverStatus(d, val)} options={STATUS_OPTIONS.map(s => ({ value: s.value, label: t(s.label as string, s.value.replace(/_/g, ' ')), color: STATUS_COLORS[s.value] }))} />
        </div>
      ),
    },
    {
      key: 'actions', label: t('actions', 'Acțiuni'), align: 'right', sticky: 'right', width: '120px',
      render: d => (
        <div className="flex items-center justify-end gap-0.5" onClick={e => e.stopPropagation()}>
          <button onClick={() => setDrawerDriverId(d.id)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('details', 'Detalii')}><Eye className="w-3.5 h-3.5" /></button>
          <PdfLangPicker onPick={async (lang) => {
            const company = useSettingsStore.getState().company;
            try {
              const { blob, filename } = await generateDriverPdf(d, company, { autoSave: false, lang });
              await archiveAndDownloadPdf({
                pdfBlob: blob,
                defaultFilename: filename,
                sourceType: 'driver',
                sourceId: d.id,
                sourceReference: d.user?.name || String(d.id),
              });
            } catch {
              toast.error(t('error_pdf', 'Failed to generate PDF'));
            }
          }}><button className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('download_driver_pdf', { name: d.user?.name || 'Driver', defaultValue: 'Download driver profile PDF: {{name}}' })}><FileText className="w-3.5 h-3.5" /></button></PdfLangPicker>
          <button onClick={() => handleEdit(d)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('edit', 'Edit')}><Pencil className="w-3.5 h-3.5" /></button>
          <button onClick={(e) => toggleDriverActive(d, e)} className={`p-1 rounded-lg hover:bg-surface transition-colors ${isDriverActive(d) ? 'text-text-secondary hover:text-amber-600' : 'text-emerald-600 hover:text-emerald-700'}`} title={t(isDriverActive(d) ? 'inactive_toggle_deactivate' : 'inactive_toggle_reactivate', isDriverActive(d) ? 'Move to inactive' : 'Reactivate')}><Power className="w-3.5 h-3.5" /></button>
          <button onClick={() => handleDelete(d.id)} className="p-1 text-text-secondary hover:text-error rounded-lg hover:bg-red-50 transition-colors" title={t('delete', 'Delete')}><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      ),
    },
  ];

  const drawerDriver = drawerDriverId ? drivers.find(d => d.id === drawerDriverId) : null;

  
  const [hosRows, setHosRows] = useState<any[]>([]);
  const [hosSummary, setHosSummary] = useState<any>(null);
  const [loadingHos, setLoadingHos] = useState(false);
  const [hosForm, setHosForm] = useState<any>({ id: null, date: new Date().toISOString().slice(0, 10), drivingHours: '', workHours: '', breakMinutes: '', notes: '' });

  const loadHos = async (driverId: string) => {
    setLoadingHos(true);
    try {
      const res = await api.get('/drivers/' + driverId + '/hos');
      setHosRows(res.data.rows || []);
      setHosSummary(res.data.summary);
    } catch { /* ignore */ } finally {
      setLoadingHos(false);
    }
  };
  useEffect(() => {
    if (drawerDriver?.id) loadHos(drawerDriver.id);
  }, [drawerDriver?.id]);

  const saveHosEntry = async () => {
    if (!drawerDriver?.id || !hosForm.date) return;
    try {
      await api.post('/drivers/' + drawerDriver.id + '/hos', {
        date: hosForm.date,
        drivingHours: Number(hosForm.drivingHours || 0),
        workHours: Number(hosForm.workHours || 0),
        breakMinutes: Number(hosForm.breakMinutes || 0),
        notes: hosForm.notes,
      });
      toast.success(t('hos_saved', 'HOS salvat'));
      setHosForm({ id: null, date: new Date().toISOString().slice(0, 10), drivingHours: '', workHours: '', breakMinutes: '', notes: '' });
      loadHos(drawerDriver.id);
    } catch {
      toast.error(t('hos_save_error', 'Eroare la salvare HOS'));
    }
  };

  const deleteHosEntry = async (id: string) => {
    try {
      await api.delete('/drivers/hos/' + id);
      toast.success(t('hos_deleted', 'Înregistrare ștearsă'));
      if (drawerDriver?.id) loadHos(drawerDriver.id);
    } catch {
      toast.error(t('hos_delete_error', 'Eroare la ștergere'));
    }
  };

  const hosToday = hosRows.length ? hosRows[hosRows.length - 1] : null;

const tabs: TabDef[] = drawerDriver ? [
    {
      key: 'overview', label: t('tab_overview', 'Overview'),
      content: (
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-4 bg-surface/50 rounded-xl border border-border">
            <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary"><User className="w-6 h-6" /></div>
            <div>
              <div className="font-black text-lg text-text-primary">{humanName(drawerDriver.user?.name) || '—'}</div>
              <div className="text-sm text-text-secondary">{drawerDriver.user?.email}{drawerDriver.phone ? ` · ${drawerDriver.phone}` : ''}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('licenseNumber', 'License')}</div><div className="text-sm font-bold mt-0.5">{drawerDriver.licenseNumber || '—'}</div></div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary">{t('assigned_truck', 'Assigned truck')}</div><div className="text-sm font-bold mt-0.5 text-primary">{driverAssignedTruck(drawerDriver)?.plateNumber || t('no_truck', 'Free')}</div></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[['licenseExpiry', t('expLicense', 'License')], ['medicalExpiry', t('expMedical', 'Medical')], ['tachoCardExpiry', t('expTacho', 'Tacho')]].map(([fld, label]) => (
              <div key={fld as string} className="bg-surface/50 rounded-xl p-3 border border-border">
                <div className="text-[10px] font-bold uppercase text-text-secondary">{label}</div>
                <div className={`text-sm font-bold mt-0.5 ${docState(drawerDriver[fld]) === 'expired' ? 'text-error' : docState(drawerDriver[fld]) === 'soon' ? 'text-warning' : 'text-text-primary'}`}>{drawerDriver[fld] ? formatDate(drawerDriver[fld]) : '—'}</div>
              </div>
            ))}
          </div>
          <div className="mt-6 pt-4 border-t border-border/60 grid grid-cols-2 gap-3 text-xs text-text-secondary">
            <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
              <div className="p-1.5 bg-primary/10 rounded-lg text-primary mt-0.5 shrink-0">
                <Calendar className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('created_at', 'Registered')}</div>
                <div className="font-semibold text-text-primary mt-0.5">{formatDate(drawerDriver.createdAt)}</div>
              </div>
            </div>
            <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
              <div className="p-1.5 bg-blue-100 dark:bg-blue-950/40 rounded-lg text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('last_updated', 'Last updated')}</div>
                <div className="font-semibold text-text-primary mt-0.5">{formatDate(drawerDriver.updatedAt)}</div>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <ActivityTimeline
              entityType="Driver"
              entityId={drawerDriver.id}
              createdAt={drawerDriver.createdAt}
              createdBy={drawerDriver.createdBy?.name || drawerDriver.createdBy?.email}
              updatedAt={drawerDriver.updatedAt}
              updatedBy={drawerDriver.updatedBy?.name || drawerDriver.updatedBy?.email}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'salary', label: t('tab_salary', 'Salary'),
      content: (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Coins className="w-3 h-3" />{t('grossSalary', 'Gross salary')}</div><div className="text-2xl font-black mt-0.5">{drawerDriver.user?.grossSalary || drawerDriver.grossSalary ? fmtMoney(drawerDriver.user?.grossSalary ?? drawerDriver.grossSalary) : '—'}</div></div>
          <div className="bg-surface/50 rounded-xl p-3 border border-border"><div className="text-[10px] font-bold uppercase text-text-secondary flex items-center gap-1"><Coins className="w-3 h-3" />{t('dailyAllowance', 'Daily allowance')}</div><div className="text-2xl font-black mt-0.5">{drawerDriver.user?.dailyRate || drawerDriver.dailyRate ? fmtMoney(drawerDriver.user?.dailyRate ?? drawerDriver.dailyRate) : '—'}</div></div>
        </div>
      ),
    },
    {
      key: 'documents', label: t('tab_documents', 'Documents'), badge: drawerDriver.documents?.length || 0,
      content: drawerDriver.documents?.length ? (
        <div className="space-y-2">
          {drawerDriver.documents.map((doc: any) => (
            <div key={doc.id} className="flex items-center justify-between p-3 bg-surface/50 rounded-xl border border-border">
              <div>
                <div className="text-sm font-bold text-text-primary">{doc.documentType || doc.type || 'Document'}</div>
                <div className="text-[11px] text-text-secondary">{doc.fileName}{doc.expiryDate ? ` · ${formatDate(doc.expiryDate)}` : ''}</div>
              </div>
              {doc.expiryDate && <span className={`text-[11px] font-bold ${new Date(doc.expiryDate) < new Date() ? 'text-red-500' : new Date(doc.expiryDate) < new Date(Date.now() + 30 * 86400000) ? 'text-amber-600' : 'text-green-600'}`}>{t('expired', 'Expired')}</span>}
            </div>
          ))}
        </div>
      ) : <div className="text-sm text-text-secondary p-4 text-center">{t('no_documents', 'No documents yet')}</div>,
    },
    {
      key: 'hos', label: t('hos_tab', 'HOS'), badge: hosSummary?.overDaily ? hosSummary.overDaily : 0,
      content: (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Link to="/tachograph" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
              <Activity className="w-3.5 h-3.5" />{t('tachograph', 'Tahograf')}
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="bg-surface/50 rounded-xl p-3 border border-border">
              <div className="text-[10px] font-bold uppercase text-text-secondary">{t('hos_driving_today', 'Conducere azi')}</div>
              <div className="text-2xl font-black mt-0.5">{hosToday ? hosToday.drivingHours + 'h' : '—'}</div>
              {hosToday && Number(hosToday.drivingHours) > hosSummary?.maxDaily && <div className="text-[11px] font-bold text-red-500">{t('hos_over_daily', 'Depășire zi')}</div>}
            </div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border">
              <div className="text-[10px] font-bold uppercase text-text-secondary">{t('hos_work_today', 'Muncă azi')}</div>
              <div className="text-2xl font-black mt-0.5">{hosToday ? hosToday.workHours + 'h' : '—'}</div>
            </div>
            <div className="bg-surface/50 rounded-xl p-3 border border-border">
              <div className="text-[10px] font-bold uppercase text-text-secondary">{t('hos_weekly', 'Săptămâna')}</div>
              <div className="text-2xl font-black mt-0.5">{hosSummary ? hosSummary.weeklyDriving + 'h' : '—'}</div>
              <div className="text-[11px] text-text-secondary">{t('hos_weekly_left', 'rămas')}: {hosSummary ? hosSummary.weeklyRemaining + 'h' : '—'}</div>
            </div>
          </div>

          <div className="bg-surface/50 rounded-xl p-3 border border-border space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-text-secondary">{t('hos_add_entry', 'Adaugă / editează zi')}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <DateField value={hosForm.date} onChange={(v) => setHosForm({ ...hosForm, date: v })} lang={lang} placeholder={t('date_format_hint', 'DD/MM/YYYY')} title={t('hos_add_entry', 'Add day')} />
              <input type="number" step="0.5" min="0" className="input" placeholder={t('hos_driving', 'Conducere (h)')} value={hosForm.drivingHours} onChange={e => setHosForm({ ...hosForm, drivingHours: e.target.value })} />
              <input type="number" step="0.5" min="0" className="input" placeholder={t('hos_work', 'Muncă (h)')} value={hosForm.workHours} onChange={e => setHosForm({ ...hosForm, workHours: e.target.value })} />
              <input type="number" step="5" min="0" className="input" placeholder={t('hos_break', 'Pauză (min)')} value={hosForm.breakMinutes} onChange={e => setHosForm({ ...hosForm, breakMinutes: e.target.value })} />
            </div>
            <div className="flex gap-2">
              <input className="input flex-1" placeholder={t('hos_notes', 'Note')} value={hosForm.notes} onChange={e => setHosForm({ ...hosForm, notes: e.target.value })} />
              <button className="btn-primary text-sm" onClick={() => saveHosEntry()}><Save className="w-4 h-4 inline mr-1" />{t('save', 'Salvează')}</button>
            </div>
          </div>

          {loadingHos ? <p className="text-text-secondary py-4">...</p> : hosRows.length === 0 ? <p className="text-text-secondary py-4 text-center">{t('hos_no_entries', 'Nicio înregistrare HOS')}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface border-b border-border">
                    <th className="table-header">{t('date', 'Data')}</th>
                    <th className="table-header">{t('hos_driving', 'Conducere')}</th>
                    <th className="table-header">{t('hos_work', 'Muncă')}</th>
                    <th className="table-header">{t('hos_break', 'Pauză')}</th>
                    <th className="table-header">{t('hos_notes', 'Note')}</th>
                    <th className="table-header">{t('actions', 'Acțiuni')}</th>
                  </tr>
                </thead>
                <tbody>
                  {hosRows.map(r => (
                    <tr key={r.id} className="border-b border-border hover:bg-surface/50">
                      <td className="p-3 font-semibold">{formatDate(r.date)}</td>
                      <td className="p-3">{Number(r.drivingHours || 0) > hosSummary?.maxDaily ? <span className="text-red-500 font-bold">{r.drivingHours}h</span> : <span>{r.drivingHours}h</span>}</td>
                      <td className="p-3">{r.workHours}h</td>
                      <td className="p-3">{r.breakMinutes}min</td>
                      <td className="p-3 text-text-secondary">{r.notes || '—'}</td>
                      <td className="p-3 flex justify-end gap-1">
                        <button onClick={() => { setHosForm({ id: r.id, date: r.date, drivingHours: r.drivingHours, workHours: r.workHours, breakMinutes: r.breakMinutes, notes: r.notes || '' }); }} className="p-1.5 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('edit', 'Edit')}><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteHosEntry(r.id)} className="p-1.5 text-text-secondary hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors" title={t('delete', 'Delete')}><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ),
    },
  ] : [];

  return (
    <div className="space-y-4 animate-fade-in max-w-[1600px] mx-auto pb-10">

      <KpiStrip dense items={kpis} />

      <div className="card p-0 overflow-hidden bg-card border border-border rounded-2xl shadow-sm">
        <div className="px-2.5 py-2 border-b border-border flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <div className="relative w-[220px] shrink-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-secondary" />
              <input className="input pl-8 pr-3 py-1.5 text-xs w-full" placeholder={t('search_drivers', 'Search driver, email, license...')} value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <div className="w-[140px] shrink-0">
              <CustomSelect size="sm" value={filters.status} onChange={v => setFilters({ status: v })} options={statusOptions} />
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-text-secondary whitespace-nowrap">{filtered.length} {t('results', 'results')}</span>
            <button type="button" onClick={() => setShowExport(true)} className="p-1 hover:opacity-85 hover:scale-110 active:scale-95 transition-transform duration-150 shrink-0 cursor-pointer flex items-center justify-center" title={t('export', 'Export')}>
              <ExcelIcon className="w-8 h-8" />
            </button>
            <button onClick={() => { setEditId(null); setForm({ name: '', email: '', password: '', phone: '', licenseNumber: '', dailyRate: '', grossSalary: '', licenseExpiry: '', medicalExpiry: '', tachoCardExpiry: '', status: 'available', truckId: '' }); setShowForm(true); }} className="btn-primary px-2.5 py-1.5 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
              <Plus className="w-3.5 h-3.5" /> {t('addDriver', 'Add Driver')}
            </button>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={currentTableItems}
          rowKey={(d: any) => d.id}
          minWidth="1000px"
          loading={loading}
          dense
          selectable
          selected={selected}
          onSelectionChange={setSelected}
          onRowClick={(d: any) => setDrawerDriverId(d.id)}
          highlightRow={(d: any) => docDates(d).some(dt => isExpired(dt)) ? 'bg-red-50/40 dark:bg-red-950/20' : ''}
          emptyState={
            <div className="p-16 text-center">
              <User className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-40" />
              <h3 className="text-lg font-bold text-text-primary mb-1">{t('noData', 'No data')}</h3>
              <p className="text-text-secondary">{t('noResult', 'No drivers found. Add a new one.')}</p>
            </div>
          }
        />
      </div>

      {filtered.length > itemsPerPage && (
        <Pagination currentPage={currentPage} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
      )}

      <InactiveSection count={inactiveDrivers.length}>
        <DataTable
          columns={columns}
          data={inactiveDrivers}
          rowKey={(d: any) => d.id}
          minWidth="1000px"
          dense
          onRowClick={(d: any) => setDrawerDriverId(d.id)}
        />
      </InactiveSection>

      <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
        <button onClick={() => setBulkStatus('available')} className="px-3 py-1 rounded-lg bg-green-500/90 hover:bg-green-500 text-white text-xs font-bold transition-colors">{t('available', 'Available')}</button>
        <button onClick={() => setBulkStatus('off')} className="px-3 py-1 rounded-lg bg-amber-500/90 hover:bg-amber-500 text-white text-xs font-bold transition-colors">{t('unavailable', 'Off duty')}</button>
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
        open={!!drawerDriver}
        onClose={() => { setDrawerDriverId(null); setDrawerTab('overview'); }}
        title={humanName(drawerDriver?.user?.name) || ''}
        subtitle={drawerDriver?.user?.email || ''}
        tabs={tabs}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        footer={
          drawerDriver ? (
            <div className="flex items-center gap-2 justify-end w-full">
              <PdfLangPicker onPick={async (lang) => {
                const company = useSettingsStore.getState().company;
                try {
                  const { blob, filename } = await generateDriverPdf(drawerDriver, company, { autoSave: false, lang });
                  await archiveAndDownloadPdf({
                    pdfBlob: blob,
                    defaultFilename: filename,
                    sourceType: 'driver',
                    sourceId: drawerDriver.id,
                    sourceReference: drawerDriver.user?.name || String(drawerDriver.id),
                  });
                } catch {
                  toast.error(t('error_pdf', 'Failed to generate PDF'));
                }
              }}>
                <button
                  className="btn-secondary flex items-center gap-1.5 text-sm"
                  title={t('download_driver_pdf', { name: drawerDriver.user?.name || 'Driver', defaultValue: 'Download driver profile PDF: {{name}}' })}
                  aria-label={t('download_driver_pdf', { name: drawerDriver.user?.name || 'Driver', defaultValue: 'Download driver profile PDF: {{name}}' })}
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />{t('pdf', 'PDF')}
                </button>
              </PdfLangPicker>
              <button
                onClick={() => {
                  const d = drawerDriver;
                  setDrawerDriverId(null);
                  handleEdit(d);
                }}
                className="btn-secondary text-sm flex items-center gap-1.5"
              >
                <Pencil className="w-4 h-4" />{t('edit', 'Edit')}
              </button>
              <button
                onClick={() => {
                  const id = drawerDriver.id;
                  setDrawerDriverId(null);
                  handleDelete(id);
                }}
                className="btn-secondary text-sm flex items-center gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />{t('delete', 'Delete')}
              </button>
            </div>
          ) : null
        }
      />

      {showForm && (
        <DetailDrawer
          open
          onClose={() => { setShowForm(false); setEditId(null); }}
          title={editId ? t('editDriver') : t('addDriver')}
          footer={
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => { setShowForm(false); setEditId(null); }}
              >
                {t('cancel', 'Anulează')}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSubmit}
              >
                {t('save', 'Salvează')}
              </button>
            </div>
          }
        >
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <CollabHint collab={collab} onReload={reloadEditingDriver} />
            </div>
            {/* Name */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <User className="w-4 h-4 text-primary" /> {t('name')}
              </label>
              <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={t('name')} required />
            </div>

            {/* Email */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <Mail className="w-4 h-4 text-primary" /> {t('email')}
              </label>
              <input type="email" className="input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="driver@company.com" required />
            </div>

            {/* Password */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <Key className="w-4 h-4 text-primary" /> {editId ? t('newPasswordOptional') || 'New Password (Optional)' : t('password')}
              </label>
              <div className="relative">
                <input type="text" className="input pr-10" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder={editId ? t('leaveBlankToKeepUnchanged') || 'Leave blank' : '••••••••'} required={!editId} />
                <button type="button" onClick={generatePassword} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-primary hover:text-primary-dark rounded transition-colors" title={t('generatePasswordBtn') || 'Generate password'}>
                  <Key className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Phone */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <Phone className="w-4 h-4 text-primary" /> {t('phone')}
              </label>
              <input className="input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+1 234 567 8900" />
            </div>

            {/* License Number */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <FileText className="w-4 h-4 text-primary" /> {t('licenseNumber')}
              </label>
              <input className="input" value={form.licenseNumber} onChange={e => setForm({ ...form, licenseNumber: e.target.value })} placeholder="ID-123456..." />
            </div>

            {/* Daily Rate */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <span className="w-4 h-4 text-primary font-bold text-center">€</span> {t('dailyAllowance') || 'Daily allowance (€/day)'}
              </label>
              <input type="number" className="input" value={form.dailyRate} onChange={e => setForm({ ...form, dailyRate: e.target.value })} placeholder="e.g. 55" />
            </div>

            {/* Gross Salary */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <span className="w-4 h-4 text-primary font-bold text-center">€</span> {t('grossSalary') || 'Gross salary (€/month)'}
              </label>
              <input type="number" className="input" value={form.grossSalary} onChange={e => setForm({ ...form, grossSalary: e.target.value })} placeholder="e.g. 2500" />
            </div>

            {/* Status Selection */}
            <div>
              <label className="label font-semibold">{t('status')}</label>
              <CustomSelect value={form.status} onChange={val => setForm({ ...form, status: val })} options={STATUS_OPTIONS.map(s => ({ value: s.value, label: t(s.label as string), color: STATUS_COLORS[s.value] }))} />
            </div>

            {/* Active / inactive */}
            <div>
              <label className="label font-semibold">{t('status', 'Status')}</label>
              <CustomSelect
                value={form.isActive === false ? 'inactive' : 'active'}
                onChange={val => setForm({ ...form, isActive: val === 'active' })}
                options={[
                  { value: 'active', label: t('inactive_status_active', 'Active') },
                  { value: 'inactive', label: t('inactive_status_inactive', 'Inactive') },
                ]}
              />
              <p className="text-[10px] text-text-secondary mt-1">{t('inactive_form_hint', 'An inactive record stays saved and can be reactivated at any time.')}</p>
            </div>

            {/* Truck Assignment */}
            <div className="md:col-span-2">
              <label className="label font-semibold">{t('truck', 'Truck')}</label>
              <CustomSelect value={form.truckId} onChange={val => setForm({ ...form, truckId: val })} options={[{ value: '', label: t('no_truck', 'No truck (free)') }, ...trucks.map(tr => ({ value: tr.id, label: `${tr.plateNumber} ${tr.brand}` }))]} />
            </div>

            {/* Document Expirations */}
            <div>
              <label className="label font-semibold flex items-center gap-1">
                <Calendar className="w-4 h-4 text-primary" /> {t('licenseExpiry')}
              </label>
              <DateField value={form.licenseExpiry} onChange={(v) => setForm({ ...form, licenseExpiry: v })} lang={lang} allowPast={false} invalid={isPastDate(form.licenseExpiry)} placeholder="DD/MM/YYYY" title={t('licenseExpiry')} />
              {isPastDate(form.licenseExpiry) && <span className="text-xs text-red-600 font-semibold mt-1 block">⚠️ {getErrorMessage()}</span>}
            </div>

            <div>
              <label className="label font-semibold flex items-center gap-1">
                <Calendar className="w-4 h-4 text-primary" /> {t('medicalExpiry')}
              </label>
              <DateField value={form.medicalExpiry} onChange={(v) => setForm({ ...form, medicalExpiry: v })} lang={lang} allowPast={false} invalid={isPastDate(form.medicalExpiry)} placeholder="DD/MM/YYYY" title={t('medicalExpiry')} />
              {isPastDate(form.medicalExpiry) && <span className="text-xs text-red-600 font-semibold mt-1 block">⚠️ {getErrorMessage()}</span>}
            </div>

            <div>
              <label className="label font-semibold flex items-center gap-1">
                <Calendar className="w-4 h-4 text-primary" /> {t('tachoCardExpiry')}
              </label>
              <DateField value={form.tachoCardExpiry} onChange={(v) => setForm({ ...form, tachoCardExpiry: v })} lang={lang} allowPast={false} invalid={isPastDate(form.tachoCardExpiry)} placeholder="DD/MM/YYYY" title={t('tachoCardExpiry')} />
              {isPastDate(form.tachoCardExpiry) && <span className="text-xs text-red-600 font-semibold mt-1 block">⚠️ {getErrorMessage()}</span>}
            </div>
          </form>
        </DetailDrawer>
      )}

      <ConfirmModal isOpen={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={executeDelete} type="danger" />
      <ExportModal isOpen={showExport} onClose={() => setShowExport(false)} data={filtered} filename="Drivers_HapCargo" title="Drivers" sheetName="Drivers" getDateField={d => d.createdAt} headers={[
        { key: 'name', label: 'Name', transform: (_v: any, d: any) => d.user?.name || '' },
        { key: 'email', label: 'Email', transform: (_v: any, d: any) => d.user?.email || '' },
        { key: 'phone', label: 'Phone', transform: (v: any) => v || '' },
        { key: 'licenseNumber', label: 'License Number', transform: (v: any) => v || '' },
        { key: 'truck', label: 'Truck', transform: (_v: any, d: any) => driverAssignedTruck(d)?.plateNumber || '' },
        { key: 'grossSalary', label: 'Gross Salary', transform: (_v: any, d: any) => d.user?.grossSalary ?? d.grossSalary },
        { key: 'dailyRate', label: 'Daily Rate', transform: (_v: any, d: any) => d.user?.dailyRate ?? d.dailyRate },
        { key: 'licenseExpiry', label: 'License Expiry', transform: (v: any) => v ? formatDateExcel(v) : '' },
        { key: 'medicalExpiry', label: 'Medical Expiry', transform: (v: any) => v ? formatDateExcel(v) : '' },
        { key: 'tachoCardExpiry', label: 'Tacho Expiry', transform: (v: any) => v ? formatDateExcel(v) : '' },
        { key: 'status', label: 'Status', transform: (v: any) => v || '' },
      ]} />
    </div>
  );
}
