// CMR / vrachtbrief and day sheet documents for the planning board.
//
// Both are printed from the same company header as the other HapCargo PDFs so a
// dispatcher can hand them to a driver without reformatting anything. Nothing is
// invented: empty fields print an em dash, and totals are only summed from the
// values that actually exist.

import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import type { CompanySettings } from '../store/settingsStore';
import { fmtNumber } from './format';
import { driverDisplayName } from './driverName';
import { createBaseDocument } from './pdfGenerator';
import {
  finishPdf, pdfSectionTitle, pdfSafe,
  PDF_ALT_ROW_STYLES, PDF_HEAD_STYLES, PDF_TABLE_STYLES, PDF_INK, PDF_MUTED,
} from './pdfTheme';
import { getPdfLang, normalizePdfLang, pdfStatusLabel, pdfTranslator } from './pdfLang';
import { getCleanOrderFilename, getCleanTripFilename } from './filenameUtils';

const normalizeText = (text: any): string => pdfSafe(text);

const fmtDateTime = (value: any): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : format(date, 'dd/MM/yyyy HH:mm');
};

const joined = (...parts: any[]): string =>
  normalizeText(parts.filter(Boolean).join(', ') || '—');

/**
 * CMR / vrachtbrief for one order: parties, places of taking over and delivery,
 * the goods table and the three signature blocks of the paper form.
 */
