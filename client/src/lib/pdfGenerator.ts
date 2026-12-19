import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CompanySettings } from '../store/settingsStore';
import { format } from 'date-fns';
import { fmtNumber } from './format';
import { fuelTypeLabel, getTruckFuelProfile } from './truckFuel';
import { getCleanOrderFilename, getCleanProfileFilename, getCleanTripFilename } from './filenameUtils';
import { composeAddress } from './address';
import { transportTypeLabel } from './transportType';
import { driverDisplayName, driverEntityDisplayName } from './driverName';
import {
  drawPdfHeader, finishPdf, pdfSafe, pdfSectionTitle,
  PDF_HEAD_STYLES, PDF_TABLE_STYLES, PDF_ALT_ROW_STYLES, PDF_INK, PDF_MUTED, PDF_LINE, PDF_FONT,
} from './pdfTheme';
import i18n from './i18n';
import { getPdfLang, normalizePdfLang, pdfStatusLabel, pdfTranslator } from './pdfLang';

// ─── Formatting Helpers ────────────────────────────────────────────────────────

function normalizeText(text: unknown): string {
  return pdfSafe(text);
}

const fmtDate = (d: any) => {
  if (!d) return '—';
  const x = new Date(d);
  return isNaN(x.getTime()) ? '—' : format(x, 'dd/MM/yyyy');
};
const fmtDateTime = (d: any) => {
  if (!d) return '—';
  const x = new Date(d);
  return isNaN(x.getTime()) ? '—' : format(x, 'dd/MM/yyyy HH:mm');
};

// ─── Base Document Setup ─────────────────────────────────────────────────────

export async function createBaseDocument(title: string, company: CompanySettings | null, orientation: 'portrait' | 'landscape' = 'landscape') {
  const doc = new jsPDF(orientation, 'pt', 'a4');
  const header = await drawPdfHeader(doc, {
    title,
    company,
    unit: 'pt',
    details: company
      ? [
          company.cui ? `VAT: ${company.cui}` : '',
          company.iban ? `IBAN: ${company.iban}` : '',
        ].filter(Boolean)
      : [],
  });
  return { doc, pageWidth: header.pageWidth, startY: header.startY, title };
}

