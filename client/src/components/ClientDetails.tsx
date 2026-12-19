import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Save, Plus, Trash2, Edit, FileText, Calendar, Clock, Pencil } from 'lucide-react';
import { useSettingsStore } from '../store/settingsStore';
import { generateClientPdf } from '../lib/pdfGenerator';
import { archiveAndDownloadPdf } from '../lib/pdfArchiveHelper';
import { PdfLangPicker } from './ui/PdfLangMenu';
import { useSaveConfirm, useConfirm } from './SaveConfirmProvider';
import api from '../lib/api';
import toast from 'react-hot-toast';
import AddressAutocomplete from './AddressAutocomplete';
import CustomSelect from './CustomSelect';
import { currencySelectOptions } from '../lib/currencyOptions';
import ClientPortalAccess from './ClientPortalAccess';
import InvoicesPage from '../pages/InvoicesPage';
import TripsPage from '../pages/TripsPage';
import DocumentsPage from '../pages/DocumentsPage';
import ActivityTimeline from './ActivityTimeline';
import DetailDrawer from './ui/DetailDrawer';
import type { TabDef } from './ui/DetailDrawer';
import CollabHint from './collab/CollabHint';
import { useRecordCollaboration } from '../hooks/useRecordCollaboration';

export default function ClientDetails({
  client,
  onBack,
  onUpdate
}: {
  client: any;
  onBack: () => void;
  onUpdate?: (updated: any) => void;
}) {
  const confirmSave = useSaveConfirm();
  const confirm = useConfirm();
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState('general');
  const [rates, setRates] = useState<any[]>([]);
  const [loadingRates, setLoadingRates] = useState(true);

  // View vs Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [clientData, setClientData] = useState({ ...client });
  const [generalForm, setGeneralForm] = useState({ ...client });
  const [rateForm, setRateForm] = useState<any>(null);
  const [locations, setLocations] = useState<any[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [locationForm, setLocationForm] = useState<any>(null);
  // Co-editing: who else has this client open, and whether our copy is stale.
  const collab = useRecordCollaboration('Client', client?.id || null);

  useEffect(() => {
    setClientData({ ...client });
    setGeneralForm({ ...client });
    setIsEditing(false);
  }, [client]);

  useEffect(() => {
    loadRates();
  }, [client.id]);

  const loadRates = async () => {
    setLoadingRates(true);
    try {
      const res = await api.get(`/clients/${client.id}/rates`);
      setRates(res.data);
    } catch {
      toast.error(t("toast_eroareLaIncarcare"));
    } finally {
      setLoadingRates(false);
    }
  };

  const handleSaveGeneral = async (e?: React.FormEvent) => {
    if (e && e.preventDefault) e.preventDefault();
    const isConfirmed = await confirmSave();
    if (!isConfirmed) return;
    try {
      const { rates, invoices, orders, portalUsers, company, ...updateData } = generalForm as any;
      const res = await collab.save('patch', `/clients/${clientData.id}`, updateData);
      const updated = res.data ? { ...clientData, ...res.data } : { ...clientData, ...updateData };
      setClientData(updated);
      setGeneralForm(updated);
      setIsEditing(false);
      if (onUpdate) onUpdate(updated);
      toast.success(t("toast_dateGeneraleS", "Datele generale au fost salvate cu succes"));
    } catch (err: any) {
      if (collab.captureConflict(err)) return;
      toast.error(t("toast_eroareLaSalva", "Eroare la salvare"));
    }
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const isConfirmed = await confirmSave();
    if (!isConfirmed) return;
    try {
      if (rateForm.id) {
        // The API exposes rate updates by rate id; the client segment is only
        // used when listing and creating rates.
        await api.patch(`/clients/rates/${rateForm.id}`, rateForm);
        toast.success(t("toast_tarifulAFost"));
      } else {
        await api.post(`/clients/${client.id}/rates`, rateForm);
        toast.success(t("toast_tarifulAFost"));
      }
      setRateForm(null);
      loadRates();
    } catch {
      toast.error(t("toast_eroareLaSalva"));
    }
  };

  const handleDeleteRate = async (rateId: string) => {
    const isConfirmed = await confirm({
      title: t('confirm_delete_title', 'Confirmare ștergere'),
      message: t('confirm_delete_rate_message', 'Ești sigur că vrei să ștergi acest tarif?'),
      type: 'danger'
    });
    if (!isConfirmed) return;
    try {
      await api.delete(`/clients/rates/${rateId}`);
      toast.success(t("toast_tarifulAFost1"));
      loadRates();
    } catch {
      toast.error(t("toast_eroareLaSterg"));
    }
  };

  useEffect(() => {
    if (activeTab === 'locations') {
      loadLocations();
    }
  }, [activeTab, client.id]);

  const loadLocations = async () => {
    setLoadingLocations(true);
    try {
      const res = await api.get(`/clients/${client.id}/locations`);
      setLocations(res.data);
    } catch {
      toast.error(t("toast_eroareLaIncarcare1"));
    } finally {
      setLoadingLocations(false);
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const isConfirmed = await confirmSave();
    if (!isConfirmed) return;
    try {
      if (locationForm.id) {
        await api.patch(`/clients/locations/${locationForm.id}`, locationForm);
        toast.success(t("toast_locatiaAFost"));
      } else {
        await api.post(`/clients/${client.id}/locations`, locationForm);
        toast.success(t("toast_locatiaAFost1"));
      }
      setLocationForm(null);
      loadLocations();
    } catch {
      toast.error(t("toast_eroareLaSalva"));
    }
  };

  const handleDeleteLocation = async (locationId: string) => {
    const isConfirmed = await confirm({
      title: t('confirm_delete_title', 'Confirmare ștergere'),
      message: t('confirm_delete_location_message', 'Ești sigur că vrei să ștergi această locație?'),
      type: 'danger'
    });
    if (!isConfirmed) return;
    try {
      await api.delete(`/clients/locations/${locationId}`);
      toast.success(t("toast_locatiaAFost2"));
      loadLocations();
    } catch {
      toast.error(t("toast_eroareLaSterg1"));
    }
  };

  const tabs: TabDef[] = [
    {
      key: 'general',
      label: t('tabGeneral', 'General'),
      content: !isEditing ? (
        <div className="space-y-6 max-w-4xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-text-secondary">{t('companyName', 'Companie')}</div>
              <div className="font-semibold text-text-primary text-base">{clientData.name || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('vatCui', 'CUI / CIF')}</div>
              <div className="font-semibold text-text-primary">{clientData.cui || '—'}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-xs text-text-secondary">{t('address', 'Adresă')}</div>
              <div className="font-semibold text-text-primary">{clientData.address || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('contactName', 'Persoană contact')}</div>
              <div className="font-semibold text-text-primary">{clientData.contactName || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('contactEmail', 'Email contact')}</div>
              <div className="font-semibold text-text-primary">{clientData.contactEmail || clientData.email || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('phone', 'Telefon')}</div>
              <div className="font-semibold text-text-primary">{clientData.phone || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('country', 'Țară')}</div>
              <div className="font-semibold text-text-primary">{clientData.country || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('paymentTermsDays', 'Termen plată (zile)')}</div>
              <div className="font-semibold text-text-primary">{clientData.paymentTermsDays ?? 30} {t('days', 'zile')}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('discount', 'Discount')}</div>
              <div className="font-semibold text-text-primary">{Number(clientData.discount || 0)}%</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('defaultFuelSurcharge', 'Suprataxă combustibil')}</div>
              <div className="font-semibold text-text-primary">{clientData.defaultFuelSurchargePercent ?? 0}%</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('creditLimitEur', 'Limită credit')}</div>
              <div className="font-semibold text-text-primary">€{Number(clientData.creditLimit || 0).toLocaleString()}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('defaultCurrency', 'Monedă implicită')}</div>
              <div className="font-semibold text-text-primary">{clientData.currency || 'EUR'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('preferredInvoiceLanguage', 'Limbă facturare preferată')}</div>
              <div className="font-semibold text-text-primary uppercase">{clientData.invoiceLanguage || 'en'}</div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t('status', 'Status')}</div>
              <div className={`font-semibold ${clientData.isActive === false ? 'text-red-600' : 'text-emerald-600'}`}>
                {clientData.isActive === false ? t('inactive_status_inactive', 'Inactive') : t('inactive_status_active', 'Active')}
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-border/60 grid grid-cols-2 gap-3 text-xs text-text-secondary col-span-1 sm:col-span-2">
              <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
                <div className="p-1.5 bg-primary/10 rounded-lg text-primary mt-0.5 shrink-0">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('created_at', 'Created')}</div>
                  <div className="font-semibold text-text-primary mt-0.5">{clientData.createdAt ? new Date(clientData.createdAt).toLocaleDateString(i18n.language || 'en-GB') : '—'}</div>
                </div>
              </div>
              <div className="flex items-start gap-2 bg-surface/30 p-2.5 rounded-xl border border-border/40">
                <div className="p-1.5 bg-blue-100 dark:bg-blue-950/40 rounded-lg text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-text-secondary tracking-wider">{t('last_updated', 'Last updated')}</div>
                  <div className="font-semibold text-text-primary mt-0.5">{clientData.updatedAt ? new Date(clientData.updatedAt).toLocaleDateString(i18n.language || 'en-GB') : '—'}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-border">
            <ActivityTimeline
              entityType="Client"
              entityId={clientData.id}
              createdAt={clientData.createdAt}
              createdBy={clientData.createdBy?.name || clientData.createdBy?.email}
              updatedAt={clientData.updatedAt}
              updatedBy={clientData.updatedBy?.name || clientData.updatedBy?.email}
            />
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveGeneral} className="space-y-6 max-w-4xl">
          <CollabHint
            collab={collab}
            onReload={() => {
              setGeneralForm({ ...client });
              setClientData({ ...client });
            }}
            className="w-fit"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('companyName')}</label>
              <input className="input" value={generalForm.name} onChange={e => setGeneralForm({ ...generalForm, name: e.target.value })} required />
            </div>
            <div>
              <label className="label">{t('vatCui')}</label>
              <input className="input" value={generalForm.cui} onChange={e => setGeneralForm({ ...generalForm, cui: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className="label">{t('address')}</label>
              <AddressAutocomplete value={generalForm.address || ''} onChange={val => setGeneralForm({ ...generalForm, address: val })} placeholder="Street, No., Building..." />
            </div>
            <div>
              <label className="label">{t('contactName')}</label>
              <input className="input" value={generalForm.contactName} onChange={e => setGeneralForm({ ...generalForm, contactName: e.target.value })} />
            </div>
            <div>
              <label className="label">{t('contactEmail')}</label>
              <input className="input" value={generalForm.contactEmail} onChange={e => setGeneralForm({ ...generalForm, contactEmail: e.target.value })} />
            </div>
            <div>
              <label className="label">{t('phone', 'Telefon')}</label>
              <input className="input" value={generalForm.phone || ''} onChange={e => setGeneralForm({ ...generalForm, phone: e.target.value })} />
            </div>
            <div>
              <label className="label">{t('country', 'Țară')}</label>
              <input className="input" value={generalForm.country || ''} onChange={e => setGeneralForm({ ...generalForm, country: e.target.value })} placeholder="RO, NL, DE..." />
            </div>
            <div>
              <label className="label">{t('paymentTermsDays')}</label>
              <input type="number" className="input" value={generalForm.paymentTermsDays || 30} onChange={e => setGeneralForm({ ...generalForm, paymentTermsDays: parseInt(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="label">{t('discount', 'Discount (%)')}</label>
              <input type="number" step="0.1" className="input" value={generalForm.discount || 0} onChange={e => setGeneralForm({ ...generalForm, discount: parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="label">{t('defaultFuelSurcharge')}</label>
              <input type="number" step="0.1" className="input" value={generalForm.defaultFuelSurchargePercent || 0} onChange={e => setGeneralForm({ ...generalForm, defaultFuelSurchargePercent: parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="label">{t('creditLimitEur')}</label>
              <input type="number" className="input" value={generalForm.creditLimit || 0} onChange={e => setGeneralForm({ ...generalForm, creditLimit: parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="label">{t('defaultCurrency')}</label>
              <CustomSelect value={generalForm.currency || 'EUR'} onChange={val => setGeneralForm({ ...generalForm, currency: val })} options={currencySelectOptions()} />
            </div>
            <div>
              <label className="label">{t('preferredInvoiceLanguage')}</label>
              <CustomSelect value={generalForm.invoiceLanguage || 'en'} onChange={val => setGeneralForm({ ...generalForm, invoiceLanguage: val })} options={[{ value: 'en', label: 'English' }, { value: 'nl', label: 'Dutch' }, { value: 'ro', label: 'Romanian' }, { value: 'de', label: 'German' }, { value: 'fr', label: 'French' }]} />
            </div>
            <div>
              <label className="label">{t('status', 'Status')}</label>
              <CustomSelect
                value={generalForm.isActive === false ? 'inactive' : 'active'}
                onChange={val => setGeneralForm({ ...generalForm, isActive: val === 'active' })}
                options={[
                  { value: 'active', label: t('inactive_status_active', 'Active') },
                  { value: 'inactive', label: t('inactive_status_inactive', 'Inactive') },
                ]}
              />
            </div>
          </div>
        </form>
      ),
    },
    {
      key: 'portal',
      label: t('tabPortal', 'Portal'),
      content: <ClientPortalAccess clientId={client.id} />,
    },
    {
      key: 'rates',
      label: t('tabRates', 'Tarife'),
      badge: rates.length,
      content: (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">{t('clientRatesTitle')}</h3>
            <button onClick={() => setRateForm({
              rateName: '',
              originCity: '',
              destinationCity: '',
              basePrice: 0,
              fuelSurchargePercent: generalForm.defaultFuelSurchargePercent || 0,
              tollIncluded: false,
              currency: 'EUR',
              priceType: 'fixed'
            })} className="btn-primary py-2 px-4 flex items-center gap-2 text-sm">
              <Plus className="w-4 h-4" /> {t('addRate')}
            </button>
          </div>

          {rateForm && (
            <form onSubmit={handleSaveRate} className="bg-surface p-5 rounded-xl border border-border grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <h4 className="font-bold text-primary mb-2">{rateForm.id ? t('editRate') : t('addRate')}</h4>
              </div>
              <div>
                <label className="label text-xs">{t('rateName')}</label>
                <input className="input" value={rateForm.rateName} onChange={e => setRateForm({ ...rateForm, rateName: e.target.value })} />
              </div>
              <div>
                <label className="label text-xs">{t('originCity')}</label>
                <AddressAutocomplete value={rateForm.originCity || ''} onChange={val => setRateForm({ ...rateForm, originCity: val })} />
              </div>
              <div>
                <label className="label text-xs">{t('destinationCity')}</label>
                <AddressAutocomplete value={rateForm.destinationCity || ''} onChange={val => setRateForm({ ...rateForm, destinationCity: val })} />
              </div>
              <div>
                <label className="label text-xs">{t('basePrice')}</label>
                <input type="number" step="0.01" className="input" value={rateForm.basePrice} onChange={e => setRateForm({ ...rateForm, basePrice: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="label text-xs">{t('fuelSurchargePercent')}</label>
                <input type="number" step="0.1" className="input" value={rateForm.fuelSurchargePercent} onChange={e => setRateForm({ ...rateForm, fuelSurchargePercent: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="label text-xs">{t('tollIncluded')}</label>
                <CustomSelect value={rateForm.tollIncluded ? 'true' : 'false'} onChange={val => setRateForm({ ...rateForm, tollIncluded: val === 'true' })} options={[{ value: 'true', label: 'YES' }, { value: 'false', label: 'NO' }]} />
              </div>
              <div className="md:col-span-3 flex items-center gap-3 mt-2">
                <button type="submit" className="btn-primary py-2 px-6">{t('saveRate')}</button>
                <button type="button" onClick={() => setRateForm(null)} className="btn-secondary py-2 px-6">{t('cancel')}</button>
              </div>
            </form>
          )}

          {loadingRates ? <p className="text-text-secondary py-4">...</p> : rates.length === 0 ? <p className="text-text-secondary py-4">{t('noRates')}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface border-b border-border">
                    <th className="table-header">{t('rateName')}</th>
                    <th className="table-header">{t('route')}</th>
                    <th className="table-header">{t('basePrice')}</th>
                    <th className="table-header">{t('fuelSurcharge')}</th>
                    <th className="table-header">{t('tollIncluded')}</th>
                    <th className="table-header">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rates.map(r => (
                    <tr key={r.id} className="border-b border-border hover:bg-surface/50">
                      <td className="p-3 font-semibold text-primary">{r.rateName}</td>
                      <td className="p-3">{r.originCity} &rarr; {r.destinationCity}</td>
                      <td className="p-3 font-bold text-success">€{r.basePrice}</td>
                      <td className="p-3">{r.fuelSurchargePercent}%</td>
                      <td className="p-3">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${r.tollIncluded ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                          {r.tollIncluded ? 'YES' : 'NO'}
                        </span>
                      </td>
                      <td className="p-3 flex justify-end gap-2">
                        <button onClick={() => setRateForm(r)} className="p-1.5 text-text-secondary hover:text-primary rounded-lg hover:bg-primary/10 transition-colors">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDeleteRate(r.id)} className="p-1.5 text-text-secondary hover:text-error rounded-lg hover:bg-red-50 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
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
    {
      key: 'locations',
      label: t('tabLocations', 'Locații'),
      badge: locations.length,
      content: (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">{t('clientLocationsTitle')}</h3>
            <button onClick={() => setLocationForm({
              name: '',
              address: '',
              country: '',
              latitude: '',
              longitude: '',
              contactPerson: '',
              phone: '',
              timeZone: ''
            })} className="btn-primary py-2 px-4 flex items-center gap-2 text-sm">
              <Plus className="w-4 h-4" /> {t('addLocation')}
            </button>
          </div>

          {locationForm && (
            <form onSubmit={handleSaveLocation} className="bg-surface p-5 rounded-xl border border-border grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <h4 className="font-bold text-primary mb-2">{locationForm.id ? t('editLocation') : t('addLocation')}</h4>
              </div>
              <div>
                <label className="label text-xs">{t('locationName')}</label>
                <input className="input" value={locationForm.name} onChange={e => setLocationForm({ ...locationForm, name: e.target.value })} />
              </div>
              <div>
                <label className="label text-xs">{t('address')}</label>
                <AddressAutocomplete value={locationForm.address || ''} onChange={val => setLocationForm({ ...locationForm, address: val })} />
              </div>
              <div>
                <label className="label text-xs">{t('country')}</label>
                <input className="input" value={locationForm.country} onChange={e => setLocationForm({ ...locationForm, country: e.target.value })} placeholder="RO, DE, NL..." />
              </div>
              <div>
                <label className="label text-xs">{t('contactName')}</label>
                <input className="input" value={locationForm.contactPerson} onChange={e => setLocationForm({ ...locationForm, contactPerson: e.target.value })} />
              </div>
              <div>
                <label className="label text-xs">{t('phone')}</label>
                <input className="input" value={locationForm.phone} onChange={e => setLocationForm({ ...locationForm, phone: e.target.value })} />
              </div>
              <div>
                <label className="label text-xs">{t('timeZone')}</label>
                <input className="input" value={locationForm.timeZone} onChange={e => setLocationForm({ ...locationForm, timeZone: e.target.value })} placeholder="Europe/Amsterdam" />
              </div>
              <div className="md:col-span-3 flex items-center gap-3 mt-2">
                <button type="submit" className="btn-primary py-2 px-6">{t('saveLocation')}</button>
                <button type="button" onClick={() => setLocationForm(null)} className="btn-secondary py-2 px-6">{t('cancel')}</button>
              </div>
            </form>
          )}

          {loadingLocations ? <p className="text-text-secondary py-4">...</p> : locations.length === 0 ? <p className="text-text-secondary py-4">{t('noLocations')}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface border-b border-border">
                    <th className="table-header">{t('locationName')}</th>
                    <th className="table-header">{t('address')}</th>
                    <th className="table-header">{t('country')}</th>
                    <th className="table-header">{t('contactName')}</th>
                    <th className="table-header">{t('phone')}</th>
                    <th className="table-header">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {locations.map(l => (
                    <tr key={l.id} className="border-b border-border hover:bg-surface/50">
                      <td className="p-3 font-semibold text-primary">{l.name}</td>
                      <td className="p-3">{l.address}</td>
                      <td className="p-3">{l.country || '—'}</td>
                      <td className="p-3">{l.contactPerson || '—'}</td>
                      <td className="p-3">{l.phone || '—'}</td>
                      <td className="p-3 flex justify-end gap-2">
                        <button onClick={() => setLocationForm(l)} className="p-1.5 text-text-secondary hover:text-primary rounded-lg hover:bg-surface transition-colors">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDeleteLocation(l.id)} className="p-1.5 text-text-secondary hover:text-error rounded-lg hover:bg-red-50 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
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
    {
      key: 'invoices',
      label: t('tabInvoices', 'Facturi'),
      content: (
        <div className="py-2">
          <InvoicesPage embeddedClientId={client.id} />
        </div>
      ),
    },
    {
      key: 'trips',
      label: t('tabTrips', 'Curse'),
      content: (
        <div className="py-2">
          <TripsPage embeddedClientId={client.id} />
        </div>
      ),
    },
    {
      key: 'documents',
      label: t('tabDocuments', 'Documente'),
      content: (
        <div className="py-2">
          <DocumentsPage embeddedClientId={client.id} />
        </div>
      ),
    },
  ];

  return (
    <DetailDrawer
      open
      onClose={onBack}
      title={
        <span className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-primary" />
          {client.name || 'Client'}
        </span>
      }
      subtitle={`${client.cui ? `CUI: ${client.cui} · ` : ''}${client.contactEmail || client.email || client.phone || ''}`}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      footer={
        <div className="flex items-center gap-2 justify-end w-full">
          {!isEditing ? (
            <>
              <PdfLangPicker onPick={async (lang) => {
                const company = useSettingsStore.getState().company;
                try {
                  const { blob, filename } = await generateClientPdf(clientData, company, { autoSave: false, lang });
                  await archiveAndDownloadPdf({
                    pdfBlob: blob,
                    defaultFilename: filename,
                    sourceType: 'client',
                    sourceId: clientData.id,
                    sourceReference: clientData.name || String(clientData.id),
                  });
                } catch {
                  toast.error(t('error_pdf', 'Failed to generate PDF'));
                }
              }}>
                <button
                  type="button"
                  className="btn-secondary flex items-center gap-1.5 text-sm"
                  title={t('download_client_pdf', { name: clientData.name, defaultValue: 'Download client profile PDF: {{name}}' })}
                >
                  <FileText className="w-4 h-4" />{t('pdf', 'PDF')}
                </button>
              </PdfLangPicker>
              <button
                type="button"
                onClick={() => {
                  setGeneralForm({ ...clientData });
                  setIsEditing(true);
                  setActiveTab('general');
                }}
                className="btn-secondary text-sm flex items-center gap-1.5"
              >
                <Pencil className="w-4 h-4" />{t('edit', 'Editează')}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="btn-secondary text-sm"
              >
                {t('close', 'Închide')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setGeneralForm({ ...clientData });
                  setIsEditing(false);
                }}
                className="btn-secondary text-sm"
              >
                {t('cancel', 'Anulează')}
              </button>
              <button
                type="button"
                onClick={handleSaveGeneral}
                className="btn-primary text-sm flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />{t('save', 'Salvează')}
              </button>
            </>
          )}
        </div>
      }
    />
  );
}
