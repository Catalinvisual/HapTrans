import { execSync, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildQuoteSnapshot, quoteSnapshotHtml } from './quote-version.logic';

/**
 * The offer the customer receives must agree with the frozen snapshot: same
 * net, same VAT treatment, same total, in English, with the owning company's
 * identity and without any internal cost, margin or rule data.
 */

const quote = {
  id: 'q-parity',
  companyName: 'Acme SRL',
  contactPerson: 'Ana Pop',
  email: 'ana@acme.test',
  phone: '+40 700 000 000',
  loadingLocation: 'Bucharest',
  unloadingLocation: 'Rotterdam',
  loadingDate: '2026-12-10',
  unloadingDate: '2026-12-12',
  cargoType: 'Pallets',
  cargoWeightKg: '12000',
  numberOfPallets: '12',
  cargoVolumeM3: '18',
  distanceKm: '2100',
};

const company = {
  name: 'HapCargo Logistics SRL',
  address: 'Str. Portului 12',
  postalCode: '900900',
  city: 'Constanta',
  country: 'Romania',
  phone: '+40 241 555 010',
  email: 'offers@hapcargo.test',
  website: 'https://hapcargo.test',
  vatNumber: 'RO12345678',
  regNo: 'J13/1234/2020',
  logoUrl: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
};

const snapshotFor = (price: Record<string, unknown>, language = 'en') =>
  buildQuoteSnapshot({
    quote: quote as any,
    version: 3,
    quoteNumber: 'HC-Q-2026-0042',
    language,
    issuedAt: '2026-12-03T10:00:00.000Z',
    validUntil: '2026-12-17',
    validityDays: 14,
    paymentTermsDays: null,
    services: [{ key: 'transport', amount: 1800 }, { key: 'adr', amount: 300 }],
    pricing: {
      rulesVersion: 'abc123def456',
      rulesSource: 'database',
      settings: { profitMarginPercent: 15, minPricePerKm: 1.2 },
      breakdown: [{ key: 'transport', amount: 1800 }, { key: 'adr', amount: 300 }],
      recommendedPrice: 2100,
    },
    price: price as any,
    cost: { fleetCostPerKm: 1.05, total: 1800, costComplete: true },
    terms: 'Payment within agreed terms.',
    createdBy: { id: 'u-1', name: 'Dispatcher' },
  });

const CASES = [
  {
    name: 'standard VAT',
    price: { net: 2100, vat: 441, gross: 2541, vatRate: 21, vatTreatment: 'standard', vatReason: 'standard_rate', vatCountry: 'NL', vatDate: '2026-12-03' },
    net: '2100.00 EUR',
    vatLabel: 'VAT (21%)',
    vat: '441.00 EUR',
    totalLabel: 'Total amount',
    total: '2541.00 EUR',
  },
  {
    name: 'reverse charge',
    price: { net: 2100, vat: 0, gross: 2100, vatRate: 0, vatTreatment: 'reverse_charge', vatReason: 'reverse_charge', vatCountry: 'NL', vatDate: '2026-12-03' },
    net: '2100.00 EUR',
    vatLabel: 'VAT - reverse charge (0%)',
    vat: '0.00 EUR',
    totalLabel: 'Total amount',
    total: '2100.00 EUR',
  },
  {
    name: 'unconfigured VAT',
    price: { net: 2100, vat: null, gross: null, vatRate: null, vatTreatment: 'unconfigured', vatReason: 'no_vat_rule_for_country_and_date', vatCountry: 'NL', vatDate: '2026-12-03' },
    net: '2100.00 EUR',
    vatLabel: 'VAT - to be determined',
    // No VAT amount line at all: the note below the totals explains why.
    vat: null,
    totalLabel: 'Total (VAT excluded)',
    total: '2100.00 EUR',
  },
];

const totalsRow = (html: string, label: string) =>
  new RegExp(`<td(?: class="label")?>${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</td><td class="right">([^<]+)</td>`).exec(html)?.[1];

