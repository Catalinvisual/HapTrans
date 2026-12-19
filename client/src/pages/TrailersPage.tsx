import { useSaveConfirm } from "../components/SaveConfirmProvider";
import { useEffect, useState, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Pencil, Trash2, Search, Truck as TrailerIcon, Container, Snowflake, Box, Package, Boxes, CheckCircle2, Wrench, Power, PowerOff } from "lucide-react";
import api from "../lib/api";
import { useShortcuts } from "../hooks/useShortcuts";
import { focusFirstField } from "../lib/focusFirstField";
import ConfirmModal from "../components/ConfirmModal";
import toast from "react-hot-toast";
import { useFormStore } from "../store/formStore";
import Pagination from "../components/Pagination";
import DataTable from "../components/ui/DataTable";
import type { Column } from "../components/ui/DataTable";
import KpiStrip from "../components/ui/KpiStrip";
import DetailDrawer from "../components/ui/DetailDrawer";
import type { TabDef } from "../components/ui/DetailDrawer";
import BulkBar from "../components/ui/BulkBar";
import StatusBadge from "../components/ui/StatusBadge";
import CustomSelect from "../components/CustomSelect";
import type { SelectOption } from "../components/CustomSelect";
import ExportModal from "../components/ExportModal";
import ExcelIcon from "../components/icons/ExcelIcon";
import PalletIcon from "../components/icons/PalletIcon";
import WeightKgIcon from "../components/icons/WeightKgIcon";
import { useSettingsStore } from '../store/settingsStore';
import { generateTrailerPdf } from '../lib/pdfGenerator';
import { PdfLangPicker } from '../components/ui/PdfLangMenu';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { matchesSearch } from '../lib/search';
import CollabHint from '../components/collab/CollabHint';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';
import { FileText, Calendar, Clock } from 'lucide-react';
import ActivityTimeline from '../components/ActivityTimeline';
import DateField from '../components/dashboard/DateField';
import InactiveSection from '../components/ui/InactiveSection';

/** Ownership / variable cost inputs consumed by the central cost engine. */
const TRAILER_COST_FIELDS = [
  { key: 'purchasePrice', label: 'truck_cost_purchase_price', fallback: 'Purchase price (€)', step: '0.01' },
  { key: 'purchaseDate', label: 'truck_cost_purchase_date', fallback: 'Purchase date', step: undefined, type: 'date' as const },
  { key: 'residualValue', label: 'truck_cost_residual_value', fallback: 'Estimated residual value (€)', step: '0.01' },
  { key: 'depreciationMonths', label: 'truck_cost_depreciation_months', fallback: 'Depreciation period (months)', step: '1' },
  { key: 'leasingMonthly', label: 'truck_cost_leasing_monthly', fallback: 'Leasing / finance rate (€/month)', step: '0.01' },
  { key: 'insuranceMonthly', label: 'truck_cost_insurance_monthly', fallback: 'Insurance (€/month)', step: '0.01' },
  { key: 'apkCostAnnual', label: 'truck_cost_apk_annual', fallback: 'APK / inspections (€/year)', step: '0.01' },
  { key: 'tireCostPerKm', label: 'truck_cost_tire_per_km', fallback: 'Tyres (€/km)', step: '0.001' },
  { key: 'maintenanceCostPerKm', label: 'maintenanceCostPerKm', fallback: 'Maintenance (€/km)', step: '0.001' },
  { key: 'parkingMonthly', label: 'truck_cost_parking_monthly', fallback: 'Parking / storage (€/month)', step: '0.01' },
  { key: 'fridgeCostPerDay', label: 'trailer_cost_fridge_per_day', fallback: 'Refrigeration (€/day)', step: '0.01' },
] as const;

const TRAILER_TYPES = [
  { value: "mega", label: "trailer_type_mega", default: "Mega" },
  { value: "frigo", label: "trailer_type_frigo", default: "Frigorific (Frigo)" },
  { value: "standard", label: "trailer_type_standard", default: "Standard" },
  { value: "walking_floor", label: "trailer_type_walking_floor", default: "Walking Floor" },
  { value: "container", label: "trailer_type_container", default: "Container" },
  { value: "flatbed", label: "trailer_type_flatbed", default: "Platformă (Flatbed)" },
  { value: "other", label: "truck_type_other", default: "Altul" },
];

