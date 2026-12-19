import { useSaveConfirm } from "../components/SaveConfirmProvider";
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Search, Trash2, Users, Percent, Calendar, FileText, Eye, Power, PowerOff } from 'lucide-react';
import api from '../lib/api';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';
import ClientFormDrawer, { EMPTY_CLIENT_FORM } from '../components/ClientFormDrawer';
import ConfirmModal from '../components/ConfirmModal';
import toast from 'react-hot-toast';
import ExportModal from '../components/ExportModal';
import ExcelIcon from '../components/icons/ExcelIcon';
import { formatDate } from '../lib/dateUtils';
import { matchesSearch } from '../lib/search';
import ClientDetails from '../components/ClientDetails';
import { useFormStore } from '../store/formStore';
import Pagination from '../components/Pagination';
import KpiStrip from '../components/ui/KpiStrip';
import DataTable from '../components/ui/DataTable';
import type { Column } from '../components/ui/DataTable';
import { useShortcuts } from '../hooks/useShortcuts';
import { useTableShortcuts } from '../hooks/useTableShortcuts';
import { useSettingsStore } from '../store/settingsStore';
import { generateClientPdf } from '../lib/pdfGenerator';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { PdfLangPicker } from '../components/ui/PdfLangMenu';
import InactiveSection from '../components/ui/InactiveSection';
import StatusBadge from '../components/ui/StatusBadge';

