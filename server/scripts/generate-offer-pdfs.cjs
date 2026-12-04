/* Generates real offer PDFs (Puppeteer/Chromium) in English from frozen
 * snapshots, for the three VAT treatments. Read-only against the database: it
 * only reads company settings; nothing is recalculated and no quote row is
 * touched. Usage:
 *   DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=postgres DB_DATABASE=haptest \
 *     node scripts/generate-offer-pdfs.cjs [outputDir]
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Client } = require('pg');
const { PdfService } = require('../dist/invoices/pdf.service');
const { buildQuoteSnapshot, quoteSnapshotHtml } = require('../dist/quotes/quote-version.logic');

const host = process.env.DB_HOST || '127.0.0.1';
const port = Number(process.env.DB_PORT || 55432);
const user = process.env.DB_USERNAME || process.env.DB_USER || 'postgres';
const database = process.env.DB_DATABASE || process.env.DB_NAME || 'haptest';
const outDir = process.argv[2] || path.join(os.tmpdir(), 'hapcargo-offers-v8');

async function companyFromSettings() {
  const client = new Client({ host, port, user, database, password: process.env.DB_PASSWORD || undefined });
  await client.connect();
  const rows = await client.query(`SELECT "value" FROM website_cms WHERE "key" = 'company_settings'`);
  await client.end();
  const raw = rows.rows[0] && rows.rows[0].value;
  const stored = typeof raw === 'string' ? JSON.parse(raw) : raw || {};
  // Only configured values are printed: an empty setting is omitted, never
  // replaced with an invented address or phone number.
  return {
    name: stored.name || '',
    address: stored.address || '',
    postalCode: stored.postalCode || '',
    city: stored.city || '',
    country: stored.country || '',
    phone: stored.phone || '',
    email: stored.email || '',
    website: stored.website || '',
    vatNumber: stored.cui || '',
    regNo: stored.regNo || null,
    logoUrl: stored.logo || null,
  };
}

const quote = {
  companyName: 'Acme Logistics SRL',
  contactPerson: 'Ana Pop',
  email: 'ana@acme.test',
  phone: '+40 700 000 000',
  loadingLocation: 'Bucharest, Romania',
  unloadingLocation: 'Rotterdam, Netherlands',
  loadingDate: '2026-12-10',
  loadingTime: '08:00',
  unloadingDate: '2026-12-12',
  unloadingTime: '14:30',
  cargoType: 'Palletised consumer goods',
  cargoWeightKg: '12000',
  numberOfPallets: '12',
  cargoVolumeM3: '18',
  distanceKm: '2100',
  truckType: 'FTL',
  adrSurcharge: true,
  tailLiftSurcharge: true,
};

function snapshot(language, vat) {
  return buildQuoteSnapshot({
    quote,
    version: 2,
    quoteNumber: 'HC-Q-2026-0042',
    language,
    currency: 'EUR',
    issuedAt: '2026-12-03T09:15:00.000Z',
    validUntil: '2026-12-17',
    validityDays: 14,
    paymentTermsDays: 14,
    services: [
      { key: 'transport', amount: 1850 },
      { key: 'fuel_surcharge', amount: 250 },
    ],
    clientAddress: 'Str. Fabricii 12, Sector 3, Bucharest',
    clientVatNumber: 'RO12345678',
    loadingTime: '08:00',
    unloadingTime: '14:30',
    transportMode: 'FTL',
    loadingMeters: 8.4,
    pickup: { name: 'Bucharest warehouse', address: 'Str. Fabricii 12, Sector 3', city: 'Bucharest', country: 'RO', date: '2026-12-10', time: '08:00' },
    delivery: { name: 'Rotterdam DC', address: 'Waalhaven 5', city: 'Rotterdam', country: 'NL', date: '2026-12-12', time: '14:30' },
    author: { id: 'qa-user', name: 'Mihai Ionescu' },
    pricing: { rulesVersion: 'v1eb148d93aae', rulesSource: 'database', recommendedPrice: 2100 },
    price: vat,
    terms: 'Goods are carried under the CMR Convention. The offer is valid for the stated period.',
    createdBy: { id: 'qa-user', name: 'Mihai Ionescu' },
  });
}

const VARIANTS = [
  {
    file: 'standard',
    price: { net: 2100, vat: 441, gross: 2541, vatRate: 21, vatTreatment: 'standard', vatReason: 'standard_rate', vatCountry: 'NL', vatDate: '2026-12-03' },
  },
  {
    file: 'reverse-charge',
    price: { net: 2100, vat: 0, gross: 2100, vatRate: 0, vatTreatment: 'reverse_charge', vatReason: 'reverse_charge', vatCountry: 'NL', vatDate: '2026-12-03' },
  },
  {
    file: 'vat-undetermined',
    price: { net: 2100, vat: null, gross: null, vatRate: null, vatTreatment: 'unconfigured', vatReason: 'vat_not_determined', vatCountry: null, vatDate: '2026-12-03' },
  },
];

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const company = await companyFromSettings();
  const pdf = new PdfService();
  for (const variant of VARIANTS) {
    // Always English: the client language changes only the recorded snapshot.
    const snap = snapshot('ro', variant.price);
    const html = quoteSnapshotHtml(snap, { company });
    const buffer = await pdf.generatePdfFromHtml(html);
    const target = path.join(outDir, `HC-Q-2026-0042-v2-en-${variant.file}.pdf`);
    fs.writeFileSync(target, buffer);
    fs.writeFileSync(target.replace(/\.pdf$/, '.html'), html, 'utf8');
    console.log(`${target} ${buffer.length} bytes`);
  }
  await pdf.onModuleDestroy();
  console.log('OUTDIR', outDir);
})().catch((error) => { console.error('PDF GENERATION FAILED', error.message); process.exit(1); });
