import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  drawPdfHeader, finishPdf, pdfDate, pdfSafe, pdfSectionTitle,
  PDF_HEAD_STYLES, PDF_TABLE_STYLES, PDF_ALT_ROW_STYLES, PDF_INK,
} from './pdfTheme';
import { getPdfLang, normalizePdfLang, pdfTranslator } from './pdfLang';

/**
 * Renders a stored report snapshot to PDF. The PDF is generated from the
 * frozen snapshot, not from live queries, so a finalized report always prints
 * the figures that were finalized.
 */
export async function generateEmissionReportPdf(report: any, companyName?: string, options?: { lang?: string }) {
  const lang = normalizePdfLang(options?.lang) || getPdfLang();
  const t = pdfTranslator(lang);
  const snapshot = report.snapshot || {};
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const title = report.title || snapshot.reportTitle || t('co2_report_title');
  const period = `${pdfDate(report.periodStart)} - ${pdfDate(report.periodEnd)}`;
  const header = await drawPdfHeader(doc, {
    title,
    subtitle: String(report.reportNumber || ''),
    unit: 'mm',
    meta: companyName ? [companyName] : [],
  });
  let y = header.startY;

  const rawMethodology = String(report.methodology || snapshot.methodology || '').trim();
  const methodology = rawMethodology
    ? rawMethodology.replace(/_/g, ' ').replace(/\b(en|iso|wtw|ttw)\b/gi, (token) => token.toUpperCase())
    : '—';
  const metaRows: Array<[string, string]> = [
    [t('e_report_id'), String(report.reportNumber || '—')],
    [t('e_period'), period],
    [t('e_methodology'), methodology],
    [t('e_engine_version'), String(report.engineVersion || '—')],
    [t('e_unit'), String(snapshot.unit || 'kg CO2e')],
  ];
  autoTable(doc, {
    startY: y,
    body: metaRows.map(([label, value]) => [pdfSafe(label), pdfSafe(value)]),
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: { top: 1.2, bottom: 1.2, left: 0, right: 2 }, textColor: [70, 80, 95], overflow: 'linebreak' },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 42, textColor: PDF_INK } },
    margin: { left: 14, right: 14 },
  });
  y = (doc as any).lastAutoTable.finalY + 8;

  pdfSectionTitle(doc, t('e_key_figures'), 14, y);
  y += 5;

  const kpis = snapshot.kpis || {};
  const summaryRows = [
    [t('e_total_wtw'), fmt(kpis.wtwKg), 'kg CO2e'],
    [t('e_ttw'), fmt(kpis.ttwKg), 'kg CO2e'],
    [t('e_wtt'), fmt(kpis.wttKg), 'kg CO2e'],
    [t('e_distance'), fmt(kpis.distanceKm), 'km'],
    [t('e_empty_running'), fmt(kpis.emptyKm), 'km'],
    [t('e_energy'), fmt(kpis.energyQuantity), 'L / kWh'],
    [t('e_trips'), fmt(kpis.trips), ''],
    [t('e_missing_data'), kpis.missingDataPercent == null ? '—' : `${kpis.missingDataPercent}%`, t('e_of_trips')],
    [t('e_estimated_trips'), fmt(kpis.estimatedTrips), ''],
    [t('e_verified_trips'), fmt(kpis.verifiedTrips), ''],
  ];
  autoTable(doc, {
    startY: y,
    head: [[t('e_metric'), t('f_value'), t('e_unit')]],
    body: summaryRows.map((row) => row.map((cell) => pdfSafe(cell))),
    theme: 'grid',
    styles: { ...PDF_TABLE_STYLES, fontSize: 8.5, overflow: 'linebreak' },
    headStyles: { ...PDF_HEAD_STYLES, fontSize: 8.5 },
    alternateRowStyles: PDF_ALT_ROW_STYLES,
    columnStyles: { 1: { fontStyle: 'bold' }, 2: { cellWidth: 30 } },
    margin: { left: 14, right: 14 },
  });
  y = (doc as any).lastAutoTable.finalY + 9;

  for (const section of snapshot.sections || []) {
    if (!section.rows?.length) continue;
    if (y > 250) { doc.addPage(); y = 24; }
    pdfSectionTitle(doc, String(section.title || section.key), 14, y);
    autoTable(doc, {
      startY: y + 4,
      head: [section.columns.map((c: any) => pdfSafe(c.label))],
      body: section.rows.slice(0, 400).map((row: any) =>
        section.columns.map((c: any) => {
          const value = row[c.key];
          if (value === null || value === undefined) return '—';
          if (c.type === 'number' && typeof value === 'number') return formatNumber(value);
          return pdfSafe(value);
        })),
      theme: 'grid',
      styles: { ...PDF_TABLE_STYLES, fontSize: 7.2, cellPadding: 1.6, overflow: 'linebreak' },
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 7.2 },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 9;
  }

  if (snapshot.factorSources?.length) {
    if (y > 235) { doc.addPage(); y = 24; }
    pdfSectionTitle(doc, t('e_factors'), 14, y);
    autoTable(doc, {
      startY: y + 4,
      head: [[t('e_factor'), t('e_fuel'), t('e_unit'), 'TTW', 'WTT', t('e_dataset'), t('e_source')]],
      body: snapshot.factorSources.map((f: any) => [
        pdfSafe(f.code), pdfSafe(f.fuelType), pdfSafe(f.unit), fmt(f.ttw), fmt(f.wtt), pdfSafe(f.dataset), pdfSafe(f.source),
      ]),
      theme: 'grid',
      styles: { ...PDF_TABLE_STYLES, fontSize: 6.8, cellPadding: 1.4, overflow: 'linebreak' },
      headStyles: { ...PDF_HEAD_STYLES, fontSize: 6.8 },
      alternateRowStyles: PDF_ALT_ROW_STYLES,
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 9;
  }

  if (snapshot.methodology) {
    if (y > 235) { doc.addPage(); y = 24; }
    pdfSectionTitle(doc, t('e_methodology_quality'), 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(70, 80, 95);
    const methodologyLines = doc.splitTextToSize(pdfSafe(snapshot.methodology), 182);
    doc.text(methodologyLines, 14, y);
  }

  finishPdf(doc);
  return doc;
}

function fmt(value: unknown): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return formatNumber(Number(value));
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 3 }).format(value);
}