export async function generateCmrPdf(
  order: any,
  company: CompanySettings | null,
  options?: { autoSave?: boolean; lang?: string },
) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const orderNum =
    order?.orderNumber ||
    order?.referenceNumber ||
    (order?.id ? `ORD-${String(order.id).slice(0, 8)}` : 'Order');
  const { doc, startY } = await createBaseDocument(`${t('cmr_title')}: ${orderNum}`, company, 'portrait');
  let currentY = startY;

  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    head: [['CMR', t('f_details')]],
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 9 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 9, cellPadding: 5, overflow: 'linebreak' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { fontStyle: 'bold', textColor: PDF_INK, cellWidth: 160, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
    body: [
      [t('c_sender'), joined(order?.pickupCompanyName || order?.client?.name, order?.pickupAddress, order?.pickupCity, order?.pickupCountry)],
      [t('c_consignee'), joined(order?.dropoffCompanyName || order?.client?.name, order?.dropoffAddress, order?.dropoffCity, order?.dropoffCountry)],
      [t('c_place_taking_over'), joined(order?.pickupCity, order?.pickupCountry)],
      [t('c_place_delivery'), joined(order?.dropoffCity, order?.dropoffCountry)],
      [t('c_date_taking_over'), fmtDateTime(order?.pickupDate || order?.appointmentFrom)],
      [t('c_cmr_reference'), normalizeText(order?.cmrReference || orderNum)],
      [t('c_carrier'), normalizeText(company?.name || '—')],
      [t('c_loading_ref'), normalizeText(order?.loadingReference || '—')],
      [t('c_unloading_ref'), normalizeText(order?.unloadingReference || '—')],
    ],
    margin: { left: 40, right: 40 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 16;

  pdfSectionTitle(doc, t('c_goods'), 40, currentY, 'pt');

  const items = Array.isArray(order?.cargoItems) ? order.cargoItems : [];
  const goodsRows = items.length
    ? items.map((item: any, index: number) => [
        index + 1,
        normalizeText(item?.description || item?.name || '—'),
        item?.quantity ?? '',
        item?.palletType || '',
        item?.weightKg ? `${fmtNumber(item.weightKg)} kg` : '',
        item?.volumeM3 ? `${fmtNumber(item.volumeM3)} m3` : '',
      ])
    : [[
        1,
        normalizeText(order?.cargoDetails || t('t_general_cargo')),
        order?.pallets ?? '',
        order?.palletType || '',
        order?.weightKg ? `${fmtNumber(order.weightKg)} kg` : '',
        '',
      ]];

  autoTable(doc, {
    startY: currentY + 8,
    theme: 'grid',
    head: [['#', t('o_description'), t('o_qty'), t('c_pallet_type'), t('o_weight'), t('c_volume')]],
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 8.5 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 170 },
      2: { cellWidth: 45 },
      3: { cellWidth: 75 },
      4: { cellWidth: 65 },
      5: { cellWidth: 60 },
    },
    body: goodsRows,
    margin: { left: 40, right: 40 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 16;

  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    head: [[t('c_instructions'), t('f_details')]],
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 9 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 9, cellPadding: 5, overflow: 'linebreak' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { fontStyle: 'bold', textColor: PDF_INK, cellWidth: 160, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
    body: [
      [t('c_special_agreements'), normalizeText(order?.notes || '—')],
      [t('o_adr'), order?.adrSurcharge ? t('f_yes') : t('f_no')],
      [t('c_total_weight'), order?.weightKg ? `${fmtNumber(order.weightKg)} kg` : '—'],
      [t('c_total_pallets'), order?.pallets ? String(order.pallets) : '—'],
    ],
    margin: { left: 40, right: 40 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 34;

  if (currentY > doc.internal.pageSize.getHeight() - 60) {
    doc.addPage();
    currentY = 60;
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const blockWidth = (pageWidth - 80 - 30) / 3;
  [t('c_sender_word'), t('c_carrier_word'), t('c_consignee_word')].forEach((label, index) => {
    const x = 40 + index * (blockWidth + 15);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.6);
    doc.line(x, currentY, x + blockWidth, currentY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_MUTED);
    doc.text(`${normalizeText(label)} — ${normalizeText(t('c_signature_date'))}`, x, currentY + 11);
  });

  const filename = getCleanOrderFilename(orderNum, order?.client?.name);
  finishPdf(doc);
  if (options?.autoSave !== false) doc.save(filename);
  return { doc, blob: doc.output('blob'), filename };
}

/**
 * Day sheet for one trip: driver, truck, every stop with its window and ETA, and
 * the cargo totals the gate needs. Signature lines for driver and dispatcher.
 */
export async function generateDaySheetPdf(
  trip: any,
  company: CompanySettings | null,
  options?: { autoSave?: boolean; lang?: string },
) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const tripNum =
    trip?.tripNumber ||
    trip?.referenceNumber ||
    (trip?.id ? `TRP-${String(trip.id).slice(0, 8)}` : t('d_trip'));
  const { doc, startY } = await createBaseDocument(`${t('day_sheet_title')}: ${tripNum}`, company, 'portrait');
  let currentY = startY;

  const driverName = driverDisplayName(trip) || trip?.driverName || '—';
  const truckPlate = trip?.truck?.plateNumber || trip?.truckPlate || trip?.carrierTruckPlate || '—';
  const trailerPlate = trip?.trailer?.plateNumber || trip?.truck?.trailer?.plateNumber || trip?.trailerPlate || trip?.carrierTrailerPlate || '—';
  const stops = (trip?.stops || []).slice().sort((a: any, b: any) => (a.sequence || 0) - (b.sequence || 0));
  const pallets = stops.reduce((sum: number, stop: any) => sum + (Number(stop?.pallets) || 0), 0);
  const weightKg = stops.reduce((sum: number, stop: any) => sum + (Number(stop?.weightKg) || 0), 0);

  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    head: [[t('d_trip'), t('f_details')]],
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 9 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 9, cellPadding: 5, overflow: 'linebreak' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { fontStyle: 'bold', textColor: PDF_INK, cellWidth: 165, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
    body: [
      [t('d_trip_ref'), tripNum],
      [t('f_status'), pdfStatusLabel(trip?.status, t)],
      [t('d_truck_trailer'), normalizeText(`${truckPlate} / ${trailerPlate}`)],
      [t('d_driver'), normalizeText(driverName)],
      [t('t_planned_departure'), fmtDateTime(trip?.plannedDeparture)],
      [t('t_planned_arrival'), fmtDateTime(trip?.plannedArrival)],
      [t('d_distance'), trip?.distanceKm ? `${fmtNumber(trip.distanceKm)} km` : '—'],
      [t('d_cargo_on_board'), `${pallets} ${t('d_pallets_unit')} · ${weightKg ? `${fmtNumber(weightKg)} kg` : '—'}`],
    ],
    margin: { left: 40, right: 40 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 16;

  const windowText = (stop: any) => {
    const from = stop?.timeWindowMin ? fmtDateTime(stop.timeWindowMin) : null;
    const to = stop?.timeWindowMax ? fmtDateTime(stop.timeWindowMax) : null;
    if (from && to) return `${from} – ${to}`;
    return from || to || '—';
  };

  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    head: [['#', t('f_type'), t('o_location'), t('d_window'), t('d_eta'), t('d_pallets'), t('d_weight'), t('d_notes')]],
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 7.6 },
    styles: { ...PDF_TABLE_STYLES, fontSize: 7.8, cellPadding: 3.5, overflow: 'linebreak' },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: {
      0: { cellWidth: 18 },
      1: { fontStyle: 'bold', cellWidth: 56 },
      2: { cellWidth: 110 },
      3: { cellWidth: 62 },
      4: { cellWidth: 62 },
      5: { cellWidth: 34 },
      6: { cellWidth: 42 },
      7: { cellWidth: 'auto' },
    },
    body: stops.length
      ? stops.map((stop: any, index: number) => [
          index + 1,
          stop?.type === 'pickup' ? t('st_pickup') : stop?.type === 'delivery' || stop?.type === 'dropoff' ? t('st_delivery') : pdfStatusLabel(stop?.type || 'stop', t),
          joined(stop?.companyName, stop?.city, stop?.address),
          windowText(stop),
          fmtDateTime(stop?.eta || stop?.plannedDate),
          stop?.pallets ?? '',
          stop?.weightKg ? fmtNumber(stop.weightKg) : '',
          normalizeText(stop?.notes || ''),
        ])
      : [[1, '—', t('d_no_stops'), '—', '—', '', '', '']],
    margin: { left: 40, right: 40 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 40;
  if (currentY > doc.internal.pageSize.getHeight() - 50) {
    doc.addPage();
    currentY = 60;
  }
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.6);
  doc.line(40, currentY, 260, currentY);
  doc.line(320, currentY, 530, currentY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_MUTED);
  doc.text(normalizeText(t('d_driver_signature')), 40, currentY + 11);
  doc.text(normalizeText(t('d_dispatcher_signature')), 320, currentY + 11);

  const filename = getCleanTripFilename(tripNum, truckPlate);
  finishPdf(doc);
  if (options?.autoSave !== false) doc.save(filename);
  return { doc, blob: doc.output('blob'), filename };
}
