#!/usr/bin/env node
// Renders one real offer PDF per customer language with Puppeteer/Chromium.
//
// It uses the same document builder as the API (`quoteSnapshotHtml`) and the
// same PDF service (`PdfService.generatePdfFromHtml`), from a frozen snapshot:
// nothing is recalculated here. Run `npm run build` first.
//
//   node scripts/generate-offer-pdfs.cjs [outputDir]

const fs = require('fs');
const os = require('os');
const path = require('path');

const { buildQuoteSnapshot, quoteSnapshotHtml, QUOTE_LANGUAGES } = require('../dist/quotes/quote-version.logic');
const { PdfService } = require('../dist/invoices/pdf.service');

const outDir = process.argv[2] || path.join(os.tmpdir(), 'hapcargo-offers');

const quote = {
  companyName: 'Acme Logistics SRL',
  contactPerson: 'Ana Pop',
  email: 'ana@acme.test',
  phone: '+40 700 000 000',
  loadingLocation: 'Bucharest, RO',
  unloadingLocation: 'Rotterdam, NL',
  loadingDate: '2026-12-10',
  unloadingDate: '2026-12-12',
  cargoType: 'Pallets',
  cargoWeightKg: '12000',
  numberOfPallets: '12',
  cargoVolumeM3: '18',
  distanceKm: '2100',
  adrSurcharge: true,
};

const snapshotFor = (language) => buildQuoteSnapshot({
  quote,
  version: 2,
  quoteNumber: 'HC-Q-2026-0042',
  language,
  currency: 'EUR',
  issuedAt: '2026-12-03T09:00:00.000Z',
  validUntil: '2026-12-17',
  validityDays: 14,
  paymentTermsDays: null,
  services: [
    { key: 'transport', amount: 1900 },
    { key: 'fuel_surcharge', amount: 100 },
    { key: 'adr', amount: 100 },
  ],
  pricing: {
    rulesVersion: '3f2a91c07d55',
    rulesSource: 'database',
    settings: { profitMarginPercent: 15 },
    breakdown: [{ key: 'transport', amount: 1900 }],
    recommendedPrice: 2100,
  },
  price: {
    net: 2100, vat: 399, gross: 2499, vatRate: 19,
    vatTreatment: 'standard', vatReason: 'standard_rate',
    vatCountry: 'NL', vatDate: '2026-12-03',
  },
  cost: { fleetCostPerKm: 1.05, total: 1800, costComplete: true },
  terms: 'Net 14 days.',
  createdBy: { id: 'u-1', name: 'Dispatcher' },
});

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const pdf = new PdfService();
  const results = [];
  try {
    for (const language of QUOTE_LANGUAGES) {
      const snapshot = snapshotFor(language);
      const html = quoteSnapshotHtml(snapshot);
      const buffer = await pdf.generatePdfFromHtml(html);
      const file = path.join(outDir, `HC-Q-2026-0042-v2-${language}.pdf`);
      fs.writeFileSync(file, buffer);
      const header = buffer.slice(0, 5).toString();
      const pages = (buffer.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      results.push({ language, file, bytes: buffer.length, header, pages });
    }
  } finally {
    await pdf.onModuleDestroy?.();
  }
  const bad = results.filter((r) => r.header !== '%PDF-' || r.pages < 1);
  for (const r of results) {
    console.log(`${r.language}: ${r.bytes} bytes, ${r.pages} page(s), header ${r.header} → ${r.file}`);
  }
  if (bad.length) {
    console.error('Invalid PDFs:', bad.map((r) => r.language).join(', '));
    process.exit(1);
  }
  console.log(`OK ${results.length} PDFs in ${outDir}`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