/** Shared profile table: label column wide enough for every language, wrapped text. */
function profileTable(doc: jsPDF, startY: number, t: (key: string, fallback?: string) => string, head: [string, string], rows: Array<[string, string]>, labelWidth = 195) {
  autoTable(doc, {
    startY,
    theme: 'grid',
    head: [head],
    body: rows.map(([label, value]) => [normalizeText(label), normalizeText(value)]),
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 9.5, cellPadding: 6 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 9.5, cellPadding: 6, overflow: 'linebreak', valign: 'middle' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { fontStyle: 'bold', textColor: PDF_INK, cellWidth: labelWidth, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
    margin: { left: 40, right: 40 },
  });
  void t;
  return (doc as any).lastAutoTable.finalY;
}

// ─── Generators ──────────────────────────────────────────────────────────────

export async function generateOrderPdf(order: any, company: CompanySettings | null, options?: { autoSave?: boolean; lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const { doc, startY } = await createBaseDocument(`${t('orders_title')}: ${order?.orderNumber || 'N/A'}`, company, 'landscape');
  let currentY = startY;

  pdfSectionTitle(doc, t('o_general_info'), 40, currentY, 'pt');
  currentY += 14;

  autoTable(doc, {
    startY: currentY,
    theme: 'plain',
    styles: { halign: 'left', fontSize: 10, cellPadding: 3, textColor: [71, 85, 105], overflow: 'linebreak' },
    columnStyles: { 0: { fontStyle: 'bold', textColor: PDF_INK, cellWidth: 140 } },
    body: [
      [t('f_status'), pdfStatusLabel(order?.status, t)],
      [t('o_client'), normalizeText(order?.client?.name || '—')],
      [t('o_price'), `€ ${order?.price || 0}`],
      [t('o_transport_type'), transportTypeLabel(order?.transportType)],
    ],
    margin: { left: 40, right: 40 },
  });
  currentY = (doc as any).lastAutoTable.finalY + 24;

  const cargoRows = (order?.cargoItems || []).map((c: any) => {
    const hasAdr = Boolean(c.isAdr || c.unNumber || c.adrClass);
    return [
      normalizeText(c.description || '—'),
      c.quantity || '0',
      c.unit || '—',
      c.weightKg ? `${c.weightKg} kg` : '—',
      c.ldm ? `${c.ldm} ldm` : '—',
      hasAdr ? t('f_yes') : t('f_no'),
    ];
  });

  const drawCargoTable = (startY: number) => {
    autoTable(doc, {
      startY,
      head: [[t('o_description'), t('o_qty'), t('o_unit'), t('o_weight'), t('o_ldm'), t('o_adr')]],
      body: cargoRows,
      theme: 'grid',
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 9 },
      styles: { ...PDF_TABLE_STYLES, fontSize: 9, overflow: 'linebreak' },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      margin: { left: 40, right: 40 },
    });
    return (doc as any).lastAutoTable.finalY + 22;
  };

  const stops = (order?.stops || [])
    .slice()
    .sort((a: any, b: any) => (a.sequence || 0) - (b.sequence || 0));

  const stopAddress = (s: any) => {
    let finalAddr = s.address || '';
    if (s.city && !finalAddr.includes(s.city)) {
      finalAddr += (finalAddr ? ', ' : '') + s.city;
    }
    if (s.country && !finalAddr.includes(s.country)) {
      finalAddr += (finalAddr ? ', ' : '') + s.country;
    }
    return [s.companyName, finalAddr].filter(Boolean).join(', ');
  };

  const stopReference = (s: any) => {
    const isPickup = s.type === 'pickup';
    const isDropoff = s.type === 'dropoff' || s.type === 'delivery';
    let ref = s.reference;
    if (isPickup && order?.loadingReference) ref = order.loadingReference;
    if (isDropoff && order?.unloadingReference) ref = order.unloadingReference;
    const generic = String(ref || '').toLowerCase();
    if (!ref || generic === 'loading' || generic === 'unloading') {
      if (isPickup) ref = order?.loadingReference || order?.customerReference || '—';
      else if (isDropoff) ref = order?.unloadingReference || order?.customerReference || '—';
      else ref = '—';
    }
    return ref || '—';
  };

  const drawCargoBlock = (startY: number) => {
    doc.setFont(PDF_FONT, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...PDF_INK);
    doc.text(t('o_cargo_details'), 40, startY);
    const nextY = startY + 8;
    if (cargoRows.length > 0) return drawCargoTable(nextY);
    const description = normalizeText(order?.cargoDetails || '');
    doc.setFont(PDF_FONT, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(description || t('o_no_cargo'), 760), 40, nextY + 6);
    return nextY + (description ? 28 : 20);
  };

  if (stops.length === 0) {
    currentY = drawCargoBlock(currentY + 4);
  }

  stops.forEach((s: any, index: number) => {
    const isPickup = s.type === 'pickup';
    const isDropoff = s.type === 'dropoff' || s.type === 'delivery';
    const typeStr = isPickup ? t('st_pickup') : isDropoff ? t('st_delivery') : pdfStatusLabel(s.type, t);
    pdfSectionTitle(doc, `${t('o_route')} ${index + 1} · ${typeStr}`, 40, currentY, 'pt');
    currentY += 10;

    const date = `${fmtDate(s.dateFrom)}${s.timeFrom ? ' ' + s.timeFrom : ''}`;
    autoTable(doc, {
      startY: currentY,
      head: [[t('o_location'), t('o_date_time'), t('o_reference')]],
      body: [[
        normalizeText(stopAddress(s) || '—'),
        date,
        normalizeText(stopReference(s)),
      ]],
      theme: 'grid',
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 9 },
      styles: { ...PDF_TABLE_STYLES, fontSize: 9, overflow: 'linebreak', cellPadding: 5 },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      columnStyles: { 0: { cellWidth: 420 }, 1: { cellWidth: 140 }, 2: { cellWidth: 'auto' } },
      margin: { left: 40, right: 40 },
    });
    currentY = (doc as any).lastAutoTable.finalY + 14;

    currentY = drawCargoBlock(currentY);
  });

  // Official ADR 5.4 Dangerous Goods Transport Section
  const adrItems = (order?.cargoItems || []).filter((c: any) => c.isAdr || c.unNumber || c.adrClass);
  if (adrItems.length > 0) {
    if (currentY > 500) { doc.addPage(); currentY = 60; }
    doc.setFont(PDF_FONT, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(180, 83, 9);
    doc.text(doc.splitTextToSize(t('o_adr_title'), 760), 40, currentY);
    currentY += 12;

    const adrTableData = adrItems.map((c: any, i: number) => [
      i + 1,
      c.unNumber || '—',
      normalizeText(c.properShippingName || c.description || '—'),
      c.adrClass || '—',
      c.packingGroup || '—',
      c.tunnelRestrictionCode ? `(${c.tunnelRestrictionCode})` : '—',
      c.transportCategory !== undefined ? String(c.transportCategory) : '—',
      c.adrPoints !== undefined ? String(c.adrPoints) : '—',
      normalizeText(c.adrDeclarationText || `${c.unNumber || ''} ${c.properShippingName || ''}, ${c.adrClass || ''}`),
    ]);

    autoTable(doc, {
      startY: currentY,
      head: [['#', 'UN', t('o_proper_shipping_name'), t('o_class'), t('o_pg'), t('o_tunnel'), t('o_cat'), t('o_points'), t('o_adr_decl')]],
      body: adrTableData,
      theme: 'grid',
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 8 },
      styles: { ...PDF_TABLE_STYLES, fontSize: 8, overflow: 'linebreak' },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      columnStyles: { 8: { fontStyle: 'bold', cellWidth: 200 } },
      margin: { left: 40, right: 40 },
    });
  }

  const rawNum = (order?.orderNumber || order?.customerReference || '').trim();
  const clientName = order?.client?.name || order?.clientName;
  const filename = getCleanOrderFilename(rawNum, clientName);
  finishPdf(doc);
  if (options?.autoSave !== false) {
    doc.save(filename);
  }

  return { doc, blob: doc.output('blob'), filename };
}

