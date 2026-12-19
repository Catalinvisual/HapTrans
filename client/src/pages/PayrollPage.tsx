import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, FileText, Calculator, Wallet, Banknote, Coins, Landmark, Users } from 'lucide-react';
import api from '../lib/api';
import { isEditConflict, saveRecord } from '../lib/recordCollab';
import toast from 'react-hot-toast';

import CustomSelect from '../components/CustomSelect';
import { generatePayrollPdf } from '../lib/payrollPdfGenerator';
import { PdfLangPicker } from '../components/ui/PdfLangMenu';
import { fixedTranslator } from '../lib/pdfLang';
import type { PdfLang } from '../lib/pdfLang';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { matchesSearch } from '../lib/search';
import Pagination from '../components/Pagination';
import KpiStrip from '../components/ui/KpiStrip';
import DataTable from '../components/ui/DataTable';
import { fmtMoney, fmtNumber } from '../lib/format';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export default function PayrollPage() {

  const {
    t,
    i18n
  } = useTranslation();
  const months = MONTHS.map(m => t(`month_${m.toLowerCase()}`, m));
  const [payrolls, setPayrolls] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const loadPayrolls = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/payrolls?month=${selectedMonth}&year=${selectedYear}`);
      setPayrolls(res.data);
    } catch (err) {
      toast.error(t('errLoadPayrolls'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (i18n.language) {
      loadPayrolls();
    }
  }, [selectedMonth, selectedYear, i18n.language, t]);
  const handleGenerate = async () => {
    const loadingToast = toast.loading(t('toast_calcPayrolls'));
    try {
      await api.post('/payrolls/generate', {
        month: selectedMonth,
        year: selectedYear
      });
      toast.success(t('toast_calcSuccess'), {
        id: loadingToast
      });
      loadPayrolls();
    } catch (err) {
      toast.error(t('errGenPayrolls'), {
        id: loadingToast
      });
    }
  };
  const handleUpdate = async (id: string, field: string, value: any) => {
    try {
      // The row version tells the user when a colleague already changed this
      // payroll, instead of overwriting that change.
      await saveRecord('patch', `/payrolls/${id}`, {
        [field]: value
      }, { entityType: 'Payroll', entityId: id });
      toast.success(t('toast_updateSuccess'));
      loadPayrolls();
    } catch (err: any) {
      if (isEditConflict(err)) {
        toast.error(t('collab_conflict', '{{name}} saved it first', {
          name: err?.response?.data?.lastEditedBy || t('collab_colleague', 'A colleague'),
        }));
        return;
      }
      toast.error(t('errUpdate'));
    }
  };
  const handleDownloadPdf = async (p: any, lang?: PdfLang) => {
    try {
      const { blob, filename } = await generatePayrollPdf(p, fixedTranslator(lang), lang);
      await archiveAndDownloadPdf({
        pdfBlob: blob,
        defaultFilename: filename,
        sourceType: 'payroll',
        sourceId: p.id,
        sourceReference: p.user?.name ? `${p.user.name}_${p.year}_${p.month}` : String(p.id),
      });
    } catch (err) {
      toast.error(t('errGenerate', 'Eroare generare PDF'));
    }
  };
  const filtered = payrolls.filter(p => matchesSearch(search, p.user?.name));

  const totalNet = payrolls.reduce((s: number, p: any) => s + Number(p.totalNetToPay || 0), 0);
  const totalBrut = payrolls.reduce((s: number, p: any) => s + Number(p.grossSalary || 0), 0);
  const totalDiurne = payrolls.reduce((s: number, p: any) => s + Number(p.totalAllowance || 0), 0);
  const totalTaxe = payrolls.reduce((s: number, p: any) => s + Number(p.taxAmount || 0), 0);

  const statusOptions = [
    { value: 'draft', label: t('payroll_draft', 'Draft'), color: '#94A3B8' },
    { value: 'paid', label: t('payroll_paid', 'Plătit'), color: '#10B981' },
    { value: 'sent', label: t('payroll_sent', 'Trimis'), color: '#6366F1' },
  ];

  const paged = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return <div className="space-y-5 animate-fade-in">
      <KpiStrip items={[
        { key: 'net', label: t('payroll_totalNet'), value: fmtMoney(totalNet), icon: Wallet, color: 'text-success' },
        { key: 'brut', label: t('payroll_gross'), value: fmtMoney(totalBrut), icon: Banknote },
        { key: 'diurne', label: t('payroll_totalDiurnes', 'Total Diurne'), value: fmtMoney(totalDiurne), icon: Coins },
        { key: 'taxe', label: t('payroll_tax'), value: fmtMoney(totalTaxe), icon: Landmark },
        { key: 'angajati', label: t('payroll_employees', 'Angajați'), value: fmtNumber(payrolls.length), icon: Users },
      ]} dense />

      <div className="card flex items-center gap-2 px-3 py-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px] max-w-[240px] shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-secondary" />
          <input className="input !pl-8 !py-1.5 !text-xs h-8 w-full" placeholder={t('searchEmployee')} value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        <div className="flex items-center gap-1 bg-surface/60 border border-border rounded-lg px-1.5 py-1 shrink-0">
          <span className="text-[10px] font-bold uppercase text-text-secondary px-1">{t("jsx_luna")}</span>
          <CustomSelect size="sm" className="w-24" value={String(selectedMonth)} onChange={val => setSelectedMonth(Number(val))} options={months.map((m, i) => ({
            value: String(i + 1),
            label: m
          }))} />
          <CustomSelect size="sm" className="w-20" value={String(selectedYear)} onChange={val => setSelectedYear(Number(val))} options={[2024, 2025, 2026, 2027].map(y => ({
            value: String(y),
            label: String(y)
          }))} />
        </div>

        <span className="hidden xl:inline-flex text-[10px] font-bold text-text-secondary uppercase bg-surface px-2 py-1.5 rounded-lg border border-border/50 shrink-0">
          {filtered.length} {t('records')}
        </span>

        <div className="flex-1" />

        <button onClick={handleGenerate} className="btn-primary !py-1.5 !px-3 text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-md shadow-primary/20">
          <Calculator className="w-4 h-4" /> {t('generatePayroll')}
        </button>
      </div>

      <div className="card !p-0 overflow-hidden">
        <DataTable
          dense
          minWidth="1040px"
          loading={loading}
          rowKey={(p: any) => p.id}
          data={paged}
          emptyState={payrolls.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
              <div className="w-14 h-14 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mb-4">
                <Calculator className="w-7 h-7" />
              </div>
              <h3 className="text-[15px] font-black text-text mb-1.5">{t('noPayrollData')}</h3>
              <p className="text-xs text-text-secondary leading-relaxed mb-5">{months[selectedMonth - 1]} {selectedYear}</p>
              <button onClick={handleGenerate} className="btn-primary !px-4 !py-2 text-xs font-bold flex items-center gap-1.5 shadow-md shadow-primary/20">
                <Calculator className="w-4 h-4" /> {t('generatePayroll')}
              </button>
            </div>
          ) : (
            <div className="p-12 text-center text-sm text-text-secondary">{t('noResults')}</div>
          )}
          columns={[
            { key: 'employee', label: t('employee'), align: 'left', render: (p: any) => (
              <div>
                <p className="font-bold text-[13px] text-text truncate">{p.user?.name || '-'}</p>
                <p className="text-[10px] font-normal text-text-secondary mt-0.5">{t('payroll_holiday')}: {fmtMoney(p.holidayAllowance)}</p>
              </div>
            ) },
            { key: 'gross', label: t('payroll_baseSalary', 'SALARIU BAZĂ'), align: 'right', render: (p: any) => (
              <div>
                <p className="font-semibold text-[12.5px] text-text">{fmtMoney(p.grossSalary)}</p>
                <p className="text-[10px] text-text-secondary mt-0.5">{t('payroll_taxes', 'Taxe: ')}<span className="text-error">-{fmtMoney(p.taxAmount)}</span>{t('payroll_netBase', ' • Net bază: ')}<span className="text-success">{fmtMoney(p.netSalary)}</span></p>
              </div>
            ) },
            { key: 'days', label: t('payroll_daysAndAllowance', 'ZILE & DIURNĂ'), align: 'right', render: (p: any) => (
              <div>
                <p className="font-semibold text-[12.5px] text-text">{p.daysWorked} {t('days')} <span className="text-[10px] text-text-secondary">@ {fmtMoney(p.dailyAllowance)}/{t('day')}</span></p>
                <p className="text-[10px] font-semibold text-primary mt-0.5">{t('payroll_allowance', 'Diurnă: ')}{fmtMoney(p.totalAllowance)}</p>
              </div>
            ) },
            { key: 'adjust', label: t('payroll_adjustments', 'AJUSTĂRI'), align: 'right', render: (p: any) => (
              <div className="flex items-center justify-end gap-1.5">
                <input type="number" className="input !w-[70px] !py-1 !px-2 !text-xs text-right border-success/30 focus:border-success focus:ring-success/20 bg-success/5" placeholder={t('payroll_bonusPlaceholder', '+bonus')} defaultValue={p.bonuses || ''} title={t('bonuses')} onBlur={e => handleUpdate(p.id, 'bonuses', Number(e.target.value) || 0)} />
                <input type="number" className="input !w-[70px] !py-1 !px-2 !text-xs text-right border-error/30 focus:border-error focus:ring-error/20 bg-error/5" placeholder={t('payroll_deductionPlaceholder', '-reținere')} defaultValue={p.deductions || ''} title={t('deductions')} onBlur={e => handleUpdate(p.id, 'deductions', Number(e.target.value) || 0)} />
              </div>
            ) },
            { key: 'totalNet', label: t('payroll_totalNetToPay', 'TOTAL NET DE PLATĂ'), align: 'right', render: (p: any) => (
              <span className="inline-block font-black text-[14px] text-success whitespace-nowrap">{fmtMoney(p.totalNetToPay)}</span>
            ) },
            { key: 'actions', label: t('status') + ' & ' + t('actions'), align: 'right', sticky: 'right', width: '150px', render: (p: any) => (
              <div className="flex items-center justify-end gap-1">
                <CustomSelect size="sm" className="w-24" value={p.status} onChange={val => handleUpdate(p.id, 'status', val)} options={statusOptions} />
                <PdfLangPicker onPick={(lang) => handleDownloadPdf(p, lang)}>
                  <button className="p-1.5 text-text-secondary hover:text-primary hover:bg-primary-light rounded-md transition-colors" title={t('download_payslip_for', { name: p.user?.name || '', defaultValue: 'Download payslip for {{name}}' })} aria-label={t('download_payslip_for', { name: p.user?.name || '', defaultValue: 'Download payslip for {{name}}' })}>
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </button>
                </PdfLangPicker>
              </div>
            ) },
          ]}
        />
        <Pagination currentPage={currentPage} totalItems={filtered.length} itemsPerPage={itemsPerPage} onPageChange={setCurrentPage} onItemsPerPageChange={setItemsPerPage} />
      </div>
    </div>;
}