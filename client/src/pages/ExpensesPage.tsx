import { useSaveConfirm, useConfirm } from "../components/SaveConfirmProvider";
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../lib/api';
import { Plus, Trash2, Edit2, Upload, FileText, Loader2, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import CustomSelect from '../components/CustomSelect';
import { currencySelectOptions } from '../lib/currencyOptions';
import DateField from '../components/dashboard/DateField';
import Pagination from '../components/Pagination';
import { useShortcuts } from '../hooks/useShortcuts';
import { useTableShortcuts } from '../hooks/useTableShortcuts';
import CollabHint from '../components/collab/CollabHint';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';
const CATEGORIES = [{
  value: 'fuel',
  labelKey: 'cat_fuel'
}, {
  value: 'maintenance',
  labelKey: 'cat_maintenance'
}, {
  value: 'accounting',
  labelKey: 'cat_accounting'
}, {
  value: 'salary',
  labelKey: 'cat_salary'
}, {
  value: 'toll',
  labelKey: 'cat_toll'
}, {
  value: 'other',
  labelKey: 'cat_other'
}];
export default function ExpensesPage() {
  const confirmSave = useSaveConfirm();
  const confirm = useConfirm();
  const {
    t,
    i18n
  } = useTranslation();
  const lang = (i18n.language || 'en').slice(0, 2);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  // One colleague may already be on this expense; the strip says so and the
  // save is refused if they wrote first.
  const collab = useRecordCollaboration('Expense', editId);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [selectedRowIndex, setSelectedRowIndex] = useState(-1);
  const [form, setForm] = useState<any>({
    amount: '',
    currency: 'EUR',
    category: 'other',
    description: '',
    date: new Date().toISOString().slice(0, 10),
    receiptUrl: '',
    publicId: '',
    resourceType: '',
    cloudinaryType: '',
    format: '',
    originalFilename: '',
    truckId: '',
    tripId: '',
    supplierName: '',
    vatAmount: ''
  });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuccess, setAiSuccess] = useState(false);
  // Attribution lists: an expense belongs to a truck and/or a trip, so the
  // cost reaches the right vehicle instead of staying company-wide.
  const [trucks, setTrucks] = useState<any[]>([]);
  const [trips, setTrips] = useState<any[]>([]);
  useEffect(() => {
    load();
    api.get('/trucks').then(r => setTrucks(r.data || [])).catch(() => setTrucks([]));
    api.get('/trips').then(r => setTrips(r.data || [])).catch(() => setTrips([]));
  }, []);
  const load = async () => {
    try {
      setLoading(true);
      const res = await api.get('/expenses');
      setExpenses(res.data);
    } catch {
      toast.error(t('expenseLoadError'));
    } finally {
      setLoading(false);
    }
  };
  const resetForm = () => {
    setForm({
      amount: '',
      currency: 'EUR',
      category: 'other',
      description: '',
      date: new Date().toISOString().slice(0, 10),
      receiptUrl: '',
      publicId: '',
      resourceType: '',
      cloudinaryType: '',
      format: '',
      originalFilename: '',
      truckId: '',
      tripId: '',
      supplierName: '',
      vatAmount: ''
    });
    setEditId(null);
    setShowForm(false);
    setAiSuccess(false);
  };
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setAiLoading(true);
    setAiSuccess(false);
    const toastId = toast.loading(t('scannerTitle'));
    try {
      const res = await api.post('/expenses/upload-and-parse', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      const {
        fileUrl,
        cloudinaryMetadata,
        parsedData
      } = res.data;
      setForm(prev => {
        const newData = {
          ...prev,
          receiptUrl: fileUrl,
          ...(cloudinaryMetadata || {})
        };
        if (parsedData) {
          if (parsedData.amount) newData.amount = parsedData.amount.toString();
          if (parsedData.currency) newData.currency = parsedData.currency.toUpperCase();
          if (parsedData.description) newData.description = parsedData.description;
          if (parsedData.date) newData.date = parsedData.date;
          toast.success(t('aiScanExtracted'), {
            id: toastId
          });
          setAiSuccess(true);
        } else {
          toast.success(t('aiScanFailed'), {
            id: toastId
          });
        }
        return newData;
      });
    } catch (err) {
      toast.error(t('aiScanError'), {
        id: toastId
      });
    } finally {
      setAiLoading(false);
    }
  };
  const handleSubmit = async (e?: any) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!form.date) { toast.error(t('expenseDateRequired', 'Selectează data')); return; }
    if (!await confirmSave()) return;
    try {
      const data = {
        ...form,
        amount: Number(form.amount) || 0,
        vatAmount: form.vatAmount === '' ? null : Number(form.vatAmount),
        truckId: form.truckId || null,
        tripId: form.tripId || null,
        supplierName: form.supplierName || null
      };
      if (editId) {
        await collab.save('patch', `/expenses/${editId}`, data);
      } else {
        await api.post('/expenses', data);
      }
      toast.success(t('expenseSaved'));
      resetForm();
      load();
    } catch (err: any) {
      if (collab.captureConflict(err)) return;
      toast.error(t('saveError') || 'Eroare la salvare');
    }
  };
  const handleDelete = async (id: string) => {
    const ok = await confirm({
      type: 'danger',
      title: t('delete', 'Șterge'),
      message: t('confirmDelete', 'Ești sigur că vrei să ștergi această cheltuială?'),
      confirmText: t('delete', 'Șterge'),
      cancelText: t('cancel', 'Anulează')
    });
    if (!ok) return;
    try {
      await api.delete(`/expenses/${id}`);
      toast.success(t('expenseDeleted'));
      load();
    } catch {
      toast.error(t('saveError') || 'Eroare la stergere');
    }
  };
  const handleEdit = (exp: any) => {
    setForm({
      amount: exp.amount.toString(),
      currency: exp.currency,
      category: exp.category,
      description: exp.description || '',
      date: exp.date?.slice(0, 10) || '',
      receiptUrl: exp.receiptUrl || '',
      truckId: exp.truckId || '',
      tripId: exp.tripId || '',
      supplierName: exp.supplierName || '',
      vatAmount: exp.vatAmount ?? ''
    });
    setEditId(exp.id);
    setShowForm(true);
  };
  const getCategoryLabel = (val: string) => {
    const cat = CATEGORIES.find(c => c.value === val);
    return cat ? t(cat.labelKey) : val;
  };
  const currentTableItems = expenses.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  // Attribution labels: the expense stores the id, the list shows the plate or
  // trip number the user recognises.
  const truckLabel = (id: string | null | undefined) => {
    if (!id) return '—';
    const truck = trucks.find((tr: any) => tr.id === id);
    return truck?.plateNumber || truck?.plate_number || truck?.name || id.slice(0, 8);
  };
  const tripLabel = (id: string | null | undefined) => {
    if (!id) return '—';
    const trip = trips.find((tr: any) => tr.id === id);
    return trip?.tripNumber || trip?.number || trip?.referenceNumber || id.slice(0, 8);
  };
  useShortcuts({
    'shift+n': () => {
      if (!showForm) {
        setForm({
          date: new Date().toISOString().split('T')[0],
          category: 'fuel',
          amount: '',
          currency: 'EUR',
          description: '',
          receiptUrl: ''
        });
        setEditId(null);
        setShowForm(true);
      }
    },
    'ctrl+s': e => {
      if (showForm) handleSubmit(e);
    },
    'escape': () => {
      if (showForm) resetForm();
    }
  });
  useTableShortcuts({
    items: currentTableItems,
    selectedIndex: selectedRowIndex,
    setSelectedIndex: setSelectedRowIndex,
    onOpen: exp => handleEdit(exp),
    onDelete: exp => handleDelete(exp.id),
    isActive: !showForm
  });
  return <div className="space-y-5 animate-fade-in">

      {showForm && <div className="card animate-fade-in bg-card border border-border rounded-2xl p-6 shadow-md relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary" />
          <h3 className="text-lg font-bold text-text mb-5 text-primary border-b border-border pb-3">
            {editId ? t('save') : t('addExpense')}
          </h3>
          <CollabHint
            collab={collab}
            className="mb-3"
            onReload={() => {
              const current = expenses.find((exp: any) => exp.id === editId);
              if (current) handleEdit(current);
            }}
          />

          {/* AI Scanner Banner */}
          <div className={`mb-6 rounded-xl border-2 p-4 transition-all duration-500 ${aiSuccess ? 'bg-green-50 border-green-300' : 'bg-gradient-to-r from-primary/5 to-secondary/5 border-primary/20'}`}>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${aiSuccess ? 'bg-green-500' : 'bg-gradient-to-br from-primary to-secondary'}`}>
                  {aiLoading ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : aiSuccess ? <CheckCircle2 className="w-5 h-5 text-white" /> : <FileText className="w-5 h-5 text-white" />}
                </div>
                <div>
                  <p className="font-bold text-sm text-text">
                    {aiSuccess ? t('scannerSuccessTitle') : t('aiScanTitle')}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {aiSuccess ? t('scannerSuccessSubtitle') : t('aiScanDesc')}
                  </p>
                </div>
              </div>
              <label className={`cursor-pointer flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold border-2 transition-all ${aiLoading ? 'opacity-50 cursor-not-allowed border-border text-text-light' : aiSuccess ? 'border-green-400 text-green-700 hover:bg-green-100' : 'border-primary/40 text-primary hover:bg-primary/10'}`}>
                <input type="file" className="hidden" accept="image/*,.pdf" onChange={handleFileUpload} disabled={aiLoading} />
                <Upload className="w-4 h-4" />
                {aiLoading ? t('scannerProcessing') : aiSuccess ? t('scannerRescan') : t('aiScanUpload')}
              </label>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label font-semibold text-xs">{t('expenseAmount')}</label>
                <input type="number" step="0.01" className="input" value={form.amount} onChange={e => setForm({
              ...form,
              amount: e.target.value
            })} required />
              </div>
              <div>
                <label className="label font-semibold text-xs">{t("jsx_currency")}</label>
                <CustomSelect value={form.currency} onChange={val => setForm({
              ...form,
              currency: val
            })} options={currencySelectOptions()} />
              </div>
            </div>

            <div>
              <label className="label font-semibold text-xs">{t('expenseCategory')}</label>
              <CustomSelect value={form.category} onChange={val => setForm({
            ...form,
            category: val
          })} options={CATEGORIES.map(cat => ({
            value: cat.value,
            label: t(cat.labelKey)
          }))} />
            </div>

            <div>
              <label className="label font-semibold text-xs">{t('expenseDate')}</label>
              <DateField value={form.date} onChange={(v) => setForm({ ...form, date: v })} lang={lang} placeholder={t('date_format_hint', 'DD/MM/YYYY')} title={t('expenseDate')} />
            </div>

            <div className="lg:col-span-3">
              <label className="label font-semibold text-xs">{t('expenseDescription')}</label>
              <input type="text" className="input" value={form.description} onChange={e => setForm({
            ...form,
            description: e.target.value
          })} placeholder="e.g. Fuel, Accounting services etc..." required />
            </div>

            <div>
              <label className="label font-semibold text-xs">{t('expenseTruck', 'Camion')}</label>
              <CustomSelect value={form.truckId || ''} onChange={val => setForm({ ...form, truckId: val })} options={[
                { value: '', label: '—' },
                ...trucks.map((tr: any) => ({ value: tr.id, label: tr.plateNumber || tr.plate_number || tr.name || tr.id.slice(0, 8) })),
              ]} />
            </div>

            <div>
              <label className="label font-semibold text-xs">{t('expenseTrip', 'Cursă')}</label>
              <CustomSelect value={form.tripId || ''} onChange={val => setForm({ ...form, tripId: val })} options={[
                { value: '', label: '—' },
                ...trips.map((tr: any) => ({ value: tr.id, label: tr.tripNumber || tr.number || tr.id.slice(0, 8) })),
              ]} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label font-semibold text-xs">{t('expenseSupplier', 'Furnizor')}</label>
                <input type="text" className="input" value={form.supplierName || ''} onChange={e => setForm({ ...form, supplierName: e.target.value })} />
              </div>
              <div>
                <label className="label font-semibold text-xs">{t('expenseVat', 'TVA')}</label>
                <input type="number" step="0.01" className="input" value={form.vatAmount ?? ''} onChange={e => setForm({ ...form, vatAmount: e.target.value })} />
              </div>
            </div>

            {form.receiptUrl && <div className="lg:col-span-3 flex items-center gap-2 text-sm text-primary">
                <ImageIcon className="w-4 h-4" />
                <a href={form.receiptUrl} target="_blank" rel="noreferrer" className="hover:underline">{t('viewAttached')}</a>
              </div>}

            <div className="lg:col-span-3 flex justify-end gap-3 mt-2">
              <button type="button" onClick={resetForm} className="btn-secondary">
                {t('cancel')}
              </button>
              <button type="submit" className="btn-primary" disabled={aiLoading}>
                {t('save')}
              </button>
            </div>
          </form>
        </div>}

      <div className="card p-0 overflow-hidden bg-card border border-border rounded-2xl shadow-sm">
        <div className="p-4 border-b border-border flex items-center justify-end">
          <button onClick={() => {
          setShowForm(!showForm);
          setEditId(null);
        }} className="btn-primary flex items-center gap-2 text-sm font-semibold py-2 px-4">
            <Plus className="w-4 h-4" />
            {t('addExpense')}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-surface border-b border-border">
                <th className="table-header">{t('expenseDate')}</th>
                <th className="table-header">{t('expenseCategory')}</th>
                <th className="table-header">{t('expenseDescription')}</th>
                <th className="table-header">{t('expenseTruck', 'Camion')}</th>
                <th className="table-header">{t('expenseTrip', 'Cursă')}</th>
                <th className="table-header">{t('expenseSupplier', 'Furnizor')}</th>
                <th className="table-header">{t('expenseVat', 'TVA')}</th>
                <th className="table-header">{t('expenseAmount')}</th>
                <th className="table-header">{t('expenseDocument')}</th>
                <th className="table-header sticky right-0 z-20 bg-surface sticky-actions-cell border-l border-border">{t('expenseActions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={10} className="table-cell text-center py-10 text-text-secondary">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                </td></tr> : expenses.length === 0 ? <tr><td colSpan={10} className="table-cell text-center py-10 text-text-secondary">{t('noExpenses')}</td></tr> : currentTableItems.map((exp: any, idx: number) => <tr key={exp.id} className={`hover:bg-surface/60 transition-colors border-b border-border/50 last:border-0 cursor-pointer ${selectedRowIndex === idx ? 'bg-primary/5 ring-1 ring-inset ring-primary' : ''}`} onClick={e => {
              if ((e.target as HTMLElement).closest('button, select, input, a, .interactive-click')) return;
              handleEdit(exp);
            }}>
                  <td className="table-cell text-text-secondary font-medium">
                    {new Date(exp.date).toLocaleDateString()}
                  </td>
                  <td className="table-cell">
                    <span className="badge badge-gray text-xs uppercase font-bold">{getCategoryLabel(exp.category)}</span>
                  </td>
                  <td className="table-cell font-medium text-text">{exp.description}</td>
                  <td className="table-cell text-xs font-semibold text-text-secondary whitespace-nowrap">{truckLabel(exp.truckId)}</td>
                  <td className="table-cell text-xs font-semibold text-text-secondary whitespace-nowrap">{tripLabel(exp.tripId)}</td>
                  <td className="table-cell text-xs font-semibold text-text-secondary">{exp.supplierName || '—'}</td>
                  <td className="table-cell text-xs font-semibold text-text-secondary whitespace-nowrap">
                    {exp.vatAmount == null ? '—' : `${Number(exp.vatAmount).toFixed(2)} ${exp.currency || ''}`}
                  </td>
                  <td className="table-cell font-bold text-error">
                    -{Number(exp.amount).toFixed(2)} {exp.currency}
                  </td>
                  <td className="table-cell">
                    {exp.receiptUrl ? <a href={exp.receiptUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline flex items-center gap-1 text-sm">
                        <FileText className="w-4 h-4" /> {t('viewAttached')}
                      </a> : '—'}
                  </td>
                  <td className="table-cell sticky right-0 z-10 bg-card sticky-actions-cell border-l border-border">
                    <div className="flex items-center gap-1">
                      <button onClick={() => handleEdit(exp)} className="p-1.5 text-text-secondary hover:text-primary rounded-lg hover:bg-primary-light transition-all">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(exp.id)} className="p-1.5 text-text-secondary hover:text-error rounded-lg hover:bg-red-50 transition-all">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>)}
            </tbody>
          </table>
        </div>
        <Pagination currentPage={currentPage} totalItems={expenses.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
      </div>
    </div>;
}