const TRAILER_STATUSES: SelectOption[] = [
  { value: "active", label: "truck_status_active" },
  { value: "maintenance", label: "truck_status_maintenance" },
  { value: "inactive", label: "truck_status_inactive" },
];

const TYPE_ICONS: Record<string, any> = {
  mega: Package, frigo: Snowflake, standard: Box, walking_floor: Boxes, container: Container, flatbed: Box, other: TrailerIcon,
};

const typeLabel = (tl: any, t: any) => {
  const opt = TRAILER_TYPES.find((o) => o.value === (tl?.type || "standard"));
  return t(opt?.label || "trailer_type_standard") || opt?.default || "Standard";
};

export default function TrailersPage() {
  const confirmSave = useSaveConfirm();
  const formStore = useFormStore();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || 'en').slice(0, 2);
  const company = useSettingsStore(s => s.company);
  const [trailers, setTrailers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(formStore.trailersShowForm);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [filters, setFilters] = useState<any>({ status: "all", type: "all" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState('info');
  const [showExport, setShowExport] = useState(false);

  const initialForm = {
    plateNumber: "", type: "standard", brand: "", year: "",
    payloadCapacityWeight: "", maxWeightKg: "", maxLdm: "", maxVolumeCbm: "", payloadCapacityPallets: "",
    heightCm: "", widthCm: "", lengthCm: "", axleCount: "", status: "active",
    apkExpiry: "",
    ...Object.fromEntries(TRAILER_COST_FIELDS.map(f => [f.key, ""])),
  };

  const [form, setForm] = useState(formStore.trailersForm || initialForm);
  const [editId, setEditId] = useState<string | null>(formStore.trailersEditId);
  // A colleague editing the same trailer is visible, and a save on an older
  // copy is refused instead of overwriting their change.
  const collab = useRecordCollaboration('Trailer', editId || null);

  useEffect(() => {
    formStore.setFormState("trailers", { showForm, editId, form });
  }, [showForm, editId, form]);

  const executeDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete("/trailers/" + deleteId);
      toast.success(t("trailerDeleted", "Remorcă ștearsă cu succes"));
      load();
    } catch {
      toast.error(t("error", "Eroare"));
    } finally {
      setDeleteId(null);
    }
  };

  const load = useCallback(() => {
    setLoading(true);
    api.get("/trailers")
      .then((res) => setTrailers(res.data))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async (e?: any) => {
    if (e?.preventDefault) e.preventDefault();
    if (!(await confirmSave())) return;
    try {
      const payload = {
        ...form,
        payloadCapacityWeight: form.payloadCapacityWeight ? Number(form.payloadCapacityWeight) : null,
        maxWeightKg: form.maxWeightKg ? Number(form.maxWeightKg) : null,
        maxLdm: form.maxLdm ? Number(form.maxLdm) : null,
        maxVolumeCbm: form.maxVolumeCbm ? Number(form.maxVolumeCbm) : null,
        payloadCapacityPallets: form.payloadCapacityPallets ? Number(form.payloadCapacityPallets) : null,
        heightCm: form.heightCm ? Number(form.heightCm) : null,
        widthCm: form.widthCm ? Number(form.widthCm) : null,
        lengthCm: form.lengthCm ? Number(form.lengthCm) : null,
        axleCount: form.axleCount ? Number(form.axleCount) : null,
        year: form.year ? Number(form.year) : null,
        apkExpiry: form.apkExpiry || null,
        ...Object.fromEntries(TRAILER_COST_FIELDS.map(f => [f.key,
          f.type === 'date'
            ? ((form as any)[f.key] || null)
            : ((form as any)[f.key] === '' || (form as any)[f.key] === null ? null : Number((form as any)[f.key])),
        ])),
      };
      if (editId) {
        await collab.save('patch', "/trailers/" + editId, payload);
        toast.success(t("trailerUpdated", "Remorcă actualizată"));
      } else {
        await api.post("/trailers", payload);
        toast.success(t("trailerAdded", "Remorcă adăugată"));
      }
      setShowForm(false);
      setEditId(null);
      setForm(initialForm);
      load();
    } catch (err: any) {
      // Refused because a colleague saved first: keep the form open.
      if (collab.captureConflict(err)) return;
      toast.error(err.response?.data?.message || t("saveError", "Eroare la salvare"));
    }
  };

  const baseFiltered = useMemo(() => {
    let list = [...trailers];
    if (search) {
      list = list.filter((x) => matchesSearch(search, x.plateNumber, x.brand));
    }
    if (filters.type !== "all") list = list.filter((x) => x.type === filters.type);
    if (filters.status !== "all") list = list.filter((x) => x.status === filters.status);
    return list;
  }, [trailers, search, filters]);
  const filtered = useMemo(() => baseFiltered.filter((x) => x.status !== "inactive"), [baseFiltered]);
  const inactiveList = useMemo(
    () => trailers
      .filter((x) => x.status === "inactive")
      .filter((x) => !search || matchesSearch(search, x.plateNumber, x.brand))
      .filter((x) => filters.type === "all" || x.type === filters.type),
    [trailers, search, filters],
  );

  const total = trailers.length;
  const active = trailers.filter((x) => x.status === "active").length;
  const maintenance = trailers.filter((x) => x.status === "maintenance").length;
  const inactiveCount = trailers.filter((x) => x.status === "inactive").length;
  const totalPallets = trailers.reduce((s, x) => s + Number(x.payloadCapacityPallets || 0), 0);
  const totalCbm = trailers.reduce((s, x) => s + Number(x.maxVolumeCbm || 0), 0);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filtered.slice(start, start + itemsPerPage);
  }, [filtered, currentPage, itemsPerPage]);

  useEffect(() => { setCurrentPage(1); }, [search, filters]);

  // Same "N for new" contract as every other master-data page.
  useShortcuts({
    'shift+n': () => {
      if (showForm) {
        focusFirstField();
        return;
      }
      if (drawerId) return;
      setForm(initialForm);
      setEditId(null);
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
      if (drawerId) setDrawerId(null);
    },
  });

  const openEdit = (tr: any) => {
    setForm({
      plateNumber: tr.plateNumber || "", type: tr.type || "standard", brand: tr.brand || "", year: tr.year || "",
      payloadCapacityWeight: tr.payloadCapacityWeight ?? "", maxWeightKg: tr.maxWeightKg ?? "", maxLdm: tr.maxLdm ?? "", maxVolumeCbm: tr.maxVolumeCbm ?? "",
      payloadCapacityPallets: tr.payloadCapacityPallets ?? "", heightCm: tr.heightCm ?? "", widthCm: tr.widthCm ?? "",
      lengthCm: tr.lengthCm ?? "", axleCount: tr.axleCount ?? "", status: tr.status || "active",
      apkExpiry: tr.apkExpiry ? tr.apkExpiry.slice(0, 10) : "",
      ...Object.fromEntries(TRAILER_COST_FIELDS.map(f => {
        const raw = (tr as any)[f.key];
        if (raw === null || raw === undefined) return [f.key, ""];
        return [f.key, f.type === 'date' ? String(raw).slice(0, 10) : raw];
      })),
    });
    setEditId(tr.id);
    setShowForm(true);
    setDrawerId(null);
  };

  // Shows the current copy of the trailer being edited, after a colleague saved.
  const reloadRecord = () => {
    const current = trailers.find((item) => item.id === editId);
    if (current) {
      openEdit(current);
      return;
    }
    setShowForm(false);
    setEditId(null);
    load();
  };

  const columns: Column<any>[] = [
    {
      key: "plateNumber",
      label: t("plateNumber", "Nr. Înmatriculare"),
      sortable: true,
      width: "200px",
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-surface flex items-center justify-center text-primary shrink-0">
            {(() => { const I = TYPE_ICONS[r.type] || TrailerIcon; return <I className="w-3.5 h-3.5" />; })()}
          </span>
          <div className="leading-tight min-w-0">
            <div className="font-bold text-[13px] text-text-primary truncate">{r.plateNumber}</div>
            <div className="text-[11px] text-text-secondary truncate">{typeLabel(r, t)}</div>
          </div>
        </div>
      ),
    },
    {
      key: "brand", label: t("brand_year", "Marcă (An)"), sortable: true,
      render: (r) => (
        <div className="text-xs whitespace-nowrap">
          <span className="font-semibold text-text-primary">{r.brand || "—"}</span>
          {r.year ? <span className="text-text-secondary"> ({r.year})</span> : null}
        </div>
      ),
    },
    {
      key: "capacity", label: t("capacity", "Capacitate"), align: "left", width: "160px",
      render: (r) => {
        const pallets = Number(r.payloadCapacityPallets || 0);
        const cbm = Number(r.maxVolumeCbm || 0);
        return (
          <div className="text-[12px] whitespace-nowrap text-left flex items-center gap-1">
            <span className="inline-flex items-center gap-1 font-bold text-text-primary"><PalletIcon className="w-3.5 h-3.5" />{pallets ? `${pallets} plt` : "—"}</span>
            <span className="text-text-secondary mx-1">•</span>
            <span className="inline-flex items-center gap-1 font-semibold text-text-primary"><Box className="w-3 h-3 text-text-muted" />{cbm ? `${cbm} m³` : "—"}</span>
          </div>
        );
      },
    },
    {
      key: "service",
      label: t("next_service", "Următoarea revizie"),
      width: "175px",
      render: (r) => {
        if (!r.apkExpiry) return <span className="text-xs text-text-muted">—</span>;
        const daysLeft = Math.ceil((new Date(r.apkExpiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        const barColor = daysLeft <= 0 || daysLeft < 15 ? 'bg-red-500 animate-pulse' : daysLeft < 30 ? 'bg-amber-500' : 'bg-green-500/60';
        const pct = Math.max(0, Math.min(100, Math.round((daysLeft / 365) * 100)));
        return (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <div className="w-8 bg-surface h-[3px] rounded-full overflow-hidden shrink-0">
              <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct || 100}%` }} />
            </div>
            <span className="text-[11px] font-semibold text-text-secondary">{new Date(r.apkExpiry).toLocaleDateString(i18n.language || 'en-GB')}</span>
            {daysLeft <= 0 ? (
              <span className="text-red-500 font-bold text-[11px]">{t('service_overdue', 'Overdue')}</span>
            ) : (
              <span className={daysLeft < 15 ? 'text-red-500 font-bold text-[11px]' : daysLeft < 30 ? 'text-amber-600 font-semibold text-[11px]' : 'text-green-600 font-semibold text-[11px]'}>
                [{daysLeft}d]
              </span>
            )}
          </div>
        );
      }
    },
    {
      key: "status",
      label: t("status", "Status"),
      sortable: true,
      render: (r) => {
        const opt = TRAILER_STATUSES.find(o => o.value === r.status);
        const translatedLabel = opt ? t(opt.label as string) : r.status;
        return <StatusBadge type="fleet" status={r.status} label={translatedLabel} />;
      },
    },
    {
      key: "actions", label: t("actions", "Acțiuni"), align: "right", sticky: "right", width: "110px",
      render: (tr) => (
        <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <PdfLangPicker onPick={async (lang) => {
             try {
               const { blob, filename } = await generateTrailerPdf(tr, company, { autoSave: false, lang });
               await archiveAndDownloadPdf({
                 pdfBlob: blob,
                 defaultFilename: filename,
                 sourceType: 'trailer',
                 sourceId: tr.id,
                 sourceReference: tr.plateNumber || String(tr.id),
               });
             } catch (err) {
               toast.error(t('error_pdf', 'Eroare generare PDF'));
             }
          }}><button className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('download_trailer_pdf', { plate: tr.plateNumber, defaultValue: 'Download trailer profile PDF: {{plate}}' })} aria-label={t('download_trailer_pdf', { plate: tr.plateNumber, defaultValue: 'Download trailer profile PDF: {{plate}}' })}>
            <FileText className="w-3 h-3" aria-hidden="true" />
          </button></PdfLangPicker>
          <button onClick={() => openEdit(tr)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t("edit", "Editează")}><Pencil className="w-3 h-3" /></button>
          <button onClick={(e) => { e.stopPropagation(); toggleTrailerActive(tr); }} className={`p-1 rounded-lg hover:bg-surface transition-colors ${tr.status === 'inactive' ? 'text-emerald-600 hover:text-emerald-700' : 'text-text-secondary hover:text-amber-600'}`} title={t(tr.status === 'inactive' ? 'inactive_toggle_reactivate' : 'inactive_toggle_deactivate', tr.status === 'inactive' ? 'Reactivate' : 'Move to inactive')}><Power className="w-3 h-3" /></button>
          <button onClick={() => setDeleteId(tr.id)} className="p-1 text-text-secondary hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors" title={t("delete", "Șterge")}><Trash2 className="w-3 h-3" /></button>
        </div>
      ),
    },
  ];

  const toggleTrailerActive = async (tr: any) => {
    const next = tr.status === 'inactive' ? 'active' : 'inactive';
    try {
      await api.patch('/trailers/' + tr.id, { status: next });
      toast.success(t(next === 'active' ? 'inactive_reactivated_toast' : 'inactive_deactivated_toast', next === 'active' ? 'Reactivated' : 'Moved to inactive'));
      load();
    } catch {
      toast.error(t('error', 'Eroare'));
    }
  };

  const bulkSetStatus = async (status: string) => {
    for (const id of selected) {
      try { await api.patch("/trailers/" + id, { status }); } catch { /* continue */ }
    }
    toast.success(t("saved", "Salvat"));
    setSelected(new Set());
    load();
  };

  const drawerTrailer = trailers.find((x) => x.id === drawerId) || null;

  const detailTabs: TabDef[] = drawerTrailer ? [
    {
      key: "info",
      label: t("info", "Informații"),
      content: (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><div className="text-xs text-text-secondary">{t("plateNumber", "Nr. Înmatriculare")}</div><div className="font-semibold">{drawerTrailer.plateNumber}</div></div>
          <div><div className="text-xs text-text-secondary">{t("type", "Tip")}</div><div className="font-semibold">{typeLabel(drawerTrailer, t)}</div></div>
          <div><div className="text-xs text-text-secondary">{t("brand", "Brand")}</div><div className="font-semibold">{drawerTrailer.brand || "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("year", "An")}</div><div className="font-semibold">{drawerTrailer.year || "—"}</div></div>
          <div><div className="text-xs text-text-secondary flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t("payloadCapacity", "Capacitate greutate (kg)")}</div><div className="font-semibold">{drawerTrailer.payloadCapacityWeight ? Number(drawerTrailer.payloadCapacityWeight) + " kg" : "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("trailer_max_weight", "Maximum gross weight (kg)")}</div><div className="font-semibold">{drawerTrailer.maxWeightKg ? Number(drawerTrailer.maxWeightKg) + " kg" : "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("maxLdm", "Max LDM")}</div><div className="font-semibold">{drawerTrailer.maxLdm ? Number(drawerTrailer.maxLdm) : "—"}</div></div>
          <div><div className="text-xs text-text-secondary flex items-center gap-1"><PalletIcon className="w-3.5 h-3.5" />{t("maxPallets", "Paleți")}</div><div className="font-semibold">{drawerTrailer.payloadCapacityPallets || "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("maxVolumeCbm", "Volum m³")}</div><div className="font-semibold">{drawerTrailer.maxVolumeCbm ? Number(drawerTrailer.maxVolumeCbm) + " m³" : "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("trailer_dimensions", "Dimensions L × W × H")}</div><div className="font-semibold">{drawerTrailer.lengthCm || drawerTrailer.widthCm || drawerTrailer.heightCm ? `${drawerTrailer.lengthCm || '—'} × ${drawerTrailer.widthCm || '—'} × ${drawerTrailer.heightCm || '—'} cm` : "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("trailer_axles", "Axles")}</div><div className="font-semibold">{drawerTrailer.axleCount || "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("next_service", "Următoarea revizie")}</div><div className="font-semibold">{drawerTrailer.apkExpiry ? new Date(drawerTrailer.apkExpiry).toLocaleDateString(i18n.language || 'en-GB') : "—"}</div></div>
          <div><div className="text-xs text-text-secondary">{t("status", "Status")}</div><div><StatusBadge type="fleet" status={drawerTrailer.status} label={t((TRAILER_STATUSES.find(o => o.value === drawerTrailer.status)?.label as string) || drawerTrailer.status)} /></div></div>
          <div className="mt-6 pt-4 border-t border-border/60 grid grid-cols-2 gap-3 text-xs text-text-secondary col-span-1 sm:col-span-2">
            <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
              <div className="p-1.5 bg-primary/10 rounded-lg text-primary mt-0.5 shrink-0">
                <Calendar className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('created_at', 'Created')}</div>
                <div className="font-semibold text-text-primary mt-0.5">{drawerTrailer.createdAt ? new Date(drawerTrailer.createdAt).toLocaleDateString(i18n.language || 'en-GB') : '—'}</div>
              </div>
            </div>
            <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
              <div className="p-1.5 bg-blue-100 dark:bg-blue-950/40 rounded-lg text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('last_updated', 'Last updated')}</div>
                <div className="font-semibold text-text-primary mt-0.5">{drawerTrailer.updatedAt ? new Date(drawerTrailer.updatedAt).toLocaleDateString(i18n.language || 'en-GB') : '—'}</div>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <ActivityTimeline
              entityType="Trailer"
              entityId={drawerTrailer.id}
              createdAt={drawerTrailer.createdAt}
              createdBy={drawerTrailer.createdBy?.name || drawerTrailer.createdBy?.email}
              updatedAt={drawerTrailer.updatedAt}
              updatedBy={drawerTrailer.updatedBy?.name || drawerTrailer.updatedBy?.email}
            />
          </div>
        </div>
      ),
    },
  ] : [];

  return (
    <div className="space-y-4 animate-fade-in max-w-[1600px] mx-auto pb-10">
      <KpiStrip
        dense
        items={[
          { key: "total", label: t("total", "Total"), value: total, icon: TrailerIcon },
          { key: "active", label: t("active", "Activ"), value: active, icon: CheckCircle2, color: "text-green-500" },
          { key: "maintenance", label: t("maintenance", "Mentenanță"), value: maintenance, icon: Wrench, color: "text-amber-500" },
          { key: "inactive", label: t("inactive_section_title", "Inactiv"), value: inactiveCount, icon: PowerOff, color: "text-slate-500" },
          { key: "pallets", label: t("maxPallets", "Capacitate plt"), value: totalPallets, icon: Boxes, color: "text-blue-500" },
          { key: "cbm", label: t("maxVolumeCbm", "Volum m³"), value: totalCbm, icon: Box, color: "text-purple-500" },
        ]}
      />

      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="px-2.5 py-2 border-b border-border flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <div className="relative w-[200px] shrink-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-secondary" />
              <input className="input pl-8 pr-3 py-1.5 text-xs w-full" placeholder={t("search", "Caută...")} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="w-[130px] shrink-0"><CustomSelect size="sm" title={t("status", "Status")} value={filters.status} onChange={(v) => setFilters((f) => ({ ...f, status: v }))} options={[{ value: "all", label: t("status", "Status") }, ...TRAILER_STATUSES.filter((o) => o.value !== "inactive").map((o) => ({ ...o, label: t(o.label as string) as string }))]} /></div>
            <div className="w-[140px] shrink-0"><CustomSelect size="sm" title={t("type", "Tip")} value={filters.type} onChange={(v) => setFilters((f) => ({ ...f, type: v }))} options={[{ value: "all", label: t("type", "Tip") }, ...TRAILER_TYPES.map((o) => ({ value: o.value, label: t(o.label) || o.default }))]} /></div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-text-secondary whitespace-nowrap">
              {filtered.length} {t("results", "results")}
            </span>
            <button type="button" onClick={() => setShowExport(true)} className="p-1 hover:opacity-85 hover:scale-110 active:scale-95 transition-transform duration-150 shrink-0 cursor-pointer flex items-center justify-center" title={t("export", "Export")}>
              <ExcelIcon className="w-8 h-8" />
            </button>
            <button onClick={() => { setForm(initialForm); setShowForm(true); setEditId(null); }} className="btn-primary py-1.5 px-2.5 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shadow-md shadow-primary/20">
              <Plus className="w-3.5 h-3.5" /> {t("addTrailer", "Adaugă Remorcă")}
            </button>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={paginated}
          rowKey={(r) => r.id}
          onRowClick={(r) => setDrawerId(r.id)}
          selectable
          selected={selected}
          loading={loading}
          onSelectionChange={setSelected}
          dense
          minWidth="980px"
          emptyState={<div className="text-center py-10 text-text-secondary">{t("noTrailers", "Nicio remorcă găsită")}</div>}
        />
      </div>

      {filtered.length > itemsPerPage && (
        <Pagination totalItems={filtered.length} currentPage={currentPage} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
      )}

      <InactiveSection count={inactiveList.length}>
        <DataTable
          columns={columns}
          data={inactiveList}
          rowKey={(r) => r.id}
          onRowClick={(r) => setDrawerId(r.id)}
          dense
          minWidth="980px"
        />
      </InactiveSection>

      <BulkBar count={selected.size} onClear={() => setSelected(new Set())} actions={[
        { label: t("setActive", "Activează"), icon: CheckCircle2, onClick: () => bulkSetStatus("active") },
        { label: t("setMaintenance", "Mentenanță"), icon: Wrench, variant: "secondary", onClick: () => bulkSetStatus("maintenance") },
        { label: t("setInactive", "Dezactivează"), icon: Trash2, variant: "danger", onClick: () => bulkSetStatus("inactive") },
      ]} />

      <DetailDrawer
        open={!!drawerTrailer}
        onClose={() => { setDrawerId(null); setDrawerTab('info'); }}
        title={drawerTrailer?.plateNumber || ""}
        subtitle={drawerTrailer ? typeLabel(drawerTrailer, t) : ""}
        tabs={detailTabs}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        footer={
          drawerTrailer ? (
            <div className="flex items-center gap-2 justify-end w-full">
              <PdfLangPicker onPick={async (lang) => {
                const company = useSettingsStore.getState().company;
                try {
                  const { blob, filename } = await generateTrailerPdf(drawerTrailer, company, { autoSave: false, lang });
                  await archiveAndDownloadPdf({
                    pdfBlob: blob,
                    defaultFilename: filename,
                    sourceType: 'trailer',
                    sourceId: drawerTrailer.id,
                    sourceReference: drawerTrailer.plateNumber || String(drawerTrailer.id),
                  });
                } catch {
                  toast.error(t('error_pdf', 'Eroare generare PDF'));
                }
              }}>
                <button
                  className="btn-secondary flex items-center gap-1.5 text-sm"
                  title={t('download_trailer_pdf', { plate: drawerTrailer.plateNumber, defaultValue: 'Download trailer profile PDF: {{plate}}' })}
                  aria-label={t('download_trailer_pdf', { plate: drawerTrailer.plateNumber, defaultValue: 'Download trailer profile PDF: {{plate}}' })}
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />{t('pdf', 'PDF')}
                </button>
              </PdfLangPicker>
              <button
                onClick={() => {
                  const tr = drawerTrailer;
                  setDrawerId(null);
                  openEdit(tr);
                }}
                className="btn-secondary text-sm flex items-center gap-1.5"
              >
                <Pencil className="w-4 h-4" />{t('edit', 'Editează')}
              </button>
              <button
                onClick={() => {
                  const id = drawerTrailer.id;
                  setDrawerId(null);
                  setDeleteId(id);
                }}
                className="btn-secondary text-sm flex items-center gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />{t('delete', 'Șterge')}
              </button>
            </div>
          ) : null
        }
      />

      {showForm && (
        <DetailDrawer
          open
          onClose={() => setShowForm(false)}
          title={editId ? t("editTrailer", "Editează Remorcă") : t("addTrailer", "Adaugă Remorcă")}
          footer={
            <div className="flex gap-3 justify-end">
              <button type="button" className="btn-secondary" onClick={() => { setShowForm(false); setEditId(null); setForm(initialForm); }}>{t("cancel", "Anulează")}</button>
              <button type="button" className="btn-primary" onClick={handleSubmit}>{t("save", "Salvează")}</button>
            </div>
          }
        >
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><CollabHint collab={collab} onReload={reloadRecord} /></div>
            <div><label className="label font-semibold">{t("plateNumber", "Nr. Înmatriculare")} <span className="text-red-500">*</span></label><input type="text" className="input uppercase" required value={form.plateNumber} onChange={(e) => setForm({ ...form, plateNumber: e.target.value.toUpperCase() })} /></div>
            <div><label className="label font-semibold">{t("type", "Tip")}</label><CustomSelect value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={TRAILER_TYPES.map((o) => ({ value: o.value, label: t(o.label) || o.default }))} /></div>
            <div><label className="label font-semibold">{t("brand", "Brand")}</label><input type="text" className="input" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
            <div><label className="label font-semibold">{t("year", "An")}</label><input type="number" className="input" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} /></div>
            <div><label className="label font-semibold flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t("payloadCapacity", "Capacitate greutate (kg)")}</label><input type="number" className="input" value={form.payloadCapacityWeight} onChange={(e) => setForm({ ...form, payloadCapacityWeight: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold flex items-center gap-1"><WeightKgIcon className="w-3.5 h-3.5" />{t("trailer_max_weight", "Maximum gross weight (kg)")}</label><input type="number" className="input" value={form.maxWeightKg} onChange={(e) => setForm({ ...form, maxWeightKg: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold flex items-center gap-1"><PalletIcon className="w-3.5 h-3.5" />{t("maxPallets", "Paleți")}</label><input type="number" className="input" value={form.payloadCapacityPallets} onChange={(e) => setForm({ ...form, payloadCapacityPallets: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold">{t("maxLdm", "Max LDM")}</label><input type="number" step="0.1" className="input" value={form.maxLdm} onChange={(e) => setForm({ ...form, maxLdm: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold">{t("maxVolumeCbm", "Volum (m³)")}</label><input type="number" step="0.1" className="input" value={form.maxVolumeCbm} onChange={(e) => setForm({ ...form, maxVolumeCbm: e.target.value })} min="0" /></div>
            <div className="sm:col-span-2 pt-2 mt-1 border-t border-border/50">
              <p className="text-xs font-bold text-text-secondary">{t("trailer_dimensions", "Dimensions L × W × H")}</p>
              <p className="text-[10px] text-text-muted mt-0.5">{t("trailer_dimensions_hint", "Used for bridge, tunnel and width-restricted HGV routing. Leave blank if unknown; no generic dimensions are assumed.")}</p>
            </div>
            <div><label className="label font-semibold">{t("trailer_length", "Length (cm)")}</label><input type="number" step="0.1" className="input" value={form.lengthCm} onChange={(e) => setForm({ ...form, lengthCm: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold">{t("trailer_width", "Width (cm)")}</label><input type="number" step="0.1" className="input" value={form.widthCm} onChange={(e) => setForm({ ...form, widthCm: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold">{t("trailer_height", "Height (cm)")}</label><input type="number" step="0.1" className="input" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} min="0" /></div>
            <div><label className="label font-semibold">{t("trailer_axles", "Axles")}</label><input type="number" className="input" value={form.axleCount} onChange={(e) => setForm({ ...form, axleCount: e.target.value })} min="0" /></div>
            <div>
              <label className="label font-semibold">{t("next_service", "Următoarea revizie (APK)")}</label>
              <DateField
                value={form.apkExpiry}
                onChange={(v) => setForm({ ...form, apkExpiry: v })}
                lang={lang}
                placeholder={t('date_format_hint', 'DD/MM/YYYY')}
                title={t('next_service', 'Next service (APK)')}
              />
            </div>
            <div><label className="label font-semibold">{t("status", "Status")}</label><CustomSelect value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={TRAILER_STATUSES.map((o) => ({ value: o.value, label: t(o.label as string) as string }))} /></div>
            <div className="sm:col-span-2 pt-2 mt-1 border-t border-border/50">
              <p className="text-xs font-bold text-text-secondary">{t("section_trailer_cost_profile", "Ownership & variable cost profile")}</p>
              <p className="text-[10px] text-text-muted mt-0.5">{t("vehicle_cost_profile_hint", "Used by the central cost engine. Leasing and depreciation are never added together: a financed vehicle counts its lease, an owned one counts depreciation.")}</p>
            </div>
            {TRAILER_COST_FIELDS.map(f => (
              <div key={f.key}>
                <label className="label font-semibold">{t(f.label, f.fallback)}</label>
                <input
                  type={f.type === 'date' ? 'date' : 'number'}
                  step={f.type === 'date' ? undefined : f.step}
                  min={f.type === 'date' ? undefined : 0}
                  className="input"
                  value={(form as any)[f.key] ?? ""}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              </div>
            ))}
          </form>
        </DetailDrawer>
      )}

      <ConfirmModal
        isOpen={!!deleteId}
        title={t("confirmDelete", "Confirmă ștergerea")}
        message={t("deleteTrailerConfirm", "Sigur vrei să ștergi această remorcă?")}
        onConfirm={executeDelete}
        onCancel={() => setDeleteId(null)}
      />

      <ExportModal
        isOpen={showExport}
        onClose={() => setShowExport(false)}
        data={filtered}
        filename="Trailers-HapCargo"
        title={t("trailers", "Remorci")}
        sheetName="Trailers"
        getDateField={(tr) => tr.createdAt}
        headers={[
          { key: "plateNumber", label: "Plate Number", transform: (v: any) => v || "" },
          { key: "type", label: "Type", transform: (_v: any, tr: any) => typeLabel(tr, t) },
          { key: "brand", label: "Brand", transform: (v: any) => v || "" },
          { key: "year", label: "Year", transform: (v: any) => v || "" },
          { key: "pallets", label: "Pallets", transform: (v: any) => v || "" },
          { key: "cbm", label: "Volume (m3)", transform: (v: any) => v || "" },
          { key: "status", label: "Status", transform: (v: any) => v || "" },
        ]}
      />
    </div>
  );
}