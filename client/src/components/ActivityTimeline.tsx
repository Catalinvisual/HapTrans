import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, ChevronDown, ArrowRight, History } from 'lucide-react';
import api from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { canSeeFinancials } from '../lib/navPermissions';

/** Cost, margin and profit changes belong to the Financial page only. */
const FINANCIAL_FIELDS = new Set([
  'estimatedCost',
  'estimatedProfit',
  'estimatedCostBreakdown',
  'totalCost',
  'profit',
  'profitMargin',
  'margin',
  'revenue',
  'tollCost',
  'basePrice',
]);

export default function ActivityTimeline({
  entityType,
  entityId,
  createdAt,
  createdBy,
  updatedAt,
  updatedBy,
  relatedTripId,
}: {
  entityType: string;
  entityId: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  relatedTripId?: string;
}) {
  const { t, i18n } = useTranslation();
  const showFinancials = canSeeFinancials(useAuthStore((state) => state.user));
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    if (!entityId || !entityType) return;
    let cancelled = false;
    const load = (initial: boolean) => {
      if (initial) setLoading(true);
      const requests = [api.get(`/action-logs/${entityType}/${entityId}`)];
      // The order timeline must also show stages stored on its trip. The API
      // aggregates them, but fetching the trip directly keeps older links and
      // already deployed backends working.
      if (relatedTripId) {
        requests.push(api.get(`/action-logs/Trip/${relatedTripId}`).catch(() => ({ data: [] } as any)));
      }
      Promise.all(requests)
        .then(responses => {
          if (cancelled) return;
          const merged = new Map<string, any>();
          responses.forEach(res => (res.data || []).forEach((log: any) => merged.set(String(log.id), log)));
          const all = [...merged.values()];
          const orderLogs = all.filter((log: any) => log.entityType === 'Order');
          // A status change is mirrored on the order and kept on the trip.
          // Show one copy when both requests return it.
          const visible = all.filter((log: any) => {
            if (log.entityType !== 'Trip') return true;
            if (!['STATUS_CHANGED', 'POD_SAVED', 'QUANTITIES_UPDATED'].includes(log.action)) return true;
            const at = new Date(log.createdAt).getTime();
            return !orderLogs.some((orderLog: any) => {
              if (orderLog.action !== log.action) return false;
              if (String(orderLog.details?.tripId || '') !== String(log.entityId)) return false;
              if (Math.abs(new Date(orderLog.createdAt).getTime() - at) >= 15000) return false;
              if (log.details?.newStatus && orderLog.details?.newStatus !== log.details.newStatus) return false;
              if (log.details?.stopId && String(orderLog.details?.stopId || '') !== String(log.details.stopId)) return false;
              if (log.details?.taskId && String(orderLog.details?.taskId || '') !== String(log.details.taskId)) return false;
              return true;
            });
          });
          setLogs(visible.sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
          ));
        })
        .catch(() => { if (initial && !cancelled) setError(true); })
        .finally(() => { if (initial && !cancelled) setLoading(false); });
    };
    setError(false);
    load(true);
    // Driver actions arrive continuously; refresh so the timeline does not
    // keep showing an outdated stage until the page is reloaded.
    const timer = setInterval(() => load(false), 20000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [entityId, entityType, relatedTripId]);

  const fieldLabels: Record<string, string> = {
    // Orders / Invoices / Financial
    price: t('price', 'Preț'),
    currency: t('currency', 'Monedă'),
    status: t('status', 'Status'),
    priority: t('priority', 'Prioritate'),
    transportType: t('transport_type', 'Tip transport'),
    estimatedCost: t('est_cost', 'Cost estimat'),
    estimatedProfit: t('est_profit', 'Profit estimat'),
    distanceKm: t('distance', 'Distanță'),
    distance: t('distance', 'Distanță'),
    client: t('client', 'Client'),
    clientId: t('client', 'Client'),
    route: t('route', 'Traseu'),
    cargoItems: t('cargo', 'Marfă'),
    equipmentRequirements: t('equipment', 'Echipament'),
    orderNumber: t('order_number', 'Număr comandă'),
    internalReference: t('internal_reference', 'Ref. internă'),
    customerReference: t('customer_reference', 'Ref. client'),
    loadingReference: t('loading_reference', 'Ref. încărcare'),
    unloadingReference: t('unloading_reference', 'Ref. descărcare'),
    contactPerson: t('contact_person', 'Persoană contact'),
    contactPhone: t('contact_phone', 'Telefon contact'),
    pickupContact: t('pickup_contact', 'Persoană contact încărcare'),
    pickupPhone: t('pickup_phone', 'Telefon încărcare'),
    deliveryContact: t('delivery_contact', 'Persoană contact descărcare'),
    deliveryPhone: t('delivery_phone', 'Telefon descărcare'),
    notes: t('notes', 'Notițe'),
    stops: t('stops', 'Opriri'),
    pickupDate: t('pickup_date_time', 'Dată / Oră încărcare'),
    deliveryDate: t('delivery_date_time', 'Dată / Oră descărcare'),
    pickupAddress: t('pickup_address', 'Adresă încărcare'),
    deliveryAddress: t('delivery_address', 'Adresă descărcare'),
    total: t('total', 'Total'),
    invoiceNumber: t('invoiceNumber', 'Număr factură'),
    issueDate: t('issueDate', 'Data emiterii'),
    dueDate: t('dueDate', 'Data scadenței'),

    // Trucks / Trailers / Fleet
    plateNumber: t('plateNumber', 'Număr înmatriculare'),
    truck: t('truck', 'Camion'),
    truckId: t('truck', 'Camion'),
    trailer: t('trailer', 'Semiremorcă'),
    trailerId: t('trailer', 'Semiremorcă'),
    driver: t('driver', 'Șofer'),
    driverId: t('driver', 'Șofer'),
    make: t('make', 'Marcă'),
    model: t('model', 'Model'),
    vin: t('vin', 'VIN'),
    type: t('type', 'Tip'),
    year: t('year', 'An fabricație'),
    payloadCapacity: t('payload', 'Sarcină utilă'),
    payloadCapacityWeight: t('payload', 'Sarcină utilă (kg)'),
    payloadCapacityPallets: t('maxPallets', 'Paleți'),
    maxLdm: t('maxLdm', 'Max LDM'),
    maxVolumeCbm: t('maxVolumeCbm', 'Volum m³'),
    apkExpiry: t('next_service', 'Următoarea revizie'),
    next_service: t('next_service', 'Următoarea revizie'),
    fuelConsumption: t('fuel_consumption', 'Consum'),
    tollCost: t('tolls', 'Taxe drum'),

    // Trips
    tripNumber: t('tripNumber', 'Număr cursă'),
    dispatcher: t('dispatcher', 'Dispecer'),
    carrierName: t('carrier', 'Cărăuș'),
    plannedDeparture: t('planned_departure', 'Plecare planificată'),
    plannedArrival: t('planned_arrival', 'Sosire planificată'),
    actualDeparture: t('actual_departure', 'Plecare reală'),
    actualArrival: t('actual_arrival', 'Sosire reală'),

    // Drivers / Users / Clients
    name: t('name', 'Nume'),
    email: t('email', 'Email'),
    phone: t('phone', 'Telefon'),
    address: t('address', 'Adresă'),
    city: t('city', 'Oraș'),
    country: t('country', 'Țară'),
    cui: t('vatCui', 'CUI / CIF'),
    paymentTermsDays: t('paymentTermsDays', 'Termen plată (zile)'),
    licenseNumber: t('licenseNumber', 'Permis conducere'),
    licenseExpiry: t('expLicense', 'Expirare permis'),
    medicalExpiry: t('expMedical', 'Expirare fișă medicală'),
    tachoCardExpiry: t('expTacho', 'Expirare card tahograf'),
    expiryDate: t('expiry_date', 'Data expirării'),
  };

  const actionLabel = (action: string): string => {
    const labels: Record<string, string> = {
      DOCUMENT_UPLOADED: t('action_document_uploaded', 'Document uploaded'),
      STOP_UPDATED: t('action_stop_updated', 'Stop updated'),
      QUANTITIES_UPDATED: t('action_quantities_updated', 'Cargo quantities updated'),
      CARGO_ALLOCATION_REVIEWED: t('action_allocation_reviewed', 'Cargo allocation reviewed'),
      POD_SAVED: t('action_pod_saved', 'POD saved'),
      ISSUE_REPORTED: t('action_issue_reported', 'Issue reported'),
      DELAY_REPORTED: t('action_delay_reported', 'Delay reported'),
      DELIVERY_INCIDENT_REPORTED: t('action_incident_reported', 'Delivery incident reported'),
      DELIVERY_INCIDENT_RESOLVED: t('action_incident_resolved', 'Delivery incident resolved'),
      INVOICE_GENERATED: t('action_invoice_generated', 'Invoice generated'),
    };
    return labels[action] || action;
  };

  const sourceLabel = (source?: string): string => {
    if (source === 'mobile') return t('source_mobile', 'Driver app');
    if (source === 'system') return t('source_system', 'System');
    return t('source_tms', 'TMS');
  };

  const getFieldLabel = (field: string): string => {
    if (fieldLabels[field]) return fieldLabels[field];
    // Convert camelCase or snake_case to Human Readable Title (e.g. contactPerson -> Contact Person)
    return field
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/^\w/, c => c.toUpperCase())
      .trim();
  };

  const isDateValue = (str: any) => {
    if (typeof str !== 'string') return false;
    return /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(str) || /^\d{2}\/\d{2}\/\d{4}$/.test(str);
  };

  const parseToTimestamp = (val: any) => {
    if (!val) return null;
    if (typeof val === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(val)) {
      const [d, m, y] = val.split('/');
      return new Date(`${y}-${m}-${d}T00:00:00`).getTime();
    }
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.getTime();
  };

  const formatVal = (field: string, val: any): string => {
    if (val === null || val === undefined || val === '') return '—';
    if (typeof val === 'object') {
      if (val instanceof Date) return val.toLocaleDateString(i18n.language || 'en-GB');
      if (val.plateNumber) return val.plateNumber;
      if (val.name) return val.name;
      if (val.orderNumber) return val.orderNumber;
      if (val.tripNumber) return val.tripNumber;
      if (Array.isArray(val)) return `${val.length} elemente`;
      return JSON.stringify(val);
    }
    if (['price', 'estimatedCost', 'estimatedProfit', 'total', 'basePrice', 'tollCost'].includes(field)) {
      return `€${Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (['distanceKm', 'distance'].includes(field)) return `${val} km`;
    if (['pickupDate', 'deliveryDate', 'pickupTime', 'deliveryTime', 'loadingDate', 'unloadingDate'].includes(field)) {
      if (!val || val === '—') return '—';
      const parts = String(val).split(' ');
      const datePart = parts[0];
      const timePart = parts.slice(1).join(' ');
      const ts = parseToTimestamp(datePart);
      if (ts) {
        const dStr = new Date(ts).toLocaleDateString(i18n.language || 'en-GB');
        return timePart ? `${dStr} ${timePart}` : dStr;
      }
      return String(val);
    }
    if (['apkExpiry', 'licenseExpiry', 'medicalExpiry', 'tachoCardExpiry', 'dueDate', 'issueDate', 'expiryDate'].includes(field) || isDateValue(val)) {
      const ts = parseToTimestamp(val);
      if (ts) return new Date(ts).toLocaleDateString(i18n.language || 'en-GB');
    }
    return String(val);
  };

  const isStopEvent = (log: any, status: string) => {
    const scope = String(log?.details?.scope || '');
    if (scope === 'stop' || scope === 'task') return true;
    if (status === 'arrived') return true;
    return Boolean(log?.details?.stopId) && ['pending', 'loading', 'unloading', 'completed'].includes(status);
  };

  const statusLabel = (log: any, status?: string | null) => {
    if (!status) return '';
    const key = isStopEvent(log, status) ? `stop_status_${status}` : `status_${status}`;
    return t(key, t(`status_${status}`, status));
  };

  if (loading) {
    return (
      <div className="bg-surface/40 rounded-xl p-3 border border-border">
        <div className="text-[10px] font-bold uppercase text-text-secondary mb-2 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-primary" />
          {t('activity_audit_history', 'Istoric Modificări & Audit')}
        </div>
        <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-primary" /></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-surface/40 rounded-xl p-3 border border-border">
        <div className="text-[10px] font-bold uppercase text-text-secondary mb-2 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-primary" />
          {t('activity_audit_history', 'Istoric Modificări & Audit')}
        </div>
        <div className="text-xs text-red-500">{t('error_loading', 'Eroare la încărcarea istoricului.')}</div>
      </div>
    );
  }

  // Hide "updated" entries whose recorded changes contain no real difference (e.g. legacy noise)
  const displayLogs = logs.filter((log: any) => {
    if (log.action !== 'UPDATED') return true;
    const changes = log.details?.changes;
    if (!changes || typeof changes !== 'object') return true;
    return Object.entries(changes).some(([field, change]: [string, any]) =>
      formatVal(field, change?.old) !== formatVal(field, change?.new)
    );
  });
  const hasCreatedLog = displayLogs.some((l: any) => l.action === 'CREATED');
  
  if (!hasCreatedLog && createdAt) {
    displayLogs.push({
      id: 'synthetic-created',
      action: 'CREATED',
      createdAt: createdAt,
      user: { name: createdBy || t('system', 'System') }
    });
  }

  const hasUpdatedLog = displayLogs.some((l: any) => l.action === 'UPDATED');
  if (!hasUpdatedLog && updatedAt && createdAt && new Date(updatedAt).getTime() > new Date(createdAt).getTime() + 1000) {
    displayLogs.push({
      id: 'synthetic-updated',
      action: 'UPDATED',
      createdAt: updatedAt,
      user: { name: updatedBy || createdBy || t('system', 'System') }
    });
  }

  // Sort chronological: oldest (creation) first, newest updates at the bottom
  displayLogs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return (
    <div className="bg-surface/40 rounded-xl p-3 border border-border flex flex-col transition-all duration-200">
      <div 
        onClick={() => setIsCollapsed(!isCollapsed)} 
        className="flex items-center justify-between cursor-pointer select-none group"
      >
        <div className="flex items-center gap-2">
          <History className="w-3.5 h-3.5 text-primary" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-text-secondary group-hover:text-primary transition-colors">
            {t('activity_audit_history', 'Istoric Modificări & Audit')}
          </span>
          {displayLogs.length > 0 && (
            <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-full font-bold">
              {displayLogs.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-xs text-text-secondary">
          <span className="text-[10px] font-medium hidden sm:inline">
            {isCollapsed ? t('expand', 'Extinde') : t('collapse', 'Restrânge')}
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isCollapsed ? '-rotate-90' : 'rotate-0'}`} />
        </div>
      </div>

      {!isCollapsed && (
        <div className="mt-3 overflow-y-auto max-h-64 pr-1 space-y-3 custom-scrollbar border-t border-border/40 pt-3">
          {displayLogs.length === 0 ? (
            <div className="text-xs text-text-muted">{t('no_activity_recorded', 'No activity recorded yet.')}</div>
          ) : (
            displayLogs.map((log: any, idx: number) => {
              const isCreated = log.action === 'CREATED';
              const userName = log.user?.name || log.user?.email || (isCreated ? createdBy : updatedBy) || t('system', 'System');
              return (
                <div key={log.id || idx} className="flex gap-2.5">
                  <div className="w-2 mt-1 shrink-0 flex flex-col items-center">
                    <div className={`w-2 h-2 rounded-full ${isCreated ? 'bg-primary' : 'bg-blue-500'}`} />
                    {idx < displayLogs.length - 1 && <div className="w-px h-full bg-border mt-1" />}
                  </div>
                  <div className="flex-1 min-w-0 pb-1">
                    <div className="text-xs font-bold text-text-primary flex items-center gap-2 flex-wrap">
                      {isCreated
                        ? t('action_created', 'Created')
                        : log.action === 'UPDATED'
                          ? t('action_updated', 'Updated')
                          : log.action === 'STATUS_CHANGED'
                            ? statusLabel(log, log.details?.newStatus || log.details?.tripStatus) || t('action_status_changed', 'Status changed')
                            : actionLabel(log.action)}
                      <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border border-border bg-surface text-text-secondary">
                        {sourceLabel(log.source)}
                      </span>
                    </div>
                    <div className="text-[11px] text-text-secondary mt-0.5">
                      {t('by', 'by')}{' '}
                      <span className="font-semibold text-text-primary">{userName}</span> · {new Date(log.createdAt).toLocaleString()}
                    </div>


                    {log.action === 'DOCUMENT_UPLOADED' && (log.details?.fileName || log.details?.documentType) && (
                      <div className="mt-1 text-[11px] text-text-secondary flex items-center gap-1.5 flex-wrap">
                        {log.details?.documentType && (
                          <span className="font-semibold text-text-primary">{log.details.documentType}</span>
                        )}
                        {log.details?.fileName && <span>{log.details.fileName}</span>}
                      </div>
                    )}

                    {log.action === 'STOP_UPDATED' && Array.isArray(log.details?.changes) && log.details.changes.length > 0 && (
                      <div className="mt-1.5 space-y-1 bg-surface/70 dark:bg-card/70 p-2 rounded-lg border border-border/60">
                        {log.details.changes.filter((change: any) => showFinancials || !FINANCIAL_FIELDS.has(String(change?.field || ''))).map((change: any, changeIdx: number) => (
                          <div key={`${change.field}-${changeIdx}`} className="text-[11px] flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-text-primary">{getFieldLabel(change.field)}:</span>
                            <span className="text-text-secondary bg-surface dark:bg-card px-2 py-0.5 rounded border border-border/70 text-[11px] font-medium">
                              {formatVal(change.field, change.from)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-text-muted shrink-0" />
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 rounded text-[11px]">
                              {formatVal(change.field, change.to)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {log.action === 'UPDATED' && log.details?.changes && Object.keys(log.details.changes).length > 0 ? (() => {
                      const validChanges = Object.entries(log.details.changes).filter(([field, change]: [string, any]) => {
                        if (!showFinancials && FINANCIAL_FIELDS.has(field)) return false;
                        return formatVal(field, change?.old) !== formatVal(field, change?.new);
                      });
                      if (validChanges.length === 0) return null;
                      return (
                        <div className="mt-1.5 space-y-1 bg-surface/70 dark:bg-card/70 p-2 rounded-lg border border-border/60">
                          {validChanges.map(([field, change]: [string, any]) => (
                            <div key={field} className="text-[11px] flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-text-primary">
                                {getFieldLabel(field)}:
                              </span>
                              <span className="text-text-secondary bg-surface dark:bg-card px-2 py-0.5 rounded border border-border/70 text-[11px] font-medium">
                                {formatVal(field, change.old)}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-text-muted shrink-0" />
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 rounded text-[11px]">
                                {formatVal(field, change.new)}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })() : log.action === 'UPDATED' && log.details?.updatedFields && log.details.updatedFields.length > 0 ? (
                      <div className="text-[10px] text-text-muted mt-1 uppercase tracking-wide">
                        {t('edited_fields', 'Câmpuri modificate')}: {log.details.updatedFields.map((f: string) => getFieldLabel(f)).join(', ')}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