export async function generateClientPdf(client: any, company: CompanySettings | null, options?: { autoSave?: boolean; lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const { doc, startY } = await createBaseDocument(`${t('profile_client_title')}: ${client?.name || 'N/A'}`, company, 'landscape');

  profileTable(doc, startY, t, [t('f_information'), t('f_details')], [
    [t('f_client_name'), client?.name || '—'],
    [t('f_registration_number'), client?.regNo || '—'],
    [t('f_vat_number'), client?.vatNo || '—'],
    [t('f_type'), client?.type ? pdfStatusLabel(client.type, t) : '—'],
    [t('f_address'), `${client?.address || ''}\n${client?.city || ''} ${client?.postalCode || ''}\n${client?.country || ''}`.trim() || '—'],
    [t('f_contact_email'), client?.email || '—'],
    [t('f_contact_phone'), client?.phone || '—'],
    [t('f_payment_terms'), client?.paymentTermsDays ? `${client.paymentTermsDays} ${t('f_days')}` : '—'],
    [t('f_status'), pdfStatusLabel(client?.isActive === false ? 'inactive' : (client?.status || 'active'), t)],
  ]);

  const filename = getCleanProfileFilename('Client', client?.name);
  finishPdf(doc);
  if (options?.autoSave !== false) {
    doc.save(filename);
  }

  return { doc, blob: doc.output('blob'), filename };
}

export async function generateTruckPdf(truck: any, company: CompanySettings | null, options?: { autoSave?: boolean; lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const { doc, startY } = await createBaseDocument(`${t('profile_truck_title')}: ${truck?.plateNumber || 'N/A'}`, company, 'landscape');

  const fuelT = i18n.getFixedT(lang) as any;
  const fuelText = truck?.fuelType
    ? fuelTypeLabel(truck.fuelType, fuelT)
    : t('f_fuel_not_configured');

  profileTable(doc, startY, t, [t('f_information'), t('f_details')], [
    [t('f_plate_number'), truck?.plateNumber || '—'],
    [t('f_brand_model'), `${truck?.brand || ''} ${truck?.model || ''}`.trim() || '—'],
    [t('f_vin'), truck?.vin || '—'],
    [t('f_registration_country'), truck?.registrationCountry || '—'],
    [t('f_status'), pdfStatusLabel(truck?.status, t)],
    [t('f_max_weight'), truck?.maxWeightKg ? truck.maxWeightKg.toString() : '—'],
    [t('f_max_pallets'), truck?.maxPallets ? truck.maxPallets.toString() : '—'],
    [t('f_fuel_type'), fuelText],
    [t('f_consumption'), truck?.fuelConsumption ? `${fmtNumber(truck.fuelConsumption, 1)} ${getTruckFuelProfile(truck.fuelType)?.unit || ''}`.trim() : '—'],
    [t('f_emission_standard'), truck?.euronorm || '—'],
    [t('f_current_driver'), driverEntityDisplayName(truck?.driver) || '—'],
    [t('f_odometer'), truck?.currentOdometer ? `${fmtNumber(truck.currentOdometer)} km` : '—'],
  ]);

  const filename = getCleanProfileFilename('Truck', truck?.plateNumber);
  finishPdf(doc);
  if (options?.autoSave !== false) {
    doc.save(filename);
  }

  return { doc, blob: doc.output('blob'), filename };
}

export async function generateTrailerPdf(trailer: any, company: CompanySettings | null, options?: { autoSave?: boolean; lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const { doc, startY } = await createBaseDocument(`${t('profile_trailer_title')}: ${trailer?.plateNumber || 'N/A'}`, company, 'landscape');

  profileTable(doc, startY, t, [t('f_information'), t('f_details')], [
    [t('f_plate_number'), trailer?.plateNumber || '—'],
    [t('f_type'), trailer?.type ? pdfStatusLabel(trailer.type, t) : '—'],
    [t('f_status'), pdfStatusLabel(trailer?.status, t)],
    [t('f_brand_model'), `${trailer?.brand || ''} ${trailer?.model || ''}`.trim() || '—'],
    [t('f_max_weight'), trailer?.maxWeightKg ? trailer.maxWeightKg.toString() : '—'],
    [t('f_max_pallets'), trailer?.maxPallets ? trailer.maxPallets.toString() : '—'],
    [t('f_volume_cbm'), trailer?.volumeCbm ? trailer.volumeCbm.toString() : '—'],
    [t('f_dimensions'), `${trailer?.lengthCm || 0} x ${trailer?.widthCm || 0} x ${trailer?.heightCm || 0} cm`],
  ]);

  const filename = getCleanProfileFilename('Trailer', trailer?.plateNumber);
  finishPdf(doc);
  if (options?.autoSave !== false) {
    doc.save(filename);
  }

  return { doc, blob: doc.output('blob'), filename };
}

export async function generateDriverPdf(driver: any, company: CompanySettings | null, options?: { autoSave?: boolean; lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const driverName = driverEntityDisplayName(driver) || '—';
  const { doc, startY } = await createBaseDocument(`${t('profile_driver_title')}: ${driverName}`, company, 'landscape');

  profileTable(doc, startY, t, [t('f_information'), t('f_details')], [
    [t('f_full_name'), driverName],
    [t('f_email'), driver?.user?.email || '—'],
    [t('f_phone'), driver?.phone || driver?.user?.phone || '—'],
    [t('f_status'), pdfStatusLabel(driver?.isActive === false ? 'inactive' : (driver?.status || 'active'), t)],
    [t('f_license_number'), driver?.licenseNumber || '—'],
    [t('f_license_expiry'), fmtDate(driver?.licenseExpiry)],
    [t('f_medical_expiry'), fmtDate(driver?.medicalExpiry)],
    [t('f_tacho_expiry'), fmtDate(driver?.tachoCardExpiry)],
    [t('f_gross_salary'), driver?.grossSalary ? `€${fmtNumber(driver.grossSalary)}` : (driver?.user?.grossSalary ? `€${fmtNumber(driver.user.grossSalary)}` : '—')],
    [t('f_daily_allowance'), driver?.dailyRate ? `€${fmtNumber(driver.dailyRate)}` : (driver?.user?.dailyRate ? `€${fmtNumber(driver.user.dailyRate)}` : '—')],
    [t('f_assigned_truck'), driver?.assignedTruck?.plateNumber || driver?.truck?.plateNumber || '—'],
  ]);

  const filename = getCleanProfileFilename('Driver', driverName);
  finishPdf(doc);
  if (options?.autoSave !== false) {
    doc.save(filename);
  }

  return { doc, blob: doc.output('blob'), filename };
}

export async function generateTripPdf(trip: any, company: CompanySettings | null, options?: { autoSave?: boolean; lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const tripNum = trip?.tripNumber || trip?.referenceNumber || (trip?.id ? `TRP-${String(trip.id).slice(0, 8)}` : t('d_trip'));
  const { doc, startY } = await createBaseDocument(`${t('trip_sheet_title')}: ${tripNum}`, company, 'landscape');
  let currentY = startY;

  const driverName = driverDisplayName(trip) || trip?.driverName || '—';
  const truckPlate = trip?.truck?.plateNumber || trip?.truckPlate || trip?.carrierTruckPlate || '—';
  const trailerPlate = trip?.trailer?.plateNumber || trip?.truck?.trailer?.plateNumber || trip?.trailerPlate || trip?.carrierTrailerPlate || '—';
  const dispatcherName = trip?.dispatcher?.name || trip?.dispatcher?.email || '—';
  const carrierName = trip?.carrierName || '—';

  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    head: [[t('f_information'), t('f_details'), t('t_planning_timing'), t('t_schedule')]],
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 9 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 9, cellPadding: 5, overflow: 'linebreak' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] },
      1: { cellWidth: 250 },
      2: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] },
      3: { cellWidth: 250 },
    },
    body: [
      [t('f_status'), pdfStatusLabel(trip?.status, t), t('t_planned_departure'), fmtDateTime(trip?.plannedDeparture)],
      [t('t_truck_plate'), truckPlate, t('t_planned_arrival'), fmtDateTime(trip?.plannedArrival)],
      [t('t_trailer_plate'), trailerPlate, t('t_actual_departure'), fmtDateTime(trip?.actualDeparture)],
      [t('t_assigned_driver'), driverName, t('t_actual_arrival'), fmtDateTime(trip?.actualArrival)],
      [t('t_carrier'), carrierName, t('t_total_distance'), trip?.distanceKm ? `${fmtNumber(trip.distanceKm)} km` : '—'],
      [t('t_dispatcher'), dispatcherName, t('t_orders'), String((trip?.orders || []).length)],
    ],
    margin: { left: 40, right: 40 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 18;

  const stops = (trip?.stops || []).slice().sort((a: any, b: any) => (a.sequence || 0) - (b.sequence || 0));
  if (stops.length > 0) {
    pdfSectionTitle(doc, t('t_route_stops'), 40, currentY, 'pt');
    currentY += 8;

    const stopRows = stops.map((s: any, idx: number) => {
      const typeStr = s.type === 'pickup' ? t('st_pickup') : s.type === 'delivery' || s.type === 'dropoff' ? t('st_delivery') : pdfStatusLabel(s.type || 'stop', t);
      const locStr = composeAddress(s);
      const schedStr = fmtDateTime(s.plannedDate || s.scheduledArrival || s.arrivalDate || s.time);
      const notes = normalizeText(s.notes || s.instructions || '—');
      return [
        idx + 1,
        typeStr,
        normalizeText(locStr || '—'),
        schedStr,
        notes,
      ];
    });

    autoTable(doc, {
      startY: currentY,
      theme: 'grid',
      head: [['#', t('f_type'), t('t_location_address'), t('t_scheduled_time'), t('t_instructions')]],
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 8.5 },
      styles: { ...PDF_TABLE_STYLES, fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 80, fontStyle: 'bold' },
        2: { cellWidth: 300 },
        3: { cellWidth: 105 },
        4: { cellWidth: 230 },
      },
      body: stopRows,
      margin: { left: 40, right: 40 },
    });

    currentY = (doc as any).lastAutoTable.finalY + 18;
  }

  const orders = trip?.orders || [];
  if (orders.length > 0) {
    pdfSectionTitle(doc, t('t_assigned_orders'), 40, currentY, 'pt');
    currentY += 8;

    const orderRows = orders.map((o: any, idx: number) => {
      const orderRef = o.orderNumber || o.referenceNumber || `ORD-${String(o.id || '').slice(0, 8)}`;
      const client = o.client?.name || o.clientName || '—';
      const cargoSummary = (o.cargoItems || []).map((c: any) => `${c.quantity || 1}x ${c.description || t('t_cargo_word')}`).join('; ') || t('t_general_cargo');
      const priceStr = o.price ? `€${fmtNumber(o.price)}` : '—';
      return [
        idx + 1,
        orderRef,
        normalizeText(client),
        normalizeText(cargoSummary),
        priceStr,
      ];
    });

    autoTable(doc, {
      startY: currentY,
      theme: 'grid',
      head: [['#', t('t_order_ref'), t('o_client'), t('t_cargo_summary'), t('t_revenue')]],
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 8.5 },
      styles: { ...PDF_TABLE_STYLES, fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 130, fontStyle: 'bold' },
        2: { cellWidth: 180 },
        3: { cellWidth: 300 },
        4: { cellWidth: 105 },
      },
      body: orderRows,
      margin: { left: 40, right: 40 },
    });
  }

  const rawTripNum = trip?.tripNumber || (trip?.id ? `TRP-${String(trip.id).slice(0, 8)}` : t('d_trip'));
  const tripIdentifier = trip?.truck?.plateNumber || driverName;
  const filename = getCleanTripFilename(rawTripNum, tripIdentifier);
  finishPdf(doc);
  if (options?.autoSave !== false) {
    doc.save(filename);
  }

  return { doc, blob: doc.output('blob'), filename };
}

// Keep tree-shaking of unused theme constants predictable.
void PDF_MUTED;
void PDF_LINE;