export default function ClientsPage() {
  const confirmSave = useSaveConfirm();
  const formStore = useFormStore();
  const {
    t
  } = useTranslation();
  const company = useSettingsStore(s => s.company);
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(formStore.clientsShowForm);
  const [search, setSearch] = useState('');
  const [showExport, setShowExport] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [selectedRowIndex, setSelectedRowIndex] = useState(-1);
  const [form, setForm] = useState<any>(formStore.clientsForm || { ...EMPTY_CLIENT_FORM });
  const [editId, setEditId] = useState<string | null>(formStore.clientsEditId);
  // Co-editing: who else has this client open, and whether our copy is stale.
  const collab = useRecordCollaboration('Client', editId);
  useEffect(() => {
    formStore.setFormState('clients', {
      showForm,
      editId,
      form
    });
  }, [showForm, editId, form]);
  const [selectedClient, setSelectedClient] = useState<any | null>(null);
  const load = () => api.get('/clients').then(r => {
    setClients(r.data);
    setLoading(false);
  });
  useEffect(() => {
    load();
  }, []);
  const handleSubmit = async (e?: any) => {
    if (e && e.preventDefault) e.preventDefault();
    // The drawer footer is outside the form, so the browser's `required` check
    // never runs for it: validate the name here before asking for confirmation.
    if (!String(form.name || '').trim()) {
      toast.error(t('client_name_required', 'Client name is required.'));
      return;
    }
    if (!await confirmSave()) return;
    try {
      if (editId) {
        await collab.save('patch', `/clients/${editId}`, form);
        toast.success(t('clientUpdated'));
      } else {
        await api.post('/clients', form);
        toast.success(t('clientAdded'));
      }
      setShowForm(false);
      setEditId(null);
      setForm({ ...EMPTY_CLIENT_FORM });
      load();
    } catch (err: any) {
      // A refused save names the colleague. The hint line lives inside the
      // shared drawer, which this page does not own, so the toast carries it.
      if (collab.captureConflict(err)) {
        toast.error(t('collab_conflict', '{{name}} saved it first', {
          name: err?.response?.data?.lastEditedBy || t('collab_colleague', 'A colleague'),
        }));
        return;
      }
      toast.error(t('error'));
    } finally {
      setDeleteId(null);
    }
  };
  const handleDelete = (id: string) => setDeleteId(id);
  const isClientActive = (c: any) => c.isActive !== false;
  const toggleClientActive = async (c: any, e?: any) => {
    if (e?.stopPropagation) e.stopPropagation();
    const next = !isClientActive(c);
    try {
      await api.patch(`/clients/${c.id}`, { isActive: next });
      toast.success(t(next ? 'inactive_reactivated_toast' : 'inactive_deactivated_toast', next ? 'Reactivated' : 'Moved to inactive'));
      load();
    } catch {
      toast.error(t('error'));
    }
  };
  const executeDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete(`/clients/${deleteId}`);
      toast.success(t("toast_clientTersCu"));
      load();
    } catch {
      toast.error(t("toast_eroareLaTerg"));
    } finally {
      setDeleteId(null);
    }
  };
  const filtered = clients.filter(c => matchesSearch(search, c.name, c.cui, c.address, c.contactName, c.contactEmail, c.phone)).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const activeClients = filtered.filter(isClientActive);
  const inactiveClients = filtered.filter(c => !isClientActive(c));
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const kpis = [
    { key: 'total', label: t('clients_total', 'Total clients'), value: clients.length, icon: Users },
    { key: 'rates', label: t('clients_with_rates', 'Clients with rates'), value: activeClients.filter(c => (c.rates || []).length > 0).length, color: '#f97316', icon: FileText },
    { key: 'new_month', label: t('clients_new_month', 'New this month'), value: activeClients.filter(c => c.createdAt && new Date(c.createdAt) >= monthStart).length, color: '#22c55e', icon: Calendar },
    { key: 'discount', label: t('clients_discount', 'With discount'), value: activeClients.filter(c => Number(c.discount || 0) > 0).length, color: '#6366f1', icon: Percent },
    { key: 'inactive', label: t('inactive_section_title', 'Inactive'), value: clients.filter(c => !isClientActive(c)).length, color: '#94a3b8', icon: PowerOff },
  ];
  const currentTableItems = activeClients.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const columns: Column<any>[] = [
    {
      key: 'client', label: `${t('name')} / ${t('vat_short', 'VAT')}`, width: '260px',
      render: c => (
        <div className="leading-tight min-w-0">
          <div className="font-bold text-[13px] text-text-primary truncate">{c.name}</div>
          <div className="text-[11px] text-text-secondary">{t('vat_short', 'VAT')}: {c.cui || '—'}</div>
        </div>
      ),
    },
    {
      key: 'address', label: t('address'),
      render: c => <div className="text-xs text-text-secondary max-w-[220px] truncate" title={c.address || ''}>{c.address || '—'}</div>,
    },
    {
      key: 'contact', label: t('contact') || 'Contact',
      render: c => {
        const email = c.contactEmail;
        return (
          <div className="leading-tight min-w-0" title={email || undefined}>
            <div className="text-xs font-semibold text-text-primary truncate">👤 {c.contactName || '—'}</div>
            {(c.phone || email) && (
              <div className="text-[11px] text-text-secondary truncate">
                {c.phone ? '📞 ' + c.phone : ''}{c.phone && email ? ' • ' : ''}{email ? '📧 ' + email : ''}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'terms', label: t('terms', 'Terms') || 'Terms', align: 'center',
      render: c => {
        const rates = (c.rates || []).length;
        const disc = Number(c.discount || 0);
        const terms = c.paymentTermsDays;
        if (!rates && !disc && !terms) return <span className="text-xs text-text-muted">—</span>;
        const parts: string[] = [];
        if (rates) parts.push(rates + ' ' + (rates > 1 ? t('tariffs', 'tarife') : t('tariff', 'tarif')));
        if (disc) parts.push((t('discount', 'Discount') || 'Discount') + ': ' + disc + '%');
        if (terms) parts.push(terms + ' ' + t('days', 'zile'));
        return <span className="text-xs font-semibold text-text-primary whitespace-nowrap">🏷️ {parts.join(' • ')}</span>;
      },
    },
    {
      key: 'registered', label: t('registered', 'Registered'), align: 'center',
      render: c => <span className="text-xs text-text-secondary whitespace-nowrap">{c.createdAt ? formatDate(c.createdAt) : '—'}</span>,
      hideBelow: 'md',
    },
    {
      key: 'status', label: t('status', 'Status'), align: 'center',
      render: c => <StatusBadge status={isClientActive(c) ? 'active' : 'inactive'} label={t(isClientActive(c) ? 'inactive_status_active' : 'inactive_status_inactive', isClientActive(c) ? 'Active' : 'Inactive')} />,
    },
    {
      key: 'actions', label: t('actions'), align: 'right', sticky: 'right', width: '140px',
      render: c => (
        <div className="flex items-center justify-end gap-0.5" onClick={e => e.stopPropagation()}>
          <button onClick={(e) => toggleClientActive(c, e)} className={`p-1 rounded-lg hover:bg-surface transition-colors ${isClientActive(c) ? 'text-text-secondary hover:text-amber-600' : 'text-emerald-600 hover:text-emerald-700'}`} title={t(isClientActive(c) ? 'inactive_toggle_deactivate' : 'inactive_toggle_reactivate', isClientActive(c) ? 'Move to inactive' : 'Reactivate')}><Power className="w-3.5 h-3.5" /></button>
          <button onClick={() => setSelectedClient(c)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('viewDetails', 'View Details')}><Eye className="w-3.5 h-3.5" /></button>
          <PdfLangPicker onPick={async (lang) => {
            try {
              const { blob, filename } = await generateClientPdf(c, company, { autoSave: false, lang });
              await archiveAndDownloadPdf({
                pdfBlob: blob,
                defaultFilename: filename,
                sourceType: 'client',
                sourceId: c.id,
                sourceReference: c.name || String(c.id),
              });
            } catch (err) {
              toast.error(t('error_pdf', 'Failed to generate PDF'));
            }
          }}><button className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('download_client_pdf', { name: c.name, defaultValue: 'Download client profile PDF: {{name}}' })} aria-label={t('download_client_pdf', { name: c.name, defaultValue: 'Download client profile PDF: {{name}}' })}><FileText className="w-3.5 h-3.5" aria-hidden="true" /></button></PdfLangPicker>
          <button onClick={() => setSelectedClient(c)} className="p-1 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors" title={t('edit')}><Pencil className="w-3.5 h-3.5" /></button>
          <button onClick={() => handleDelete(c.id)} className="p-1 text-text-secondary hover:text-error rounded-lg hover:bg-red-50 transition-colors" title={t('delete')}><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      ),
    },
  ];
  useShortcuts({
    'shift+n': () => {
      if (!showForm && !selectedClient) {
        setForm({ ...EMPTY_CLIENT_FORM });
        setEditId(null);
        setShowForm(true);
      }
    },
    'ctrl+s': e => {
      if (showForm) {
        handleSubmit(e);
      }
    },
    'escape': () => {
      if (showForm) {
        setShowForm(false);
      } else if (selectedClient) {
        setSelectedClient(null);
        load();
      }
    }
  });
  useTableShortcuts({
    items: currentTableItems,
    selectedIndex: selectedRowIndex,
    setSelectedIndex: setSelectedRowIndex,
    onOpen: c => setSelectedClient(c),
    onDelete: c => setDeleteId(c.id),
    isActive: !showForm && !selectedClient
  });
  return <div className="space-y-4 animate-fade-in">

      <KpiStrip dense items={kpis} />

      <ClientFormDrawer
        open={showForm}
        editId={editId}
        collab={collab}
        form={form}
        setForm={setForm}
        onClose={() => {
          setShowForm(false);
          setEditId(null);
        }}
        onSubmit={handleSubmit}
      />


      <div className="card p-0 overflow-hidden bg-card border border-border rounded-2xl shadow-sm">
        <div className="px-2.5 py-2 border-b border-border flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-1 min-w-[240px]">
            <div className="relative w-[220px] shrink-0">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-secondary" />
              <input className="input pl-8 pr-3 py-1.5 text-xs w-full" placeholder={t('search')} value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <button type="button" onClick={() => setShowExport(true)} className="p-1 hover:opacity-85 hover:scale-110 active:scale-95 transition-transform duration-150 shrink-0 cursor-pointer flex items-center justify-center" title={t('export')}>
              <ExcelIcon className="w-8 h-8" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-text-secondary whitespace-nowrap">{activeClients.length} {t('results')}</span>
            <button onClick={() => {
            setShowForm(!showForm);
            setEditId(null);
          }} className="btn-primary px-2.5 py-1.5 flex items-center gap-1.5 text-xs font-semibold">
              <Plus className="w-3.5 h-3.5" /> {t('addClient')}
            </button>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={currentTableItems}
          rowKey={(c: any) => c.id}
          minWidth="880px"
          loading={loading}
          dense
          onRowClick={(c: any) => setSelectedClient(c)}
          emptyState={
            <div className="p-16 text-center">
              <Users className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-40" />
              <h3 className="text-lg font-bold text-text-primary mb-1">{t('noData')}</h3>
              <p className="text-text-secondary">{t('noResult') || 'No clients found. Add a new one.'}</p>
            </div>
          }
        />
        <Pagination currentPage={currentPage} totalItems={activeClients.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
      </div>

      <InactiveSection count={inactiveClients.length}>
        <DataTable
          columns={columns}
          data={inactiveClients}
          rowKey={(c: any) => c.id}
          minWidth="880px"
          dense
          onRowClick={(c: any) => setSelectedClient(c)}
        />
      </InactiveSection>

      <ExportModal isOpen={showExport} onClose={() => setShowExport(false)} data={filtered} filename="Clients_HapCargo" title="Clients" sheetName="Clients" getDateField={item => item.createdAt} headers={[{
      key: 'createdAt',
      label: 'Registration Date',
      transform: val => val ? formatDate(val) : ''
    }, {
      key: 'name',
      label: 'Client Name'
    }, {
      key: 'cui',
      label: 'VAT / Tax ID'
    }, {
      key: 'address',
      label: 'Address'
    }, {
      key: 'contactName',
      label: 'Contact Person'
    }, {
      key: 'contactEmail',
      label: 'Contact Email'
    }, {
      key: 'phone',
      label: 'Phone'
    }, {
      key: 'country',
      label: 'Country'
    }, {
      key: 'paymentTermsDays',
      label: 'Payment Terms (days)'
    }, {
      key: 'discount',
      label: 'Discount (%)'
    }, {
      key: 'defaultFuelSurchargePercent',
      label: 'Fuel Surcharge (%)'
    }, {
      key: 'creditLimit',
      label: 'Credit Limit'
    }, {
      key: 'currency',
      label: 'Currency'
    }, {
      key: 'invoiceLanguage',
      label: 'Invoice Language'
    }]} />
    
      <ConfirmModal isOpen={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={executeDelete} type="danger" />

      {selectedClient && (
        <ClientDetails
          client={selectedClient}
          onBack={() => {
            setSelectedClient(null);
            load();
          }}
        />
      )}
    </div>;
}