describe('offer document parity with the frozen snapshot', () => {
  for (const testCase of CASES) {
    it(`prints net, VAT and total of the ${testCase.name} snapshot`, () => {
      const snapshot = snapshotFor(testCase.price);
      // The snapshot is the source of truth and stays numeric.
      expect(snapshot.price.net).toBe(2100);
      expect(snapshot.price.vat).toBe(testCase.price.vat);

      const html = quoteSnapshotHtml(snapshot, { company });
      expect(totalsRow(html, 'Net amount')).toBe(testCase.net);
      if (testCase.vat) {
        expect(totalsRow(html, testCase.vatLabel)).toBe(testCase.vat);
      } else {
        expect(totalsRow(html, testCase.vatLabel)).toBeUndefined();
        expect(html).not.toContain('>N/A<');
      }
      expect(totalsRow(html, testCase.totalLabel)).toBe(testCase.total);
      // The printed lines always add up to the net amount.
      expect(snapshot.services!.reduce((sum, line) => sum + line.amount, 0)).toBe(2100);
      expect(html).toContain('1800.00 EUR');
      expect(html).toContain('300.00 EUR');
    });

    it(`keeps the ${testCase.name} document English for every customer language`, () => {
      for (const language of ['ro', 'nl', 'de', 'fr', 'es', 'pl']) {
        const html = quoteSnapshotHtml(snapshotFor(testCase.price, language), { company });
        expect(html).toContain('<html lang="en">');
        expect(html).toContain('TRANSPORT QUOTATION');
        expect(html).toContain('Price breakdown');
        expect(html).toContain('Terms and conditions');
        expect(html).not.toMatch(/Ofert[ăa]|Offerte|Angebot|Devis|Oferta|Oferta/);
        expect(html).not.toMatch(/Transportofferte|Transportangebot|Devis transport/);
      }
    });
  }

  it('takes the company identity from the owning company settings', () => {
    const html = quoteSnapshotHtml(snapshotFor(CASES[0].price), { company });
    for (const value of [company.name, company.address, company.postalCode, company.city, company.country, company.phone, company.email, company.website, company.vatNumber]) {
      expect(html).toContain(value);
    }
    expect(html).toContain('data:image/svg+xml;base64,');
    // A different owning company never leaks into the same frozen snapshot.
    const other = quoteSnapshotHtml(snapshotFor(CASES[0].price), { company: { name: 'Other Carrier SRL', city: 'Timisoara' } });
    expect(other).not.toContain(company.name);
    expect(other).toContain('Other Carrier SRL');
  });

  it('never prints internal cost, margin, profit or rule data', () => {
    for (const testCase of CASES) {
      const html = quoteSnapshotHtml(snapshotFor(testCase.price), { company });
      expect(html).not.toContain('abc123def456');
      expect(html).not.toContain('profitMarginPercent');
      expect(html).not.toContain('1800.00 EUR</td><td class="right">1.05');
      expect(html.toLowerCase()).not.toMatch(/internal cost|profit margin|break-even|break even|cost per km|fleet cost/);
    }
  });
});

const isPdftotext = (command: string) => {
  const probe = spawnSync(command, ['-v'], { encoding: 'utf8' });
  if (probe.error) return false;
  // xpdf's -v exits 99 on purpose; the version banner is the reliable signal.
  return /pdftotext version/i.test(`${probe.stdout || ''}${probe.stderr || ''}`);
};

const pdftotextPath = (() => {
  if (isPdftotext('pdftotext')) return 'pdftotext';
  // Windows hosts often expose poppler only inside the Git Bash PATH.
  const located = spawnSync('bash', ['-lc', 'cygpath -w "$(command -v pdftotext)" 2>/dev/null || command -v pdftotext'], { encoding: 'utf8' });
  const found = (located.stdout || '').trim().split('\n')[0];
  return found && isPdftotext(found) ? found : null;
})();

const pdfIt = pdftotextPath ? it : it.skip;

describe('rendered PDF parity', () => {
  const script = path.join(__dirname, '..', '..', 'scripts', 'html-to-pdf.cjs');

  pdfIt(
    'renders a one-page English PDF whose totals match the snapshot',
    () => {
      const snapshot = snapshotFor(CASES[0].price);
      const html = quoteSnapshotHtml(snapshot, { company });
      const base = path.join(os.tmpdir(), `hapcargo-offer-parity-${process.pid}`);
      const htmlFile = `${base}.html`;
      const pdfFile = `${base}.pdf`;
      fs.writeFileSync(htmlFile, html);
      try {
        const render = spawnSync(process.execPath, [script, htmlFile, pdfFile], { encoding: 'utf8', timeout: 120000 });
        expect(render.status).toBe(0);
        const pdf = fs.readFileSync(pdfFile);
        expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
        expect(pdf.length).toBeGreaterThan(20000);
        // A4 landscape: the media box is wider than it is high.
        const mediaBox = /MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf.toString('latin1'));
        expect(mediaBox).not.toBeNull();
        expect(Number(mediaBox![1])).toBeGreaterThan(Number(mediaBox![2]));

        const text = execSync(`"${pdftotextPath}" -layout "${pdfFile}" -`, { encoding: 'utf8' });
        expect(text).toContain('TRANSPORT QUOTATION');
        expect(text).toContain('2100.00 EUR');
        expect(text).toContain('441.00 EUR');
        expect(text).toContain('2541.00 EUR');
        expect(text).toContain('VAT (21%)');
        expect(text).toContain(company.name);
        expect(text).not.toMatch(/1.05|abc123def456|profit/i);
        // Exactly one page: pdftotext separates pages with a form feed.
        expect(text.split('').filter((page) => page.trim()).length).toBe(1);
        expect(text.match(/TRANSPORT QUOTATION/g)?.length).toBe(1);
      } finally {
        for (const file of [htmlFile, pdfFile]) if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    },
    120000,
  );
});
